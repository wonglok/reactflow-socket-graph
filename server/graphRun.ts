import { fork, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DependencyResolver } from "../src/engine/DependencyResolver";
import { SocketTypeSystem } from "../src/engine/SocketTypeSystem";
import { parseGraphSource } from "../src/syntax/graphSyntax";
import type {
  GraphNodeProcessingState,
  GraphProcessingState,
  ReactFlowGraphManifest,
  RuntimeMemorySnapshot,
  SocketNodeData,
  SocketValues,
} from "../src/types/graph";
import { cancelProjectWork } from "./graphCancel";
import {
  JsonDbError,
  loadProjectGraphState,
  loadProjectRuntime,
  normalizeProjectSlug,
  saveProjectGraphState,
  saveProjectRuntime,
  saveProjectSource,
  type RuntimeRunRecord,
} from "./jsonDatabase";

interface ActiveGraphRun {
  project: string;
  runId: string;
  abortReason: "stop" | "paused" | null;
  state: GraphProcessingState;
  manifest: ReactFlowGraphManifest;
  /** Child process hosting the graph workflow runtime. */
  child: ChildProcess | null;
  childExited: boolean;
  workerStarted: boolean;
  readyTimer: ReturnType<typeof setTimeout> | null;
  /** True once a terminal transition (success/error/pause/stop) began. */
  finishing: boolean;
  cleaned: boolean;
  persistTimer: ReturnType<typeof setTimeout> | null;
  persistChain: Promise<void>;
  /** Resolves once the worker process is gone and cleanup completed. */
  done: Promise<void>;
  resolveDone: () => void;
}

interface GraphWorkerStartPayload {
  project: string;
  manifest: ReactFlowGraphManifest;
  baseUrl?: string;
  memory: RuntimeMemorySnapshot;
  completedOutputs?: Record<string, SocketValues>;
}

type GraphWorkerMessage =
  | { type: "ready" }
  | { type: "node"; nodeId: string; patch: Partial<SocketNodeData> }
  | { type: "edge"; edgeId: string; animated: boolean }
  | { type: "guardrail"; edgeId: string; running: boolean }
  | { type: "memory"; snapshot: RuntimeMemorySnapshot }
  | { type: "completed" }
  | { type: "failed"; error?: string }
  | { type: "aborted" };

const activeRuns = new Map<string, ActiveGraphRun>();
const cachedStates = new Map<string, GraphProcessingState>();
const pendingCancellations = new Map<string, Promise<void>>();
const dependencyResolver = new DependencyResolver(new SocketTypeSystem());

/** Register in-flight cleanup so a new run waits for old processes to die. */
function trackProjectCancellation(
  project: string,
  task: Promise<unknown>,
  context: string
): Promise<void> {
  const settled = task
    .then(() => undefined)
    .catch((error) => {
      console.warn(
        `[graph-run] Could not cancel backend work ${context} "${project}":`,
        error
      );
    });
  pendingCancellations.set(project, settled);
  void settled.finally(() => {
    if (pendingCancellations.get(project) === settled) {
      pendingCancellations.delete(project);
    }
  });
  return settled;
}

async function waitForPendingCancellation(project: string): Promise<void> {
  const task = pendingCancellations.get(project);
  if (task) await Promise.race([task, delay(10000)]);
}

function emptyMemorySnapshot(): RuntimeMemorySnapshot {
  return { collections: {}, keyValues: {} };
}

const MAX_NODE_STREAM_TEXT = 6000;

