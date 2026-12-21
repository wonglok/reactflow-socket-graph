import {
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import type {
  GraphNodeProcessingState,
  GraphProcessingState,
  GraphResumeState,
  GraphRunStatus,
  NodeExecutionStatus,
  SocketValues,
} from "../src/types/graph";

/**
 * Tiny JSON-file database for graph runtime state.
 *
 * Layout (default):
 *   data/<project-slug>/json/memory.json
 *   data/<project-slug>/json/runs.json
 *
 * Override the root with GRAPH_DATA_DIR when ./data is not writable (for
 * example on a serverless host, where only /tmp is writable).
 */

export interface RuntimeMemorySnapshot {
  collections: Record<string, unknown[]>;
  keyValues: Record<string, Array<[unknown, unknown]>>;
}

export interface RuntimeRunNode {
  id: string;
  label?: string;
  handlerType?: string;
  status?: string;
  outputs?: Record<string, unknown>;
  error?: string;
}

export interface RuntimeRunRecord {
  id: string;
  startedAt: string;
  finishedAt: string;
  status: "success" | "error";
  waves: string[][];
  nodes: RuntimeRunNode[];
  error?: string;
}

export interface StoredRuntime {
  project: string;
  directory: string;
  updatedAt?: string;
  memory: RuntimeMemorySnapshot;
  runs: RuntimeRunRecord[];
  /** Saved editor manifest, when the project has been edited. */
  source?: string;
  title?: string;
  description?: string;
  harnessModel?: string;
  slug?: string;
}

export interface ProjectSummary {
  project: string;
  title?: string;
  description?: string;
  harnessModel?: string;
  slug?: string;
  updatedAt?: string;
  runs: number;
}

export interface NodeChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
}

export interface StoredNodeChats {
  project: string;
  directory: string;
  updatedAt?: string;
  threads: Record<string, NodeChatMessage[]>;
  /** Node chat currently open in the editor UI, if any. */
  openNodeId: string | null;
  /** Unsent prompt box text keyed by node id. */
  drafts: Record<string, string>;
}

interface MemoryDocument {
  version: 1;
  project: string;
  updatedAt: string;
  memory: RuntimeMemorySnapshot;
}

interface RunsDocument {
  version: 1;
  project: string;
  updatedAt: string;
  runs: RuntimeRunRecord[];
}

interface ManifestDocument {
  version: 1;
  project: string;
  updatedAt: string;
  source: string;
  title?: string;
}

interface MetadataDocument {
  version: 1;
  project: string;
  updatedAt: string;
  title?: string;
  description?: string;
  harnessModel?: string;
  slug?: string;
}

interface NodeChatsDocument {
  version: 1;
  project: string;
  updatedAt: string;
  threads: Record<string, NodeChatMessage[]>;
  openNodeId?: string | null;
  drafts?: Record<string, string>;
}

const MAX_RUNS = 50;
const MAX_RUN_NODES = 500;
const MAX_STRING = 20_000;
const MAX_NODE_STREAM_TEXT = 6000;
const MAX_CHAT_NODES = 500;
const MAX_CHAT_MESSAGES = 500;
const MAX_CHAT_CONTENT = 200_000;

export class JsonDbError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "JsonDbError";
  }
}

export function normalizeProjectSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function emptyMemory(): RuntimeMemorySnapshot {
  return { collections: {}, keyValues: {} };
}

function memoryName(value: string): boolean {
  return /^[A-Za-z0-9_-]{1,80}$/.test(value);
}

/** Keep only well-formed collection arrays and key-value entry pairs. */
export function sanitizeMemory(value: unknown): RuntimeMemorySnapshot {
  const result = emptyMemory();
  if (!isRecord(value)) return result;

  if (isRecord(value.collections)) {
    for (const [name, items] of Object.entries(value.collections)) {
      if (!memoryName(name) || !Array.isArray(items)) continue;
      result.collections[name] = items;
    }
  }

  if (isRecord(value.keyValues)) {
    for (const [name, entries] of Object.entries(value.keyValues)) {
      if (!memoryName(name) || !Array.isArray(entries)) continue;
      const pairs: Array<[unknown, unknown]> = [];
      for (const entry of entries) {
        if (Array.isArray(entry) && entry.length === 2) {
          pairs.push([entry[0], entry[1]]);
        }
      }
      result.keyValues[name] = pairs;
    }
  }

  return result;
}

function asString(value: unknown, fallback = "", limit = MAX_STRING): string {
  return typeof value === "string" ? value.slice(0, limit) : fallback;
}

