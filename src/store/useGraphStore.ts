import { create } from "zustand";
import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  type Connection,
  type EdgeChange,
  type NodeChange,
} from "@xyflow/react";
import type {
  GraphEdge,
  GraphNode,
  GuardrailDefinition,
  ManifestMemoryDefinition,
  ReactFlowGraphManifest,
  RuntimeMemorySnapshot,
  SocketNodeData,
} from "../types/graph";
import type { Diagnostic } from "../syntax/graphSyntax";
import {
  addWireToSource,
  appendNodeSource,
  parseGraphSource,
  patchNodeLogic,
  removeWireFromSource,
} from "../syntax/graphSyntax";
import { createDefaultRuntime } from "../engine/GraphRuntime";
import { cancelGraphTasks } from "../lib/graphControl";
import { SAMPLE_SOURCE } from "../data/sampleSource";
import {
  playDoneSound,
  prepareDoneSound,
  primeCompletionSound,
} from "../lib/completionSound";
import {
  emptyRuntimeMemory,
  loadProjectRuntime,
  projectSlugForTitle,
  saveProjectRuntime,
  type RuntimeRunRecord,
} from "../lib/runtimeDb";

const runtime = createDefaultRuntime();

/** Active run's abort controller, used by stopGraph(). */
let activeRunController: AbortController | null = null;

interface GraphStoreState {
  nodes: GraphNode[];
  edges: GraphEdge[];
  /** Top-level config inherited by every node. */
  globalConfig: Record<string, unknown>;
  guardrails: GuardrailDefinition[];
  memory: ManifestMemoryDefinition;
  source: string;
  graphTitle: string | null;
  /** Project id from /editor/:id; scopes the runtime JSON database. */
  projectId: string;
  sourceDiagnostics: Diagnostic[];
  isRunning: boolean;
  lastError: string | null;
  executionWaves: string[][];
  /** Edge ids whose guardrail agent is currently checking a value. */
  guardrailEdgeIds: Record<string, boolean>;

  onNodesChange: (changes: NodeChange<GraphNode>[]) => void;
  onEdgesChange: (changes: EdgeChange<GraphEdge>[]) => void;
  onConnect: (connection: Connection) => void;
  isValidConnection: (connection: Connection | GraphEdge) => boolean;
  updateNodeData: (nodeId: string, patch: Partial<SocketNodeData>) => void;
  updateNodeLogic: (nodeId: string, text: string) => void;
  setEdgeAnimated: (edgeId: string, animated: boolean) => void;
  setEdgeGuardrailRunning: (edgeId: string, running: boolean) => void;
  addNode: (node: GraphNode) => void;
  setSource: (source: string) => void;
  /** Replace the whole document (used when opening a project). */
  loadSource: (source: string) => void;
  setProjectId: (projectId: string) => void;
  resetSource: () => void;
  relayout: () => void;
  exportManifest: () => ReactFlowGraphManifest;
  runGraph: () => Promise<void>;
  stopGraph: () => void;
}

function mergeNodes(next: GraphNode[], previous: GraphNode[]): GraphNode[] {
  const byId = new Map(previous.map((node) => [node.id, node]));

  return next.map((node) => {
    const old = byId.get(node.id);
    if (!old) return node;

    const structure = (data: SocketNodeData) =>
      JSON.stringify([
        data.handlerType,
        data.label,
        data.inputs,
        data.outputs,
      ]);
    const changed = structure(old.data) !== structure(node.data);

    return {
      ...node,
      position: old.position,
      selected: old.selected,
      data: changed
        ? node.data
        : {
            ...node.data,
            status: old.data.status,
            lastOutputs: old.data.lastOutputs,
            error: old.data.error,
          },
    };
  });
}

function emptyMemory(): ManifestMemoryDefinition {
  return { collections: [], keyValues: [] };
}

function applySource(source: string, previousNodes: GraphNode[]) {
  const parsed = parseGraphSource(source);
  return {
    source,
    nodes: mergeNodes(parsed.manifest.nodes, previousNodes),
    edges: parsed.manifest.edges,
    globalConfig: parsed.manifest.config ?? {},
    guardrails: parsed.manifest.guardrails ?? [],
    memory: parsed.manifest.memory ?? emptyMemory(),
    graphTitle: parsed.manifest.title ?? null,
    sourceDiagnostics: parsed.diagnostics,
    lastError: null,
    guardrailEdgeIds: {},
  };
}

const initial = parseGraphSource(SAMPLE_SOURCE);