/** Keep the newest streamed characters so one-row scrolling shows the tail. */
function capNodeStreamText(value: string): string {
  if (value.length <= MAX_NODE_STREAM_TEXT) return value;
  return `…${value.slice(-(MAX_NODE_STREAM_TEXT - 1))}`;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function cloneState(state: GraphProcessingState): GraphProcessingState {
  return JSON.parse(JSON.stringify(state)) as GraphProcessingState;
}

function requireProject(rawProject: string): string {
  const project = normalizeProjectSlug(rawProject);
  if (!project) {
    throw new JsonDbError("A valid project id is required.");
  }
  return project;
}

function findAppRoot(): string {
  const starts: string[] = [];
  try {
    const here = path.dirname(fileURLToPath(import.meta.url));
    starts.push(here);
  } catch {
    // Fall back to cwd.
  }
  starts.push(process.cwd());

  for (const start of starts) {
    let directory = path.resolve(start);
    for (let depth = 0; depth < 8; depth++) {
      if (
        existsSync(path.join(directory, "package.json")) &&
        existsSync(path.join(directory, "server", "graphWorkerLauncher.mjs")) &&
        existsSync(path.join(directory, "server", "graphWorker.ts"))
      ) {
        return directory;
      }
      const parent = path.dirname(directory);
      if (parent === directory) break;
      directory = parent;
    }
  }
  return process.cwd();
}

/**
 * Rebuild the backend resume checkpoint from the current processing state.
 * It is kept on the processing state itself so Resume never depends on the
 * browser or on an in-memory run object.
 */
function refreshResumeCheckpoint(
  state: GraphProcessingState,
  manifest?: ReactFlowGraphManifest
): void {
  if (!state.source) {
    delete state.resume;
    return;
  }

  const nodeIds = manifest
    ? manifest.nodes.map((node) => node.id)
    : Object.keys(state.nodes);
  const completedNodeIds: string[] = [];
  const completedOutputs: Record<string, SocketValues> = {};
  const remainingNodeIds: string[] = [];

  for (const nodeId of nodeIds) {
    const nodeState = state.nodes[nodeId];
    if (nodeState?.status === "success") {
      completedNodeIds.push(nodeId);
      completedOutputs[nodeId] = nodeState.lastOutputs ?? {};
    } else {
      remainingNodeIds.push(nodeId);
    }
  }

  state.resume = {
    runId: state.runId,
    source: state.source,
    savedAt: state.updatedAt,
    waves: state.waves,
    completedNodeIds,
    completedOutputs,
    remainingNodeIds,
    ...(state.memory ? { memory: state.memory } : {}),
  };
}

function updateNodeState(
  state: GraphProcessingState,
  nodeId: string,
  patch: Partial<SocketNodeData>
): void {
  const next: GraphNodeProcessingState = { ...(state.nodes[nodeId] ?? {}) };

  if ("status" in patch) {
    if (patch.status === undefined) delete next.status;
    else next.status = patch.status;
  }
  if ("error" in patch) {
    if (patch.error === undefined) delete next.error;
    else next.error = patch.error;
  }
  if ("lastOutputs" in patch) {
    if (patch.lastOutputs === undefined) delete next.lastOutputs;
    else next.lastOutputs = patch.lastOutputs;
  }
  if ("thinkingTokens" in patch) {
    if (patch.thinkingTokens === undefined) delete next.thinkingTokens;
    else next.thinkingTokens = patch.thinkingTokens;
  }
  if ("outputTokens" in patch) {
    if (patch.outputTokens === undefined) delete next.outputTokens;
    else next.outputTokens = patch.outputTokens;
  }
  if ("thinkingText" in patch) {
    if (patch.thinkingText === undefined) delete next.thinkingText;
    else next.thinkingText = capNodeStreamText(patch.thinkingText);
  }
  if ("outputText" in patch) {
    if (patch.outputText === undefined) delete next.outputText;
    else next.outputText = capNodeStreamText(patch.outputText);
  }

  state.nodes[nodeId] = next;
  state.updatedAt = new Date().toISOString();
}

function queuePersist(run: ActiveGraphRun): Promise<void> {
  run.state.updatedAt = new Date().toISOString();
  refreshResumeCheckpoint(run.state, run.manifest);
  const snapshot = cloneState(run.state);
  cachedStates.set(run.project, snapshot);
  run.persistChain = run.persistChain
    .then(() => saveProjectGraphState(run.project, snapshot).then(() => undefined))
    .catch((error) => {
      console.warn(
        `[graph-run] Could not persist state for "${run.project}":`,
        error
      );
    });
  return run.persistChain;
}

/** Persist semantic state changes immediately (no debounce). */
function persistNow(run: ActiveGraphRun): Promise<void> {
  if (run.persistTimer) {
    clearTimeout(run.persistTimer);
    run.persistTimer = null;
  }
  return queuePersist(run);
}

function schedulePersist(run: ActiveGraphRun): void {
  if (run.persistTimer) return;
  run.persistTimer = setTimeout(() => {
    run.persistTimer = null;
    void queuePersist(run);
  }, 120);
}

async function flushPersist(run: ActiveGraphRun): Promise<void> {
  if (run.persistTimer) {
    clearTimeout(run.persistTimer);
    run.persistTimer = null;
  }
  await queuePersist(run);
}

async function persistRunRecord(
  run: ActiveGraphRun,
  status: "success" | "error",
  message?: string
): Promise<void> {
  const { state, manifest, project } = run;
  const record: RuntimeRunRecord = {
    id: state.runId ?? `run-${Date.now()}`,
    startedAt: state.startedAt ?? new Date().toISOString(),
    finishedAt: state.finishedAt ?? new Date().toISOString(),
    status,
    waves: state.waves,
    nodes: manifest.nodes.map((node) => {
      const nodeState = state.nodes[node.id] ?? {};
      return {
        id: node.id,
        label: node.data.label,
        handlerType: node.data.handlerType,
        ...(nodeState.status ? { status: nodeState.status } : {}),
        ...(nodeState.lastOutputs ? { outputs: nodeState.lastOutputs } : {}),
        ...(nodeState.error ? { error: nodeState.error } : {}),
      };
    }),
    ...(message ? { error: message } : {}),
  };

  try {
    await saveProjectRuntime(
      project,
      state.memory ?? emptyMemorySnapshot(),
      record
    );
  } catch (error) {
    console.warn(
      `[graph-run] Could not save run record for "${project}":`,
      error
    );
  }
}

function createActiveRun(
  base: Omit<
    ActiveGraphRun,
    | "child"
    | "childExited"
    | "workerStarted"
    | "readyTimer"
    | "finishing"
    | "cleaned"
    | "persistTimer"
    | "persistChain"
    | "done"
    | "resolveDone"
    | "abortReason"
  >
): ActiveGraphRun {
  let resolveDone!: () => void;
  const done = new Promise<void>((resolve) => {
    resolveDone = resolve;
  });
  return {
    ...base,
    abortReason: null,
    child: null,
    childExited: false,
    workerStarted: false,
    readyTimer: null,
    finishing: false,
    cleaned: false,
    persistTimer: null,
    persistChain: Promise.resolve(),
    done,
    resolveDone,
  };
}

function cleanupRun(run: ActiveGraphRun): void {
  if (run.cleaned) return;
  run.cleaned = true;
  if (run.readyTimer) {
    clearTimeout(run.readyTimer);
    run.readyTimer = null;
  }
  if (run.persistTimer) {
    clearTimeout(run.persistTimer);
    run.persistTimer = null;
  }
  cachedStates.set(run.project, cloneState(run.state));
  if (activeRuns.get(run.project)?.runId === run.runId) {
    activeRuns.delete(run.project);
  }
  run.child = null;
  run.resolveDone();
}

async function stopWorkerProcess(
  run: ActiveGraphRun,
  graceMs: number
): Promise<void> {
  const child = run.child;
  if (!child) return;
  if (
    run.childExited ||
    child.exitCode !== null ||
    child.signalCode !== null
  ) {
    return;
  }

  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(killTimer);
      resolve();
    };
    child.once("exit", finish);
    try {
      child.kill("SIGTERM");
    } catch {
      finish();
      return;
    }
    const killTimer = setTimeout(() => {
      if (settled) return;
      try {
        child.kill("SIGKILL");
      } catch {
        // Already gone.
      }
      setTimeout(finish, 200);
    }, graceMs);
  });
}

