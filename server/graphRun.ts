import { randomUUID } from "node:crypto";
import {
  ReactFlowGraphRuntime,
  type RuntimeCallbacks,
} from "../src/engine/GraphRuntime";
import { parseGraphSource } from "../src/syntax/graphSyntax";
import type {
  GraphNodeProcessingState,
  GraphProcessingState,
  ReactFlowGraphManifest,
  RuntimeMemorySnapshot,
  SocketNodeData,
} from "../src/types/graph";
import { cancelProjectWork } from "./graphCancel";
import { createServerGraphRuntime } from "./graphNodeRuntime";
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
  controller: AbortController;
  state: GraphProcessingState;
  manifest: ReactFlowGraphManifest;
  persistTimer: ReturnType<typeof setTimeout> | null;
  persistChain: Promise<void>;
}

const activeRuns = new Map<string, ActiveGraphRun>();
const cachedStates = new Map<string, GraphProcessingState>();

function emptyMemorySnapshot(): RuntimeMemorySnapshot {
  return { collections: {}, keyValues: {} };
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

  state.nodes[nodeId] = next;
  state.updatedAt = new Date().toISOString();
}

function queuePersist(run: ActiveGraphRun): Promise<void> {
  run.state.updatedAt = new Date().toISOString();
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

async function executeGraphRun(
  run: ActiveGraphRun,
  runtime: ReactFlowGraphRuntime
): Promise<void> {
  const { project, state, controller, manifest } = run;
  let persistenceReady = false;
  let memorySnapshot: RuntimeMemorySnapshot = emptyMemorySnapshot();

  const callbacks: RuntimeCallbacks = {
    onNodeUpdate: (nodeId, patch) => {
      if (state.status !== "running") return;
      updateNodeState(state, nodeId, patch);
      schedulePersist(run);
    },
    onEdgeUpdate: (edgeId, animated) => {
      if (state.status !== "running") return;
      if (state.edges[edgeId] === animated) return;
      state.edges[edgeId] = animated;
      state.updatedAt = new Date().toISOString();
      schedulePersist(run);
    },
    onEdgeGuardrailUpdate: (edgeId, running) => {
      if (state.status !== "running") return;
      if (running) {
        if (!state.guardrailEdges.includes(edgeId)) {
          state.guardrailEdges.push(edgeId);
        }
      } else {
        state.guardrailEdges = state.guardrailEdges.filter(
          (id) => id !== edgeId
        );
      }
      state.updatedAt = new Date().toISOString();
      schedulePersist(run);
    },
    onMemorySnapshot: (snapshot) => {
      memorySnapshot = snapshot;
      state.memory = snapshot;
      state.updatedAt = new Date().toISOString();
      if (state.status === "running") schedulePersist(run);
    },
  };

  try {
    try {
      const stored = await loadProjectRuntime(project);
      memorySnapshot = stored.memory;
      state.memory = memorySnapshot;
      persistenceReady = true;
      schedulePersist(run);
    } catch (error) {
      console.warn(`[graph-run] Runtime database unavailable for "${project}":`, error);
    }

    await runtime.execute(
      manifest,
      callbacks,
      controller.signal,
      memorySnapshot,
      project
    );

    if (controller.signal.aborted || state.status === "stopped") {
      throw new Error("Graph execution stopped.");
    }

    state.status = "success";
    state.finishedAt = new Date().toISOString();
    state.updatedAt = state.finishedAt;
    delete state.error;
    state.guardrailEdges = [];
    for (const edgeId of Object.keys(state.edges)) {
      state.edges[edgeId] = false;
    }
    await flushPersist(run);
    if (persistenceReady) await persistRunRecord(run, "success");
  } catch (error) {
    state.finishedAt = new Date().toISOString();
    state.updatedAt = state.finishedAt;
    state.guardrailEdges = [];
    for (const edgeId of Object.keys(state.edges)) {
      state.edges[edgeId] = false;
    }

    if (controller.signal.aborted || state.status === "stopped") {
      state.status = "stopped";
      delete state.error;
      for (const nodeState of Object.values(state.nodes)) {
        if (nodeState.status === "running") {
          nodeState.status = "cancelled";
          delete nodeState.error;
          delete nodeState.thinkingTokens;
          delete nodeState.outputTokens;
        }
      }
      await flushPersist(run);
    } else {
      const message = (error as Error).message;
      state.status = "error";
      state.error = message;
      await flushPersist(run);
      if (persistenceReady) await persistRunRecord(run, "error", message);
    }
  } finally {
    if (run.persistTimer) {
      clearTimeout(run.persistTimer);
      run.persistTimer = null;
    }
    await run.persistChain.catch(() => undefined);
    const snapshot = cloneState(state);
    cachedStates.set(project, snapshot);
    if (activeRuns.get(project)?.runId === run.runId) {
      activeRuns.delete(project);
    }
  }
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
    // A durable run can only be active in this process. If the server
    // restarted mid-run, finalize the orphaned state instead of leaving the
    // canvas stuck on "running" forever.
    const now = new Date().toISOString();
    const nodes: Record<string, GraphNodeProcessingState> = {};
    for (const [id, nodeState] of Object.entries(state.nodes)) {
      if (nodeState.status === "running") {
        nodes[id] = {
          ...nodeState,
          status: "error",
          error: "Run was interrupted because the backend restarted.",
        };
        delete nodes[id].thinkingTokens;
        delete nodes[id].outputTokens;
      } else {
        nodes[id] = nodeState;
      }
    }
    const edges: Record<string, boolean> = {};
    for (const edgeId of Object.keys(state.edges)) edges[edgeId] = false;
    state = {
      ...state,
      status: "error",
      error: "Run was interrupted because the backend restarted.",
      finishedAt: now,
      updatedAt: now,
      nodes,
      edges,
      guardrailEdges: [],
    };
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

export async function startGraphRun(
  rawProject: string,
  options: StartGraphRunOptions
): Promise<GraphProcessingState> {
  const project = requireProject(rawProject);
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
  const runtime = createServerGraphRuntime(options.baseUrl);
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
    plan = runtime.resolver.resolve(manifest);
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
      error: message,
    };
    await saveProjectGraphState(project, failedState);
    cachedStates.set(project, cloneState(failedState));
    return cloneState(failedState);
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
  };

  const run: ActiveGraphRun = {
    project,
    runId,
    controller: new AbortController(),
    state,
    manifest,
    persistTimer: null,
    persistChain: Promise.resolve(),
  };

  activeRuns.set(project, run);
  cachedStates.set(project, cloneState(state));
  await flushPersist(run);

  void executeGraphRun(run, runtime).catch((error) => {
    console.error(`[graph-run] Run "${runId}" crashed for "${project}":`, error);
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
    active.controller.abort();
    active.state.status = "stopped";
    active.state.finishedAt = new Date().toISOString();
    active.state.updatedAt = active.state.finishedAt;
    delete active.state.error;
    active.state.guardrailEdges = [];
    for (const edgeId of Object.keys(active.state.edges)) {
      active.state.edges[edgeId] = false;
    }
    for (const nodeState of Object.values(active.state.nodes)) {
      if (nodeState.status === "running") {
        nodeState.status = "cancelled";
        delete nodeState.error;
        delete nodeState.thinkingTokens;
        delete nodeState.outputTokens;
      }
    }
    await flushPersist(active);
    state = cloneState(active.state);
  } else {
    state = await getGraphProcessingState(project);
  }

  try {
    await cancelProjectWork(project);
  } catch (error) {
    console.warn(`[graph-run] Could not cancel backend work for "${project}":`, error);
  }

  const current =
    activeRuns.get(project)?.state ?? cachedStates.get(project) ?? state;
  return cloneState(current);
}