function sanitizeRun(value: unknown): RuntimeRunRecord | null {
  if (!isRecord(value)) return null;

  const now = new Date().toISOString();
  const nodes: RuntimeRunNode[] = [];
  if (Array.isArray(value.nodes)) {
    for (const raw of value.nodes.slice(0, MAX_RUN_NODES)) {
      if (!isRecord(raw)) continue;
      const id = asString(raw.id, "", 200);
      if (!id) continue;

      const node: RuntimeRunNode = { id };
      if (typeof raw.label === "string") node.label = asString(raw.label, "", 400);
      if (typeof raw.handlerType === "string") {
        node.handlerType = asString(raw.handlerType, "", 120);
      }
      if (typeof raw.status === "string") {
        node.status = asString(raw.status, "", 40);
      }
      if (isRecord(raw.outputs)) node.outputs = raw.outputs;
      if (typeof raw.error === "string") node.error = asString(raw.error);
      nodes.push(node);
    }
  }

  const waves: string[][] = [];
  if (Array.isArray(value.waves)) {
    for (const wave of value.waves.slice(0, 100)) {
      if (!Array.isArray(wave)) continue;
      waves.push(
        wave
          .filter((id): id is string => typeof id === "string")
          .slice(0, MAX_RUN_NODES)
      );
    }
  }

  const status = value.status === "error" ? "error" : "success";
  return {
    id: asString(value.id, `run-${Date.now()}`, 200),
    startedAt: asString(value.startedAt, now, 80),
    finishedAt: asString(value.finishedAt, now, 80),
    status,
    waves,
    nodes,
    ...(typeof value.error === "string"
      ? { error: asString(value.error) }
      : {}),
  };
}

function dataRoot(): string {
  return path.resolve(process.env.GRAPH_DATA_DIR?.trim() || "data");
}

function sanitizeChatMessage(
  value: unknown,
  fallbackId: string
): NodeChatMessage | null {
  if (!isRecord(value)) return null;
  const role = value.role;
  if (role !== "user" && role !== "assistant" && role !== "system") {
    return null;
  }
  const content = typeof value.content === "string" ? value.content : "";
  return {
    id: asString(value.id, fallbackId, 200) || fallbackId,
    role,
    content: content.slice(0, MAX_CHAT_CONTENT),
  };
}

function isValidChatNodeId(nodeId: string): boolean {
  return Boolean(
    nodeId &&
      nodeId.length <= 200 &&
      nodeId !== "__proto__" &&
      nodeId !== "constructor" &&
      nodeId !== "prototype"
  );
}

function sanitizeChatThreads(value: unknown): Record<string, NodeChatMessage[]> {
  const threads: Record<string, NodeChatMessage[]> = {};
  if (!isRecord(value)) return threads;
  for (const [nodeId, rawMessages] of Object.entries(value).slice(
    0,
    MAX_CHAT_NODES
  )) {
    if (!isValidChatNodeId(nodeId) || !Array.isArray(rawMessages)) {
      continue;
    }
    const messages: NodeChatMessage[] = [];
    for (const [index, raw] of rawMessages
      .slice(-MAX_CHAT_MESSAGES)
      .entries()) {
      const message = sanitizeChatMessage(raw, `msg-${index}`);
      if (message) messages.push(message);
    }
    if (messages.length > 0) threads[nodeId] = messages;
  }
  return threads;
}

function sanitizeChatDrafts(value: unknown): Record<string, string> {
  const drafts: Record<string, string> = {};
  if (!isRecord(value)) return drafts;
  for (const [nodeId, raw] of Object.entries(value).slice(0, MAX_CHAT_NODES)) {
    if (!isValidChatNodeId(nodeId) || typeof raw !== "string") continue;
    const text = raw.slice(0, MAX_CHAT_CONTENT);
    if (text) drafts[nodeId] = text;
  }
  return drafts;
}

function sanitizeOpenNodeId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const nodeId = value.trim();
  if (!nodeId || !isValidChatNodeId(nodeId)) return null;
  return nodeId;
}

function projectPaths(raw: string): {
  project: string;
  directory: string;
  memoryFile: string;
  runsFile: string;
  /** Editor manifest stored in the JSON database. */
  manifestFile: string;
  /** Older plain-markdown manifest location in the project workspace. */
  legacyWorkspaceManifestFile: string;
  metadataFile: string;
  processingFile: string;
  nodeChatsFile: string;
} {
  const project = normalizeProjectSlug(raw);
  if (!project) {
    throw new JsonDbError("A non-empty project slug is required.");
  }

  const root = dataRoot();
  const directory = path.join(root, project, "json");
  const relative = path.relative(root, directory);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new JsonDbError(`Invalid project slug "${raw}".`);
  }

  return {
    project,
    directory,
    memoryFile: path.join(directory, "memory.json"),
    runsFile: path.join(directory, "runs.json"),
    manifestFile: path.join(directory, "manifest.json"),
    legacyWorkspaceManifestFile: path.join(root, project, "workspace", "manifest.md"),
    metadataFile: path.join(directory, "metadata.json"),
    processingFile: path.join(directory, "processing.json"),
    nodeChatsFile: path.join(directory, "node-chats.json"),
  };
}