async function completeWorkerRun(run: ActiveGraphRun): Promise<void> {
  if (run.finishing) return;
  run.finishing = true;
  const { state } = run;
  state.status = "success";
  state.finishedAt = new Date().toISOString();
  state.updatedAt = state.finishedAt;
  delete state.error;
  state.guardrailEdges = [];
  for (const edgeId of Object.keys(state.edges)) {
    state.edges[edgeId] = false;
  }
  await flushPersist(run);
  await persistRunRecord(run, "success");
  await stopWorkerProcess(run, 500);
  cleanupRun(run);
}

async function failWorkerRun(
  run: ActiveGraphRun,
  message: string
): Promise<void> {
  if (run.finishing) return;
  run.finishing = true;
  const { state } = run;
  const now = new Date().toISOString();
  state.status = "error";
  state.error = message;
  state.finishedAt = now;
  state.updatedAt = now;
  state.guardrailEdges = [];
  for (const edgeId of Object.keys(state.edges)) {
    state.edges[edgeId] = false;
  }
  for (const nodeState of Object.values(state.nodes)) {
    if (nodeState.status === "running") {
      nodeState.status = "error";
      nodeState.error = message;
      delete nodeState.thinkingTokens;
      delete nodeState.outputTokens;
      delete nodeState.thinkingText;
      delete nodeState.outputText;
    }
  }
  await flushPersist(run);
  await persistRunRecord(run, "error", message);
  await stopWorkerProcess(run, 500);
  cleanupRun(run);
}