export const useGraphStore = create<GraphStoreState>((set, get) => ({
  nodes: initial.manifest.nodes,
  edges: initial.manifest.edges,
  globalConfig: initial.manifest.config ?? {},
  guardrails: initial.manifest.guardrails ?? [],
  memory: initial.manifest.memory ?? emptyMemory(),
  source: SAMPLE_SOURCE,
  graphTitle: initial.manifest.title ?? null,
  projectId: projectSlugForTitle(initial.manifest.title ?? null),
  sourceDiagnostics: initial.diagnostics,
  isRunning: false,
  lastError: null,
  executionWaves: [],
  guardrailEdgeIds: {},

  onNodesChange: (changes) =>
    set((state) => ({
      nodes: applyNodeChanges(changes, state.nodes),
    })),

  onEdgesChange: (changes) => {
    const removals = changes.filter((change) => change.type === "remove");
    if (removals.length === 0) {
      set((state) => ({
        edges: applyEdgeChanges(changes, state.edges),
      }));
      return;
    }

    const state = get();
    let source = state.source;
    for (const change of removals) {
      const edge = state.edges.find((candidate) => candidate.id === change.id);
      if (edge) source = removeWireFromSource(source, edge);
    }

    if (source === state.source) {
      set({ edges: applyEdgeChanges(changes, state.edges) });
      return;
    }

    set(applySource(source, state.nodes));
  },

  onConnect: (connection) => {
    if (
      !connection.source ||
      !connection.target ||
      !connection.sourceHandle ||
      !connection.targetHandle
    ) {
      return;
    }

    const { source } = get();
    const next = addWireToSource(source, {
      source: connection.source,
      sourceHandle: connection.sourceHandle,
      target: connection.target,
      targetHandle: connection.targetHandle,
    });

    if (next !== source) {
      get().setSource(next);
    } else {
      // Keep React Flow's local behavior for connections the text patcher
      // could not represent (for example a duplicate wire).
      set((state) => ({ edges: addEdge(connection, state.edges) }));
    }
  },

  isValidConnection: (connection) => {
    const { nodes, edges } = get();
    return runtime.resolver.isValidConnection(connection, nodes, edges);
  },

  updateNodeData: (nodeId, patch) =>
    set((state) => ({
      nodes: state.nodes.map((node) =>
        node.id === nodeId
          ? { ...node, data: { ...node.data, ...patch } }
          : node
      ),
    })),

  updateNodeLogic: (nodeId, text) => {
    const { source } = get();
    const next = patchNodeLogic(source, nodeId, text);
    if (next !== source) get().setSource(next);
  },

  setEdgeAnimated: (edgeId, animated) =>
    set((state) => ({
      edges: state.edges.map((edge) =>
        edge.id === edgeId ? { ...edge, animated } : edge
      ),
    })),

  setEdgeGuardrailRunning: (edgeId, running) =>
    set((state) => {
      const next = { ...state.guardrailEdgeIds };
      if (running) next[edgeId] = true;
      else delete next[edgeId];
      return { guardrailEdgeIds: next };
    }),

  addNode: (node) => {
    const next = appendNodeSource(get().source, node);
    get().setSource(next);
  },

  setSource: (source) => {
    set(applySource(source, get().nodes));
  },

  loadSource: (source) => {
    const parsed = parseGraphSource(source);
    set({
      source,
      nodes: parsed.manifest.nodes,
      edges: parsed.manifest.edges,
      globalConfig: parsed.manifest.config ?? {},
      guardrails: parsed.manifest.guardrails ?? [],
      memory: parsed.manifest.memory ?? emptyMemory(),
      graphTitle: parsed.manifest.title ?? null,
      sourceDiagnostics: parsed.diagnostics,
      lastError: null,
      executionWaves: [],
      guardrailEdgeIds: {},
    });
  },

  setProjectId: (projectId) => {
    set({ projectId: projectSlugForTitle(projectId) });
  },

  resetSource: () => {
    const parsed = parseGraphSource(SAMPLE_SOURCE);
    set({
      source: SAMPLE_SOURCE,
      nodes: parsed.manifest.nodes,
      edges: parsed.manifest.edges,
      globalConfig: parsed.manifest.config ?? {},
      guardrails: parsed.manifest.guardrails ?? [],
      memory: parsed.manifest.memory ?? emptyMemory(),
      graphTitle: parsed.manifest.title ?? null,
      sourceDiagnostics: parsed.diagnostics,
      lastError: null,
      executionWaves: [],
      guardrailEdgeIds: {},
    });
  },

  relayout: () => {
    const parsed = parseGraphSource(get().source);
    set({
      nodes: parsed.manifest.nodes,
      edges: parsed.manifest.edges,
      globalConfig: parsed.manifest.config ?? {},
      guardrails: parsed.manifest.guardrails ?? [],
      memory: parsed.manifest.memory ?? emptyMemory(),
      graphTitle: parsed.manifest.title ?? null,
      sourceDiagnostics: parsed.diagnostics,
      lastError: null,
      guardrailEdgeIds: {},
    });
  },

  exportManifest: () => {
    const { nodes, edges, globalConfig, guardrails, memory, graphTitle } =
      get();
    return {
      version: "2.0.0",
      id: "exported-socket-graph",
      ...(graphTitle ? { title: graphTitle } : {}),
      ...(Object.keys(globalConfig).length > 0
        ? { config: globalConfig }
        : {}),
      nodes: nodes.map(({ selected, dragging, ...rest }) => rest),
      edges: edges.map(({ animated, selected, ...rest }) => rest),
      ...(guardrails.length > 0 ? { guardrails } : {}),
      ...(memory.collections.length > 0 || memory.keyValues.length > 0
        ? { memory }
        : {}),
    };
  },

  runGraph: async () => {
    if (get().isRunning) return;
    // The run is started by a click, so unlock audio for the end chime now.
    primeCompletionSound();
    prepareDoneSound();
    const manifest = get().exportManifest();
    const project = get().projectId;
    const startedAt = new Date().toISOString();
    const controller = new AbortController();
    activeRunController = controller;

    let persistenceReady = false;
    let memorySnapshot: RuntimeMemorySnapshot = emptyRuntimeMemory();

    const buildRun = (
      status: "success" | "error",
      message?: string
    ): RuntimeRunRecord => ({
      id:
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `run-${Date.now()}`,
      startedAt,
      finishedAt: new Date().toISOString(),
      status,
      waves: get().executionWaves,
      nodes: get().nodes.map((node) => ({
        id: node.id,
        label: node.data.label,
        handlerType: node.data.handlerType,
        ...(node.data.status ? { status: node.data.status } : {}),
        ...(node.data.lastOutputs
          ? { outputs: node.data.lastOutputs }
          : {}),
        ...(node.data.error ? { error: node.data.error } : {}),
      })),
      ...(message ? { error: message } : {}),
    });

    const persistRun = async (
      status: "success" | "error",
      message?: string
    ) => {
      if (!persistenceReady) return;
      try {
        await saveProjectRuntime(project, {
          memory: memorySnapshot,
          run: buildRun(status, message),
        });
      } catch (error) {
        console.warn("Could not save runtime data:", error);
      }
    };

    try {
      const plan = runtime.resolver.resolve(manifest);
      set({
        isRunning: true,
        lastError: null,
        executionWaves: plan.waves.map((wave) => wave.map((n) => n.id)),
        guardrailEdgeIds: {},
      });

      // Load persisted typed memory for this project before execution.
      try {
        const stored = await loadProjectRuntime(project);
        memorySnapshot = stored.memory;
        persistenceReady = true;
      } catch (error) {
        console.warn("Runtime database unavailable:", error);
      }

      await runtime.execute(
        manifest,
        {
          onNodeUpdate: (nodeId, patch) =>
            get().updateNodeData(nodeId, patch),
          onEdgeUpdate: (edgeId, animated) =>
            get().setEdgeAnimated(edgeId, animated),
          onEdgeGuardrailUpdate: (edgeId, running) =>
            get().setEdgeGuardrailRunning(edgeId, running),
          onMemorySnapshot: (snapshot) => {
            memorySnapshot = snapshot;
          },
        },
        controller.signal,
        memorySnapshot,
        project
      );

      // Chime only when a declared end node actually completed.
      const finishedAtEnd = get().nodes.some(
        (node) =>
          node.data.handlerType === "end" &&
          node.data.status === "success"
      );
      if (finishedAtEnd) {
        playDoneSound();
      }

      await persistRun("success");
    } catch (err) {
      if (controller.signal.aborted) {
        set({ lastError: null });
      } else {
        const message = (err as Error).message;
        set({ lastError: message });
        await persistRun("error", message);
      }
    } finally {
      if (activeRunController === controller) activeRunController = null;
      set({ isRunning: false });
    }
  },

  stopGraph: () => {
    activeRunController?.abort();
    const project = get().projectId;
    if (!project) return;
    void cancelGraphTasks(project).catch((error) => {
      console.warn("Could not cancel graph tasks:", error);
    });
  },
}));