function displayDirectory(directory: string): string {
  return path
    .relative(process.cwd(), directory)
    .split(path.sep)
    .join("/");
}

async function readJson(file: string): Promise<unknown | null> {
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new JsonDbError(`Corrupt JSON database file "${file}".`);
  }
}

async function writeJson(file: string, value: unknown): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  await rename(temporary, file);
}

async function readText(file: string): Promise<string | null> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

/** Read a project's manifest source: json/manifest.json, or legacy workspace markdown. */
async function readManifestSource(
  paths: ReturnType<typeof projectPaths>
): Promise<{ source: string; title?: string; updatedAt?: string } | null> {
  let manifestDoc: unknown = null;
  try {
    manifestDoc = await readJson(paths.manifestFile);
  } catch {
    // Empty or corrupt JSON manifest: fall back to the workspace markdown.
    manifestDoc = null;
  }
  if (isRecord(manifestDoc) && typeof manifestDoc.source === "string") {
    return {
      source: manifestDoc.source,
      ...(typeof manifestDoc.title === "string"
        ? { title: manifestDoc.title }
        : {}),
      ...(typeof manifestDoc.updatedAt === "string"
        ? { updatedAt: manifestDoc.updatedAt }
        : {}),
    };
  }

  const text = await readText(paths.legacyWorkspaceManifestFile);
  if (text !== null) {
    let updatedAt: string | undefined;
    try {
      updatedAt = (await stat(paths.legacyWorkspaceManifestFile)).mtime.toISOString();
    } catch {
      updatedAt = undefined;
    }
    const title = titleFromSource(text);
    return {
      source: text,
      ...(title ? { title } : {}),
      ...(updatedAt ? { updatedAt } : {}),
    };
  }

  return null;
}

// Serialize reads/writes per project so two quick runs cannot clobber the
// run history file.
const projectQueues = new Map<string, Promise<unknown>>();

function withProjectLock<T>(
  project: string,
  task: () => Promise<T>
): Promise<T> {
  const previous = projectQueues.get(project) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(task);
  projectQueues.set(project, next);

  return next.finally(() => {
    if (projectQueues.get(project) === next) {
      projectQueues.delete(project);
    }
  }) as Promise<T>;
}

export async function loadProjectRuntime(
  rawProject: string
): Promise<StoredRuntime> {
  const paths = projectPaths(rawProject);

  return withProjectLock(paths.project, async () => {
    const memoryDoc = await readJson(paths.memoryFile);
    const runsDoc = await readJson(paths.runsFile);
    const manifest = await readManifestSource(paths);
    const metadataDoc = await readJson(paths.metadataFile);

    let memory = emptyMemory();
    let updatedAt: string | undefined;

    if (isRecord(memoryDoc)) {
      memory = sanitizeMemory(memoryDoc.memory);
      if (typeof memoryDoc.updatedAt === "string") {
        updatedAt = memoryDoc.updatedAt;
      }
    }

    const runs: RuntimeRunRecord[] = [];
    if (isRecord(runsDoc) && Array.isArray(runsDoc.runs)) {
      for (const raw of runsDoc.runs.slice(0, MAX_RUNS)) {
        const run = sanitizeRun(raw);
        if (run) runs.push(run);
      }
      if (
        typeof runsDoc.updatedAt === "string" &&
        (!updatedAt || runsDoc.updatedAt > updatedAt)
      ) {
        updatedAt = runsDoc.updatedAt;
      }
    }

    let source: string | undefined;
    let title: string | undefined;
    if (manifest) {
      source = manifest.source;
      if (manifest.title) title = manifest.title;
      if (
        manifest.updatedAt &&
        (!updatedAt || manifest.updatedAt > updatedAt)
      ) {
        updatedAt = manifest.updatedAt;
      }
    }

    let description: string | undefined;
    let harnessModel: string | undefined;
    let slug: string | undefined = paths.project;
    if (isRecord(metadataDoc)) {
      if (typeof metadataDoc.title === "string" && metadataDoc.title.trim()) {
        title = metadataDoc.title.trim();
      }
      if (typeof metadataDoc.description === "string") {
        description = metadataDoc.description;
      }
      if (typeof metadataDoc.harnessModel === "string" && metadataDoc.harnessModel.trim()) {
        harnessModel = metadataDoc.harnessModel.trim();
      }
      if (typeof metadataDoc.slug === "string" && metadataDoc.slug.trim()) {
        slug = metadataDoc.slug.trim();
      }
      if (
        typeof metadataDoc.updatedAt === "string" &&
        (!updatedAt || metadataDoc.updatedAt > updatedAt)
      ) {
        updatedAt = metadataDoc.updatedAt;
      }
    }

    return {
      project: paths.project,
      directory: displayDirectory(paths.directory),
      ...(updatedAt ? { updatedAt } : {}),
      memory,
      runs,
      ...(source !== undefined ? { source } : {}),
      ...(title ? { title } : {}),
      ...(description ? { description } : {}),
      ...(harnessModel ? { harnessModel } : {}),
    };
  });
}