function launchExecution(
  run: ActiveGraphRun,
  payload: GraphWorkerStartPayload
): void {
  const appRoot = findAppRoot();
  const launcher = path.join(appRoot, "server", "graphWorkerLauncher.mjs");

  let child: ChildProcess;
  try {
    child = fork(launcher, [], {
      cwd: appRoot,
      env: { ...process.env, GRAPH_APP_ROOT: appRoot },
      serialization: "advanced",
      stdio: ["ignore", "pipe", "pipe", "ipc"],
    });
  } catch (error) {
    void failWorkerRun(
      run,
      `Could not start graph worker: ${(error as Error).message}`
    );
    return;
  }

  run.child = child;
  child.stdout?.on("data", () => undefined);
  child.stderr?.setEncoding("utf8");
  child.stderr?.on("data", (chunk: string) => {
    const text = String(chunk).trim();
    if (text) console.warn(`[graph-worker] ${text}`);
  });

  run.readyTimer = setTimeout(() => {
    if (run.finishing || run.workerStarted) return;
    void failWorkerRun(run, "Graph worker did not start in time.");
  }, 30000);

  const sendStart = () => {
    if (run.finishing || run.workerStarted || !run.child) return;
    if (run.readyTimer) {
      clearTimeout(run.readyTimer);
      run.readyTimer = null;
    }
    run.workerStarted = true;
    try {
      child.send({ type: "start", payload });
    } catch (error) {
      void failWorkerRun(
        run,
        `Could not send workflow to graph worker: ${(error as Error).message}`
      );
    }
  };

  child.on("message", (raw: unknown) => {
    if (run.finishing || run.cleaned) return;
    const message = raw as GraphWorkerMessage;
    if (!message || typeof message !== "object") return;

    if (message.type === "ready") {
      sendStart();
      return;
    }
    if (message.type === "completed") {
      void completeWorkerRun(run);
      return;
    }
    if (message.type === "failed") {
      void failWorkerRun(
        run,
        message.error || "Graph worker failed."
      );
      return;
    }
    if (message.type === "aborted") {
      if (!run.abortReason) {
        void failWorkerRun(run, "Graph worker aborted unexpectedly.");
      }
      return;
    }

    const { state } = run;
    if (state.status !== "running") return;

    if (message.type === "node") {
      updateNodeState(state, message.nodeId, message.patch);
      if (
        "status" in message.patch ||
        "lastOutputs" in message.patch ||
        "error" in message.patch
      ) {
        void persistNow(run);
      } else {
        schedulePersist(run);
      }
      return;
    }
    if (message.type === "edge") {
      if (state.edges[message.edgeId] === message.animated) return;
      state.edges[message.edgeId] = message.animated;
      state.updatedAt = new Date().toISOString();
      schedulePersist(run);
      return;
    }
    if (message.type === "guardrail") {
      if (message.running) {
        if (!state.guardrailEdges.includes(message.edgeId)) {
          state.guardrailEdges.push(message.edgeId);
        }
      } else {
        state.guardrailEdges = state.guardrailEdges.filter(
          (id) => id !== message.edgeId
        );
      }
      state.updatedAt = new Date().toISOString();
      schedulePersist(run);
      return;
    }
    if (message.type === "memory") {
      state.memory = message.snapshot;
      state.updatedAt = new Date().toISOString();
      void persistNow(run);
    }
  });

  child.on("error", (error) => {
    console.warn(`[graph-run] Worker error for "${run.project}":`, error);
    if (!run.finishing) {
      void failWorkerRun(run, `Graph worker error: ${error.message}`);
    }
  });

  child.on("exit", (code, signal) => {
    run.childExited = true;
    if (run.readyTimer) {
      clearTimeout(run.readyTimer);
      run.readyTimer = null;
    }
    if (run.finishing || run.cleaned) return;
    const reason = signal ? `signal ${signal}` : `code ${code}`;
    void failWorkerRun(run, `Graph worker exited unexpectedly (${reason}).`);
  });
}

