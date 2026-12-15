import type { Node, Edge, Viewport } from "@xyflow/react";
import type { AgentProgress } from "../lib/agentClient";

export type BuiltinSocketKind =
  | "string"
  | "number"
  | "boolean"
  | "json"
  | "record[]"
  | "any";

export interface SocketDefinition {
  id: string;
  label?: string;
  kind: BuiltinSocketKind | (string & {});
  multi?: boolean;
  required?: boolean;
  defaultValue?: unknown;
}

export type NodeExecutionStatus =
  | "idle"
  | "running"
  | "success"
  | "error"
  | "cancelled"
  | "paused";

export interface SocketNodeData extends Record<string, unknown> {
  handlerType: string;
  label: string;
  /** Free-form editable body. Supports @input.socketId, @config.key, @output and @nodeId tokens. */
  text?: string;
  inputs: SocketDefinition[];
  outputs: SocketDefinition[];
  status?: NodeExecutionStatus;
  lastOutputs?: Record<string, unknown>;
  error?: string;
  /** Live reasoning tokens reported while the node's agent runs. */
  thinkingTokens?: number;
  /** Live output tokens reported while the node's agent runs. */
  outputTokens?: number;
  /** Streamed reasoning text (tail-capped) while the node's agent runs. */
  thinkingText?: string;
  /** Streamed visible output text (tail-capped) while the node's agent runs. */
  outputText?: string;
}

export type GraphNode = Node<SocketNodeData, "socketNode">;

/**
 * A checker that runs on the value flowing along an edge before the target
 * node receives it. Edges reference a guardrail by name.
 */
export interface GuardrailDefinition {
  name: string;
  label?: string;
  description?: string;
  /** Agent instructions: reply ALLOW or "BLOCK: reason". */
  agent: string;
}

export type GraphEdge = Edge<{
  coercedFrom?: string;
  /** Name of the guardrail checking this edge, if any. */
  guardrail?: string;
  /** Presentation-only: the guardrail is currently running. */
  guardrailRunning?: boolean;
}>;

/** A field in an object-typed memory value. */
export interface MemoryFieldDefinition {
  id: string;
  kind: string;
  /** Defaults to true. */
  required?: boolean;
}

/** Either a scalar kind (`string`, `number`, `json`, …) or an object schema. */
export interface MemoryTypeDefinition {
  kind?: string;
  fields?: MemoryFieldDefinition[];
}

export interface CollectionMemoryDefinition {
  name: string;
  label?: string;
  description?: string;
  /** Schema for each object inserted into the collection. */
  item: MemoryTypeDefinition;
}

export interface KeyValueMemoryDefinition {
  name: string;
  label?: string;
  description?: string;
  key: MemoryTypeDefinition;
  value: MemoryTypeDefinition;
}

export interface ManifestMemoryDefinition {
  collections: CollectionMemoryDefinition[];
  keyValues: KeyValueMemoryDefinition[];
}

/** Per-run typed collection memory exposed to node handlers. */
export interface RuntimeMemoryCollection {
  readonly name: string;
  readonly size: number;
  insert(value: unknown): unknown;
  insertMany(values: unknown[]): unknown[];
  all(): unknown[];
  find(predicate: (value: unknown) => boolean): unknown[];
  clear(): void;
}

/** Per-run typed key-value memory exposed to node handlers. */
export interface RuntimeMemoryKeyValue {
  readonly name: string;
  readonly size: number;
  get(key: unknown): unknown;
  set(key: unknown, value: unknown): void;
  has(key: unknown): boolean;
  delete(key: unknown): boolean;
  entries(): Array<[unknown, unknown]>;
  clear(): void;
}

/** Serializable shape stored in the JSON database between runs. */
export interface RuntimeMemorySnapshot {
  collections: Record<string, unknown[]>;
  keyValues: Record<string, Array<[unknown, unknown]>>;
}

export type GraphRunStatus =
  | "idle"
  | "running"
  | "paused"
  | "success"
  | "error"
  | "stopped";

/** Durable per-node canvas state for the current/last backend run. */
export interface GraphNodeProcessingState {
  status?: NodeExecutionStatus;
  lastOutputs?: Record<string, unknown>;
  error?: string;
  thinkingTokens?: number;
  outputTokens?: number;
  thinkingText?: string;
  outputText?: string;
}

/** Durable backend checkpoint needed to resume a paused/interrupted run. */
export interface GraphResumeState {
  runId: string | null;
  source: string;
  savedAt: string;
  waves: string[][];
  completedNodeIds: string[];
  completedOutputs: Record<string, SocketValues>;
  remainingNodeIds: string[];
  memory?: RuntimeMemorySnapshot;
}

/**
 * Durable processing state owned by the backend so the canvas can restore
 * statuses, outputs, progress, and waves after a browser refresh.
 */
export interface GraphProcessingState {
  version: 1;
  project: string;
  runId: string | null;
  status: GraphRunStatus;
  startedAt: string | null;
  finishedAt: string | null;
  updatedAt: string;
  waves: string[][];
  nodes: Record<string, GraphNodeProcessingState>;
  /** Edge id -> animated flag while values travel along the edge. */
  edges: Record<string, boolean>;
  /** Edge ids currently being checked by a guardrail. */
  guardrailEdges: string[];
  memory?: RuntimeMemorySnapshot;
  /** Manifest source captured for this run and used when resuming. */
  source?: string;
  /** Backend-maintained resume checkpoint, persisted on every state change. */
  resume?: GraphResumeState;
  error?: string;
}

export interface RuntimeMemory {
  readonly collections: Map<string, RuntimeMemoryCollection>;
  readonly keyValues: Map<string, RuntimeMemoryKeyValue>;
  collection(name: string): RuntimeMemoryCollection;
  keyValue(name: string): RuntimeMemoryKeyValue;
  /** Serialize the current stores for persistence. */
  snapshot(): RuntimeMemorySnapshot;
}

export interface ReactFlowGraphManifest {
  version?: string;
  id?: string;
  title?: string;
  /** Top-level defaults inherited by every node; node config overrides these. */
  config?: Record<string, unknown>;
  nodes: GraphNode[];
  edges: GraphEdge[];
  guardrails?: GuardrailDefinition[];
  memory?: ManifestMemoryDefinition;
  viewport?: Viewport;
}

export type SocketValues = Record<string, unknown>;

export interface NodeContext {
  nodeId: string;
  label: string;
  /** Project id from /editor/:id; harness nodes run in its workspace. */
  projectId: string;
  /** Editable node body (agent instructions). */
  text: string;
  config: Record<string, unknown>;
  outputs: SocketDefinition[];
  /** Typed memory declared in the manifest and shared for this run. */
  memory: RuntimeMemory;
  signal: AbortSignal;
  /** Reports live token counts while this node's agent turn streams. */
  onProgress?: (progress: AgentProgress) => void;
}

export type NodeHandler = (
  inputs: SocketValues,
  context: NodeContext
) => Promise<SocketValues> | SocketValues;