function emptyGraphProcessingState(project: string): GraphProcessingState {
  const now = new Date().toISOString();
  return {
    version: 1,
    project,
    runId: null,
    status: "idle",
    startedAt: null,
    finishedAt: null,
    updatedAt: now,
    waves: [],
    nodes: {},
    edges: {},
    guardrailEdges: [],
  };
}

const GRAPH_RUN_STATUSES: readonly GraphRunStatus[] = [
  "idle",
  "running",
  "paused",
  "success",
  "error",
  "stopped",
];

const NODE_EXECUTION_STATUSES: readonly NodeExecutionStatus[] = [
  "idle",
  "running",
  "success",
  "error",
  "cancelled",
  "paused",
];

function sanitizeNodeProcessingState(
  value: unknown
): GraphNodeProcessingState | null {
  if (!isRecord(value)) return null;
  const node: GraphNodeProcessingState = {};
  if (
    typeof value.status === "string" &&
    (NODE_EXECUTION_STATUSES as readonly string[]).includes(value.status)
  ) {
    node.status = value.status as NodeExecutionStatus;
  }
  if (isRecord(value.lastOutputs)) node.lastOutputs = value.lastOutputs;
  if (typeof value.error === "string") node.error = asString(value.error);
  if (typeof value.thinkingTokens === "number" && Number.isFinite(value.thinkingTokens)) {
    node.thinkingTokens = Math.max(0, Math.round(value.thinkingTokens));
  }
  if (typeof value.outputTokens === "number" && Number.isFinite(value.outputTokens)) {
    node.outputTokens = Math.max(0, Math.round(value.outputTokens));
  }
  if (typeof value.thinkingText === "string") {
    node.thinkingText = asString(
      value.thinkingText,
      "",
      MAX_NODE_STREAM_TEXT
    );
  }
  if (typeof value.outputText === "string") {
    node.outputText = asString(value.outputText, "", MAX_NODE_STREAM_TEXT);
  }
  return node;
}

function sanitizeGraphResumeState(value: unknown): GraphResumeState | undefined {
  if (!isRecord(value)) return undefined;
  const source = asString(value.source, "", 2_000_000);

  const waves: string[][] = [];
  if (Array.isArray(value.waves)) {
    for (const wave of value.waves.slice(0, 200)) {
      if (!Array.isArray(wave)) continue;
      waves.push(
        wave
          .filter((id): id is string => typeof id === "string")
          .slice(0, MAX_RUN_NODES)
      );
    }
  }

  const completedNodeIds: string[] = [];
  if (Array.isArray(value.completedNodeIds)) {
    for (const id of value.completedNodeIds.slice(0, MAX_RUN_NODES)) {
      if (typeof id === "string" && !completedNodeIds.includes(id)) {
        completedNodeIds.push(id);
      }
    }
  }

  const remainingNodeIds: string[] = [];
  if (Array.isArray(value.remainingNodeIds)) {
    for (const id of value.remainingNodeIds.slice(0, MAX_RUN_NODES)) {
      if (typeof id === "string" && !remainingNodeIds.includes(id)) {
        remainingNodeIds.push(id);
      }
    }
  }

  const completedOutputs: Record<string, SocketValues> = {};
  if (isRecord(value.completedOutputs)) {
    for (const [id, outputs] of Object.entries(value.completedOutputs).slice(
      0,
      MAX_RUN_NODES
    )) {
      if (id && isRecord(outputs)) {
        completedOutputs[id] = outputs as SocketValues;
      }
    }
  }

  return {
    runId: typeof value.runId === "string" ? asString(value.runId, "", 200) : null,
    source,
    savedAt: asString(value.savedAt, new Date().toISOString(), 80),
    waves,
    completedNodeIds,
    completedOutputs,
    remainingNodeIds,
    ...(isRecord(value.memory)
      ? { memory: sanitizeMemory(value.memory) }
      : {}),
  };
}