export async function getGraphProcessingState(
  rawProject: string
): Promise<GraphProcessingState> {
  const project = requireProject(rawProject);
  const active = activeRuns.get(project);
  if (active) return cloneState(active.state);

  const cached = cachedStates.get(project);
  if (cached) return cloneState(cached);

  let state = await loadProjectGraphState(project);
  if (state.status === "running") {
    // A durable run can only be active while this backend (and its worker) is
    // alive. If the backend restarted mid-run, preserve completed outputs and
    // turn the saved run into a resumable paused checkpoint.
    const now = new Date().toISOString();
    const source = state.resume?.source ?? state.source;
    const savedOutputs = state.resume?.completedOutputs ?? {};
    const nodes: Record<string, GraphNodeProcessingState> = {};
    for (const [id, nodeState] of Object.entries(state.nodes)) {
      if (
        nodeState.status === "running" ||
        nodeState.status === "cancelled"
      ) {
        nodes[id] = {
          ...nodeState,
          status: "paused",
          error: undefined,
        };
        delete nodes[id].error;
        delete nodes[id].thinkingTokens;
        delete nodes[id].outputTokens;
        delete nodes[id].thinkingText;
        delete nodes[id].outputText;
      } else {
        nodes[id] = nodeState;
        if (
          nodeState.status === "success" &&
          !nodeState.lastOutputs &&
          savedOutputs[id]
        ) {
          nodes[id] = { ...nodeState, lastOutputs: savedOutputs[id] };
        }
      }
    }
    const edges: Record<string, boolean> = {};
    for (const edgeId of Object.keys(state.edges)) edges[edgeId] = false;

    let manifest: ReactFlowGraphManifest | undefined;
    if (source?.trim()) {
      try {
        manifest = parseGraphSource(source).manifest;
      } catch {
        manifest = undefined;
      }
    }

    if (source?.trim() && manifest) {
      state = {
        ...state,
        status: "paused",
        finishedAt: null,
        updatedAt: now,
        nodes,
        edges,
        guardrailEdges: [],
        source,
        ...(state.memory
          ? {}
          : state.resume?.memory
          ? { memory: state.resume.memory }
          : {}),
      };
      delete state.error;
      refreshResumeCheckpoint(state, manifest);
    } else {
      const errorMessage = "Run was interrupted because the backend restarted.";
      const failedNodes: Record<string, GraphNodeProcessingState> = {};
      for (const [id, nodeState] of Object.entries(nodes)) {
        failedNodes[id] =
          nodeState.status === "paused"
            ? { ...nodeState, status: "error", error: errorMessage }
            : nodeState;
      }
      state = {
        ...state,
        status: "error",
        error: errorMessage,
        finishedAt: now,
        updatedAt: now,
        nodes: failedNodes,
        edges,
        guardrailEdges: [],
      };
    }
    try {
      await saveProjectGraphState(project, state);
    } catch (error) {
      console.warn(
        `[graph-run] Could not persist interrupted state for "${project}":`,
        error
      );
    }
  }

  cachedStates.set(project, state);
  return cloneState(state);
}

export interface StartGraphRunOptions {
  source: string;
  baseUrl?: string;
}

/** If a previous run is aborting, wait briefly for it to release the slot. */
async function waitForAbortingRun(project: string): Promise<void> {
  const existing = activeRuns.get(project);
  if (!existing) return;
  if (existing.abortReason) {
    await Promise.race([existing.done, delay(5000)]);
  }
}

export async function startGraphRun(
  rawProject: string,
  options: StartGraphRunOptions
): Promise<GraphProcessingState> {
  const project = requireProject(rawProject);
  if (activeRuns.has(project)) {
    await waitForAbortingRun(project);
    if (activeRuns.has(project)) {
      throw new JsonDbError("The graph is already running for this project.");
    }
  }
  await waitForPendingCancellation(project);
  if (activeRuns.has(project)) {
    throw new JsonDbError("The graph is already running for this project.");
  }

  const source = typeof options.source === "string" ? options.source : "";
  if (!source.trim()) {
    throw new JsonDbError("The manifest is empty; nothing to run.");
  }

  let parsed;
  try {
    parsed = parseGraphSource(source);
  } catch (error) {
    throw new JsonDbError((error as Error).message || "Invalid manifest source.");
  }
  const manifest = parsed.manifest;
  const now = new Date().toISOString();
  const runId = randomUUID();

  // Persist the manifest being run so a refresh restores the same source.
  try {
    await saveProjectSource(project, source, manifest.title);
  } catch (error) {
    console.warn(`[graph-run] Could not save manifest for "${project}":`, error);
  }

  let plan;
  try {
    plan = dependencyResolver.resolve(manifest);
  } catch (error) {
    const message = (error as Error).message;
    const failedState: GraphProcessingState = {
      version: 1,
      project,
      runId,
      status: "error",
      startedAt: now,
      finishedAt: now,
      updatedAt: now,
      waves: [],
      nodes: Object.fromEntries(
        manifest.nodes.map((node) => [node.id, { status: "idle" as const }])
      ),
      edges: Object.fromEntries(
        manifest.edges.map((edge) => [edge.id, false])
      ),
      guardrailEdges: [],
      source,
      error: message,
    };
    refreshResumeCheckpoint(failedState, manifest);
    await saveProjectGraphState(project, failedState);
    cachedStates.set(project, cloneState(failedState));
    return cloneState(failedState);
  }

  let initialMemory: RuntimeMemorySnapshot = emptyMemorySnapshot();
  try {
    initialMemory = (await loadProjectRuntime(project)).memory;
  } catch (error) {
    console.warn(
      `[graph-run] Runtime database unavailable for "${project}":`,
      error
    );
  }

  const state: GraphProcessingState = {
    version: 1,
    project,
    runId,
    status: "running",
    startedAt: now,
    finishedAt: null,
    updatedAt: now,
    waves: plan.waves.map((wave) => wave.map((node) => node.id)),
    nodes: Object.fromEntries(
      manifest.nodes.map((node) => [node.id, { status: "idle" as const }])
    ),
    edges: Object.fromEntries(manifest.edges.map((edge) => [edge.id, false])),
    guardrailEdges: [],
    memory: initialMemory,
    source,
  };

  const run = createActiveRun({
    project,
    runId,
    state,
    manifest,
  });

  activeRuns.set(project, run);
  cachedStates.set(project, cloneState(state));
  await flushPersist(run);
  launchExecution(run, {
    project,
    manifest,
    ...(options.baseUrl ? { baseUrl: options.baseUrl } : {}),
    memory: initialMemory,
  });

  return cloneState(state);
}

export interface StartNodeRunOptions {
  source: string;
  nodeId: string;
  baseUrl?: string;
  /** Also run every downstream descendant of `nodeId` in dependency order. */
  cascade?: boolean;
}

/**
 * Run one node on its own (or, with `cascade`, that node and every downstream
 * descendant). Upstream and unrelated nodes are supplied from the saved
 * processing state as completed outputs so the runtime skips them.
 */
export async function startNodeRun(
  rawProject: string,
  options: StartNodeRunOptions
): Promise<GraphProcessingState> {
  const project = requireProject(rawProject);
  if (activeRuns.has(project)) {
    await waitForAbortingRun(project);
    if (activeRuns.has(project)) {
      throw new JsonDbError("The graph is already running for this project.");
    }
  }
  await waitForPendingCancellation(project);
  if (activeRuns.has(project)) {
    throw new JsonDbError("The graph is already running for this project.");
  }

  const source = typeof options.source === "string" ? options.source : "";
  if (!source.trim()) {
    throw new JsonDbError("The manifest is empty; nothing to run.");
  }
  const nodeId =
    typeof options.nodeId === "string" ? options.nodeId.trim() : "";
  if (!nodeId) {
    throw new JsonDbError("A node id is required to run a specific node.");
  }

  let parsed;
  try {
    parsed = parseGraphSource(source);
  } catch (error) {
    throw new JsonDbError(
      (error as Error).message || "Invalid manifest source."
    );
  }
  const manifest = parsed.manifest;
  if (!manifest.nodes.some((node) => node.id === nodeId)) {
    throw new JsonDbError(`Node "${nodeId}" was not found in the manifest.`);
  }

  let plan;
  try {
    plan = dependencyResolver.resolve(manifest);
  } catch (error) {
    throw new JsonDbError(
      (error as Error).message || "Invalid manifest source."
    );
  }

  try {
    await saveProjectSource(project, source, manifest.title);
  } catch (error) {
    console.warn(`[graph-run] Could not save manifest for "${project}":`, error);
  }

  // Decide which nodes execute: just the target, or the target plus all of its
  // downstream descendants when cascading.
  const executable = new Set<string>([nodeId]);
  if (options.cascade) {
    const queue = [nodeId];
    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const edge of manifest.edges) {
        if (edge.source === current && !executable.has(edge.target)) {
          executable.add(edge.target);
          queue.push(edge.target);
        }
      }
    }
  }

  const previous = await getGraphProcessingState(project);
  const previousOutputs = previous.resume?.completedOutputs ?? {};
  const completedOutputs: Record<string, SocketValues> = {};
  const nodes: Record<string, GraphNodeProcessingState> = {};

  for (const node of manifest.nodes) {
    if (executable.has(node.id)) {
      nodes[node.id] = { status: "idle" };
      continue;
    }
    const saved =
      previousOutputs[node.id] ?? previous.nodes[node.id]?.lastOutputs;
    const outputs: SocketValues =
      saved && typeof saved === "object" && !Array.isArray(saved)
        ? (saved as SocketValues)
        : {};
    completedOutputs[node.id] = outputs;
    const previousNode = previous.nodes[node.id];
    nodes[node.id] = previousNode ? { ...previousNode } : { status: "idle" };
  }

  for (const id of executable) {
    for (const wire of plan.wiringByNode.get(id) ?? []) {
      if (executable.has(wire.sourceNodeId)) continue;
      const upstream = completedOutputs[wire.sourceNodeId];
      if (!upstream || !(wire.sourceHandle in upstream)) {
        throw new JsonDbError(
          `Cannot run node "${id}": upstream node "${wire.sourceNodeId}" has no saved output "${wire.sourceHandle}". Run the upstream node or the whole graph first.`
        );
      }
    }
  }

  let initialMemory: RuntimeMemorySnapshot = previous.memory ?? emptyMemorySnapshot();
  if (!previous.memory) {
    try {
      initialMemory = (await loadProjectRuntime(project)).memory;
    } catch (error) {
      console.warn(
        `[graph-run] Runtime database unavailable for "${project}":`,
        error
      );
    }
  }

  const now = new Date().toISOString();
  const runId = randomUUID();
  const state: GraphProcessingState = {
    version: 1,
    project,
    runId,
    status: "running",
    startedAt: now,
    finishedAt: null,
    updatedAt: now,
    waves: plan.waves
      .map((wave) =>
        wave.map((node) => node.id).filter((id) => executable.has(id))
      )
      .filter((wave) => wave.length > 0),
    nodes,
    edges: Object.fromEntries(manifest.edges.map((edge) => [edge.id, false])),
    guardrailEdges: [],
    memory: initialMemory,
    source,
  };

  const run = createActiveRun({
    project,
    runId,
    state,
    manifest,
  });

  activeRuns.set(project, run);
  cachedStates.set(project, cloneState(state));
  await flushPersist(run);
  launchExecution(run, {
    project,
    manifest,
    ...(options.baseUrl ? { baseUrl: options.baseUrl } : {}),
    memory: initialMemory,
    ...(Object.keys(completedOutputs).length > 0
      ? { completedOutputs }
      : {}),
  });

  return cloneState(state);
}