function sanitizeGraphProcessingState(
  value: unknown,
  project: string
): GraphProcessingState {
  const fallback = emptyGraphProcessingState(project);
  if (!isRecord(value)) return fallback;

  const waves: string[][] = [];
  if (Array.isArray(value.waves)) {
    for (const wave of value.waves.slice(0, 200)) {
      if (!Array.isArray(wave)) continue;
      waves.push(
        wave
          .filter((id): id is string => typeof id === "string")
          .slice(0, MAX_RUN_NODES)
      );
    }
  }

  const nodes: Record<string, GraphNodeProcessingState> = {};
  if (isRecord(value.nodes)) {
    for (const [id, rawNode] of Object.entries(value.nodes).slice(0, MAX_RUN_NODES)) {
      const node = sanitizeNodeProcessingState(rawNode);
      if (id && node) nodes[id] = node;
    }
  }

  const edges: Record<string, boolean> = {};
  if (isRecord(value.edges)) {
    for (const [id, animated] of Object.entries(value.edges).slice(0, MAX_RUN_NODES)) {
      if (typeof animated === "boolean") edges[id] = animated;
    }
  }

  const guardrailEdges: string[] = [];
  if (Array.isArray(value.guardrailEdges)) {
    for (const id of value.guardrailEdges.slice(0, MAX_RUN_NODES)) {
      if (typeof id === "string" && !guardrailEdges.includes(id)) {
        guardrailEdges.push(id);
      }
    }
  }

  const status =
    typeof value.status === "string" &&
    (GRAPH_RUN_STATUSES as readonly string[]).includes(value.status)
      ? (value.status as GraphRunStatus)
      : "idle";
  const resume = sanitizeGraphResumeState(value.resume);

  return {
    version: 1,
    project,
    runId: typeof value.runId === "string" ? asString(value.runId, "", 200) : null,
    status,
    startedAt:
      typeof value.startedAt === "string"
        ? asString(value.startedAt, "", 80)
        : null,
    finishedAt:
      typeof value.finishedAt === "string"
        ? asString(value.finishedAt, "", 80)
        : null,
    updatedAt:
      typeof value.updatedAt === "string"
        ? asString(value.updatedAt, "", 80)
        : new Date().toISOString(),
    waves,
    nodes,
    edges,
    guardrailEdges,
    ...(isRecord(value.memory)
      ? { memory: sanitizeMemory(value.memory) }
      : {}),
    ...(typeof value.source === "string"
      ? { source: asString(value.source, "", 2_000_000) }
      : {}),
    ...(resume ? { resume } : {}),
    ...(typeof value.error === "string"
      ? { error: asString(value.error) }
      : {}),
  };
}

/** Load the durable graph processing state for the canvas. */
export async function loadProjectGraphState(
  rawProject: string
): Promise<GraphProcessingState> {
  const paths = projectPaths(rawProject);
  return withProjectLock(paths.project, async () => {
    const doc = await readJson(paths.processingFile);
    return sanitizeGraphProcessingState(doc, paths.project);
  });
}

/** Persist the durable graph processing state for the canvas. */
export async function saveProjectGraphState(
  rawProject: string,
  state: GraphProcessingState
): Promise<GraphProcessingState> {
  const paths = projectPaths(rawProject);
  const sanitized = sanitizeGraphProcessingState(state, paths.project);
  return withProjectLock(paths.project, async () => {
    await writeJson(paths.processingFile, sanitized);
    return sanitized;
  });
}

function storedChatsFromDocument(
  doc: unknown,
  project: string,
  directory: string
): StoredNodeChats {
  const openNodeId = isRecord(doc)
    ? sanitizeOpenNodeId(doc.openNodeId)
    : null;
  const drafts = isRecord(doc)
    ? sanitizeChatDrafts(doc.drafts)
    : {};
  return {
    project,
    directory,
    ...(isRecord(doc) && typeof doc.updatedAt === "string"
      ? { updatedAt: doc.updatedAt }
      : {}),
    threads: isRecord(doc) ? sanitizeChatThreads(doc.threads) : {},
    openNodeId: openNodeId ?? null,
    drafts,
  };
}

/** Load persisted per-node chat threads, UI state, and drafts for a project. */
export async function loadProjectNodeChats(
  rawProject: string
): Promise<StoredNodeChats> {
  const paths = projectPaths(rawProject);
  return withProjectLock(paths.project, async () => {
    const doc = await readJson(paths.nodeChatsFile);
    return storedChatsFromDocument(
      doc,
      paths.project,
      displayDirectory(paths.directory)
    );
  });
}

export interface NodeChatStatePatch {
  /** Node whose chat thread is being replaced (requires messages). */
  nodeId?: string;
  messages?: unknown;
  /** Set the currently open node chat; null closes it. */
  openNodeId?: unknown;
  /** Merge unsent prompt drafts keyed by node id (empty string clears). */
  drafts?: unknown;
}

/**
 * Update persisted node chat state: threads, open node id, and prompt drafts.
 * Only the fields present in the patch are changed.
 */