export async function pauseGraphRun(
  rawProject: string
): Promise<GraphProcessingState> {
  const project = requireProject(rawProject);
  const active = activeRuns.get(project);
  if (!active) {
    const state = await getGraphProcessingState(project);
    if (state.status === "paused") return state;
    throw new JsonDbError("There is no running graph to pause.");
  }

  if (active.abortReason === "paused") {
    await Promise.race([active.done, delay(5000)]);
    return getGraphProcessingState(project);
  }

  const now = new Date().toISOString();
  active.abortReason = "paused";
  active.finishing = true;
  active.state.status = "paused";
  active.state.finishedAt = null;
  active.state.updatedAt = now;
  delete active.state.error;
  active.state.guardrailEdges = [];
  for (const edgeId of Object.keys(active.state.edges)) {
    active.state.edges[edgeId] = false;
  }
  for (const nodeState of Object.values(active.state.nodes)) {
    if (
      nodeState.status === "running" ||
      nodeState.status === "cancelled"
    ) {
      nodeState.status = "paused";
      delete nodeState.error;
      delete nodeState.thinkingTokens;
      delete nodeState.outputTokens;
      delete nodeState.thinkingText;
      delete nodeState.outputText;
    }
  }

  // Persist the workflow state/checkpoint before killing the worker process.
  await flushPersist(active);

  const killTask = stopWorkerProcess(active, 1500);
  const cancelTask = trackProjectCancellation(
    project,
    cancelProjectWork(project),
    "while pausing"
  );
  await killTask;
  cleanupRun(active);
  await cancelTask;
  return cloneState(active.state);
}