export async function saveProjectNodeChatState(
  rawProject: string,
  patch: NodeChatStatePatch
): Promise<StoredNodeChats> {
  const paths = projectPaths(rawProject);

  let nodeId: string | undefined;
  let messages: NodeChatMessage[] | undefined;
  if (patch.nodeId !== undefined || patch.messages !== undefined) {
    nodeId = typeof patch.nodeId === "string" ? patch.nodeId.trim() : "";
    if (!isValidChatNodeId(nodeId)) {
      throw new JsonDbError(
        "A valid node id is required to save chat history."
      );
    }
    if (!Array.isArray(patch.messages)) {
      throw new JsonDbError('"messages" must be an array.');
    }
    messages = [];
    for (const [index, raw] of patch.messages
      .slice(-MAX_CHAT_MESSAGES)
      .entries()) {
      const message = sanitizeChatMessage(raw, `msg-${index}`);
      if (message) messages.push(message);
    }
  }

  const updateOpenNodeId = patch.openNodeId !== undefined;
  const draftPatch = isRecord(patch.drafts) ? patch.drafts : null;

  return withProjectLock(paths.project, async () => {
    const existing = await readJson(paths.nodeChatsFile);
    const threads = isRecord(existing)
      ? sanitizeChatThreads(existing.threads)
      : {};
    if (nodeId !== undefined && messages !== undefined) {
      if (messages.length > 0) threads[nodeId] = messages;
      else delete threads[nodeId];
    }

    const drafts = isRecord(existing)
      ? sanitizeChatDrafts(existing.drafts)
      : {};
    if (draftPatch) {
      for (const [id, raw] of Object.entries(draftPatch).slice(
        0,
        MAX_CHAT_NODES
      )) {
        if (!isValidChatNodeId(id) || typeof raw !== "string") continue;
        const text = raw.slice(0, MAX_CHAT_CONTENT);
        if (text) drafts[id] = text;
        else delete drafts[id];
      }
    }

    const openNodeId = updateOpenNodeId
      ? sanitizeOpenNodeId(patch.openNodeId)
      : isRecord(existing)
      ? sanitizeOpenNodeId(existing.openNodeId)
      : null;

    const updatedAt = new Date().toISOString();
    const doc: NodeChatsDocument = {
      version: 1,
      project: paths.project,
      updatedAt,
      threads,
      openNodeId,
      drafts,
    };
    await writeJson(paths.nodeChatsFile, doc);
    return {
      project: paths.project,
      directory: displayDirectory(paths.directory),
      updatedAt,
      threads,
      openNodeId,
      drafts,
    };
  });
}

export async function saveProjectRuntime(
  rawProject: string,
  memoryValue: unknown,
  runValue?: unknown
): Promise<{
  project: string;
  directory: string;
  savedAt: string;
  run?: RuntimeRunRecord;
}> {
  const paths = projectPaths(rawProject);
  const memory = sanitizeMemory(memoryValue);
  const run = runValue === undefined ? null : sanitizeRun(runValue);

  return withProjectLock(paths.project, async () => {
    const savedAt = new Date().toISOString();

    const memoryDoc: MemoryDocument = {
      version: 1,
      project: paths.project,
      updatedAt: savedAt,
      memory,
    };
    await writeJson(paths.memoryFile, memoryDoc);

    if (run) {
      const existing = await readJson(paths.runsFile);
      const previousRuns =
        isRecord(existing) && Array.isArray(existing.runs)
          ? existing.runs
              .map((raw) => sanitizeRun(raw))
              .filter((entry): entry is RuntimeRunRecord => entry !== null)
          : [];

      const runsDoc: RunsDocument = {
        version: 1,
        project: paths.project,
        updatedAt: savedAt,
        runs: [run, ...previousRuns].slice(0, MAX_RUNS),
      };
      await writeJson(paths.runsFile, runsDoc);
    }

    return {
      project: paths.project,
      directory: displayDirectory(paths.directory),
      savedAt,
      ...(run ? { run } : {}),
    };
  });
}

function titleFromSource(source: string): string | undefined {
  const match = source.match(/^\s*#\s+(.+?)\s*$/m);
  return match?.[1]?.trim() || undefined;
}

/** Save the editor manifest for a project (autosaved by /editor/:id). */
export async function saveProjectSource(
  rawProject: string,
  source: string,
  title?: string
): Promise<{
  project: string;
  directory: string;
  savedAt: string;
  title?: string;
}> {
  if (typeof source !== "string") {
    throw new JsonDbError('Provide the manifest text as "source".');
  }

  const paths = projectPaths(rawProject);

  return withProjectLock(paths.project, async () => {
    const savedAt = new Date().toISOString();
    const resolvedTitle = title?.trim() || titleFromSource(source);

    const doc: ManifestDocument = {
      version: 1,
      project: paths.project,
      updatedAt: savedAt,
      source,
      ...(resolvedTitle ? { title: resolvedTitle } : {}),
    };
    await writeJson(paths.manifestFile, doc);
    // Remove the legacy workspace markdown once the JSON copy is written.
    await rm(paths.legacyWorkspaceManifestFile, { force: true });

    return {
      project: paths.project,
      directory: displayDirectory(paths.directory),
      savedAt,
      ...(resolvedTitle ? { title: resolvedTitle } : {}),
    };
  });
}

/** Edit project metadata (sidebar name and description). */
export async function saveProjectMetadata(
  rawProject: string,
  input: {
    title?: string;
    description?: string;
    harnessModel?: string;
    slug?: string;
  }
): Promise<{
  project: string;
  updatedAt: string;
  title?: string;
  description?: string;
  harnessModel?: string;
  slug?: string;
}> {
  const paths = projectPaths(rawProject);

  return withProjectLock(paths.project, async () => {
    const existingRaw = await readJson(paths.metadataFile);
    const existing = isRecord(existingRaw) ? existingRaw : {};

    const title =
      input.title !== undefined
        ? input.title.trim().slice(0, 200) || undefined
        : typeof existing.title === "string"
        ? existing.title.trim() || undefined
        : undefined;

    const description =
      input.description !== undefined
        ? input.description.trim().slice(0, 2_000) || undefined
        : typeof existing.description === "string"
        ? existing.description.trim() || undefined
        : undefined;

    const harnessModel =
      input.harnessModel !== undefined
        ? input.harnessModel.trim().slice(0, 200) || undefined
        : typeof existing.harnessModel === "string"
        ? existing.harnessModel.trim() || undefined
        : undefined;

    const slug =
      input.slug !== undefined
        ? input.slug.trim().slice(0, 80) || undefined
        : typeof existing.slug === "string"
        ? existing.slug.trim() || undefined
        : paths.project;

    const updatedAt = new Date().toISOString();
    const doc: MetadataDocument = {
      version: 1,
      project: paths.project,
      updatedAt,
      ...(title ? { title } : {}),
      ...(description ? { description } : {}),
      ...(harnessModel ? { harnessModel } : {}),
      ...(slug ? { slug } : {}),
    };
    await writeJson(paths.metadataFile, doc);

    return {
      project: paths.project,
      updatedAt,
      ...(title ? { title } : {}),
      ...(description ? { description } : {}),
      ...(harnessModel ? { harnessModel } : {}),
      ...(slug ? { slug } : {}),
    };
  });
}

/**
 * Move a project folder into data/.trash instead of deleting it from disk.
 */
export async function trashProject(
  rawProject: string
): Promise<{ project: string; trashedTo: string }> {
  const paths = projectPaths(rawProject);
  const projectRoot = path.dirname(paths.directory);
  const root = dataRoot();
  const trashRoot = path.join(root, ".trash");

  try {
    await stat(projectRoot);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new JsonDbError("Project not found.");
    }
    throw error;
  }

  await mkdir(trashRoot, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  let target = path.join(trashRoot, `${paths.project}-${stamp}`);

  for (let attempt = 2; attempt < 100; attempt++) {
    try {
      await stat(target);
      target = path.join(
        trashRoot,
        `${paths.project}-${stamp}-${attempt}`
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") break;
      throw error;
    }
  }

  await rename(projectRoot, target);

  return {
    project: paths.project,
    trashedTo: displayDirectory(target),
  };
}

export interface TrashItem {
  /** Trash folder name inside data/.trash. */
  id: string;
  /** Original project slug recovered from the trash folder name. */
  project: string;
  title?: string;
  description?: string;
  /** When the project was moved to trash (ISO timestamp). */
  deletedAt: string;
  /** Display path, e.g. data/.trash/<id>. */
  directory: string;
  /** True when an active project with the same slug already exists. */
  conflict: boolean;
}

export interface TrashOperationFailure {
  id: string;
  error: string;
}

const TRASH_FOLDER_PATTERN =
  /^(.+)-(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z)(?:-(\d+))?$/;

function trashRootDirectory(): string {
  return path.resolve(dataRoot(), ".trash");
}

function parseTrashFolderName(name: string): {
  project: string;
  deletedAt?: string;
} {
  const match = TRASH_FOLDER_PATTERN.exec(name);
  if (!match) return { project: name };
  const [, project, compact] = match;
  // 2026-12-15T23-36-22-184Z -> 2026-12-15T23:36:22.184Z
  const deletedAt = compact.replace(
    /^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z$/,
    "$1T$2:$3:$4.$5Z"
  );
  return { project, deletedAt };
}

function resolveTrashItem(id: string): { target: string } {
  const root = trashRootDirectory();
  if (
    !id ||
    id === "." ||
    id === ".." ||
    id.includes("/") ||
    id.includes("\\") ||
    path.basename(id) !== id
  ) {
    throw new JsonDbError("Invalid trash item id.");
  }
  const target = path.resolve(root, id);
  if (path.dirname(target) !== root) {
    throw new JsonDbError("Invalid trash item id.");
  }
  return { target };
}

async function pathExists(target: string): Promise<boolean> {
  try {
    await stat(target);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

async function readTrashJson(file: string): Promise<unknown | null> {
  try {
    return await readJson(file);
  } catch {
    return null;
  }
}

/** List every project folder currently parked in data/.trash. */
export async function listTrash(): Promise<TrashItem[]> {
  const root = trashRootDirectory();

  let entries;
  try {
    entries = await readdir(root, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }

  const items: TrashItem[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue;

    const target = path.join(root, entry.name);
    const parsed = parseTrashFolderName(entry.name);
    const metadata = await readTrashJson(
      path.join(target, "json", "metadata.json")
    );
    const manifest = await readTrashJson(
      path.join(target, "json", "manifest.json")
    );
    const manifestSource = isRecord(manifest)
      ? null
      : await readText(path.join(target, "workspace", "manifest.md"));

    let title =
      isRecord(metadata) && typeof metadata.title === "string"
        ? metadata.title
        : undefined;
    const description =
      isRecord(metadata) && typeof metadata.description === "string"
        ? metadata.description
        : undefined;
    if (!title) {
      if (isRecord(manifest) && typeof manifest.source === "string") {
        title = titleFromSource(manifest.source);
      } else if (manifestSource) {
        title = titleFromSource(manifestSource);
      }
    }

    let deletedAt = parsed.deletedAt;
    if (!deletedAt) {
      try {
        deletedAt = (await stat(target)).mtime.toISOString();
      } catch {
        deletedAt = new Date(0).toISOString();
      }
    }

    const conflict = parsed.project
      ? await pathExists(path.join(dataRoot(), parsed.project))
      : false;

    items.push({
      id: entry.name,
      project: parsed.project,
      ...(title ? { title } : {}),
      ...(description ? { description } : {}),
      deletedAt,
      directory: displayDirectory(target),
      conflict,
    });
  }

  items.sort(
    (a, b) =>
      b.deletedAt.localeCompare(a.deletedAt) || a.id.localeCompare(b.id)
  );
  return items;
}

/** Move trashed projects back to data/<project>. */
export async function restoreTrashItems(
  ids: string[]
): Promise<{ restored: string[]; failed: TrashOperationFailure[] }> {
  const restored: string[] = [];
  const failed: TrashOperationFailure[] = [];
  const root = dataRoot();

  for (const rawId of ids) {
    const id = typeof rawId === "string" ? rawId : "";
    try {
      const { target } = resolveTrashItem(id);
      let info;
      try {
        info = await stat(target);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") {
          throw new JsonDbError("Trash item not found.");
        }
        throw error;
      }
      if (!info.isDirectory()) {
        throw new JsonDbError("Trash item is not a project folder.");
      }

      const parsed = parseTrashFolderName(id);
      const project = normalizeProjectSlug(parsed.project);
      if (!project) {
        throw new JsonDbError(
          "Could not determine the project folder for this trash item."
        );
      }
      const destination = path.join(root, project);
      const relative = path.relative(root, destination);
      if (
        !relative ||
        relative.startsWith("..") ||
        path.isAbsolute(relative)
      ) {
        throw new JsonDbError("Invalid project destination.");
      }

      await withProjectLock(project, async () => {
        if (await pathExists(destination)) {
          throw new JsonDbError(
            `A project named "${project}" already exists. Rename or delete it before restoring.`
          );
        }
        await rename(target, destination);
      });

      restored.push(id);
    } catch (error) {
      failed.push({
        id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return { restored, failed };
}

/** Permanently remove trashed project folders from disk. */
export async function deleteTrashItems(
  ids: string[]
): Promise<{ deleted: string[]; failed: TrashOperationFailure[] }> {
  const deleted: string[] = [];
  const failed: TrashOperationFailure[] = [];

  for (const rawId of ids) {
    const id = typeof rawId === "string" ? rawId : "";
    try {
      const { target } = resolveTrashItem(id);
      let info;
      try {
        info = await stat(target);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") {
          throw new JsonDbError("Trash item not found.");
        }
        throw error;
      }
      if (!info.isDirectory()) {
        throw new JsonDbError("Trash item is not a project folder.");
      }
      await rm(target, { recursive: true, force: false });
      deleted.push(id);
    } catch (error) {
      failed.push({
        id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return { deleted, failed };
}

/** Projects that have at least one JSON document on disk. */
export async function listProjects(): Promise<ProjectSummary[]> {
  const root = dataRoot();

  let entries;
  try {
    entries = await readdir(root, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }

  const summaries: ProjectSummary[] = [];

  for (const entry of entries.slice(0, 200)) {
    if (!entry.isDirectory()) continue;
    const project = normalizeProjectSlug(entry.name);
    if (!project || project !== entry.name) continue;

    try {
      const stored = await loadProjectRuntime(project);
      const title = stored.title ?? titleFromSource(stored.source ?? "");
      if (!stored.updatedAt && !stored.source && stored.runs.length === 0) {
        continue;
      }

      summaries.push({
        project: stored.project,
        ...(title ? { title } : {}),
        ...(stored.description ? { description: stored.description } : {}),
        ...(stored.harnessModel ? { harnessModel: stored.harnessModel } : {}),
        ...(stored.slug ? { slug: stored.slug } : {}),
        ...(stored.updatedAt ? { updatedAt: stored.updatedAt } : {}),
        runs: stored.runs.length,
      });
    } catch {
      // Skip unreadable/corrupt projects instead of failing the whole list.
    }
  }

  return summaries.sort((a, b) =>
    (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "")
  );
}