export async function resumeGraphRun(
  rawProject: string,
  options: { baseUrl?: string } = {}
): Promise<GraphProcessingState> {
  const project = requireProject(rawProject);
  if (activeRuns.has(project)) {
    await waitForAbortingRun(project);
    if (activeRuns.has(project)) {
      throw new JsonDbError("The graph is already running for this project.");
    }
  }
  await waitForPendingCancellation(project);
  if (activeRuns.has(project)) {
    throw new JsonDbError("The graph is already running for this project.");
  }

  const previous = await getGraphProcessingState(project);
  if (previous.status !== "paused") {
    throw new JsonDbError("There is no paused graph run to resume.");
  }

  const savedResume = previous.resume;
  let source = savedResume?.source ?? previous.source;
  if (!source?.trim()) {
    try {
      source = (await loadProjectRuntime(project)).source;
    } catch {
      source = undefined;
    }
  }
  if (!source?.trim()) {
    throw new JsonDbError("The paused run has no saved manifest source.");
  }

  let parsed;
  try {
    parsed = parseGraphSource(source);
  } catch (error) {
    throw new JsonDbError((error as Error).message || "Invalid manifest source.");
  }
  const manifest = parsed.manifest;
  const now = new Date().toISOString();
  const runId = randomUUID();

  let plan;
  try {
    plan = dependencyResolver.resolve(manifest);
  } catch (error) {
    const message = (error as Error).message;
    const previousMemory = savedResume?.memory ?? previous.memory;
    const failedState: GraphProcessingState = {
      ...previous,
      runId,
      status: "error",
      finishedAt: now,
      updatedAt: now,
      guardrailEdges: [],
      source,
      error: message,
    };
    delete failedState.memory;
    if (previousMemory) failedState.memory = previousMemory;
    refreshResumeCheckpoint(failedState, manifest);
    await saveProjectGraphState(project, failedState);
    cachedStates.set(project, cloneState(failedState));
    return cloneState(failedState);
  }

  const resumeOutputs = savedResume?.completedOutputs ?? {};
  const completedOutputs: Record<string, SocketValues> = {};
  const nodes: Record<string, GraphNodeProcessingState> = {};
  for (const node of manifest.nodes) {
    const old = previous.nodes[node.id];
    const hasSavedOutputs = Object.prototype.hasOwnProperty.call(
      resumeOutputs,
      node.id
    );
    if (hasSavedOutputs || old?.status === "success") {
      const outputs = hasSavedOutputs
        ? resumeOutputs[node.id] ?? {}
        : old?.lastOutputs ?? {};
      completedOutputs[node.id] = outputs;
      nodes[node.id] = { status: "success", lastOutputs: outputs };
    } else {
      nodes[node.id] = { status: "idle" };
    }
  }

  const previousMemory =
    savedResume?.memory ?? previous.memory ?? emptyMemorySnapshot();
  const state: GraphProcessingState = {
    version: 1,
    project,
    runId,
    status: "running",
    startedAt: previous.startedAt ?? now,
    finishedAt: null,
    updatedAt: now,
    waves: plan.waves.map((wave) => wave.map((node) => node.id)),
    nodes,
    edges: Object.fromEntries(manifest.edges.map((edge) => [edge.id, false])),
    guardrailEdges: [],
    memory: previousMemory,
    source,
  };

  const run = createActiveRun({
    project,
    runId,
    state,
    manifest,
  });

  activeRuns.set(project, run);
  cachedStates.set(project, cloneState(state));
  await flushPersist(run);
  launchExecution(run, {
    project,
    manifest,
    ...(options.baseUrl ? { baseUrl: options.baseUrl } : {}),
    memory: previousMemory,
    ...(Object.keys(completedOutputs).length > 0
      ? { completedOutputs }
      : {}),
  });

  return cloneState(state);
}

export async function stopGraphRun(
  rawProject: string
): Promise<GraphProcessingState> {
  const project = requireProject(rawProject);
  const active = activeRuns.get(project);
  let state: GraphProcessingState;

  if (active) {
    active.abortReason = "stop";
    active.finishing = true;
    active.state.status = "stopped";
    active.state.finishedAt = new Date().toISOString();
    active.state.updatedAt = active.state.finishedAt;
    delete active.state.error;
    active.state.guardrailEdges = [];
    for (const edgeId of Object.keys(active.state.edges)) {
      active.state.edges[edgeId] = false;
    }
    for (const nodeState of Object.values(active.state.nodes)) {
      if (nodeState.status === "running" || nodeState.status === "paused") {
        nodeState.status = "cancelled";
        delete nodeState.error;
        delete nodeState.thinkingTokens;
        delete nodeState.outputTokens;
        delete nodeState.thinkingText;
        delete nodeState.outputText;
      }
    }
    await flushPersist(active);
    const killTask = stopWorkerProcess(active, 1200);
    const cancelTask = trackProjectCancellation(
      project,
      cancelProjectWork(project),
      "while stopping"
    );
    await killTask;
    cleanupRun(active);
    await cancelTask;
    state = cloneState(active.state);
  } else {
    state = await getGraphProcessingState(project);
    const cancelTask = trackProjectCancellation(
      project,
      cancelProjectWork(project),
      "while stopping"
    );
    await cancelTask;
  }

  return state;
}
