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
  GraphProcessingState,
  GraphRunStatus,
  GuardrailDefinition,
  ManifestMemoryDefinition,
  ReactFlowGraphManifest,
  SocketNodeData,
} from "../types/graph";
import type { Diagnostic, GraphLayoutSizes } from "../syntax/graphSyntax";
import {
  addWireToSource,
  appendNodeSource,
  parseGraphSource,
  patchNodeLogic,
  removeWireFromSource,
} from "../syntax/graphSyntax";
import { createDefaultRuntime } from "../engine/GraphRuntime";
import { SAMPLE_SOURCE } from "../data/sampleSource";
import {
  playDoneSound,
  prepareDoneSound,
  primeCompletionSound,
} from "../lib/completionSound";
import {
  pauseGraphRun,
  resumeGraphRun,
  startGraphRun,
  startNodeRun,
  stopGraphRun,
} from "../lib/graphRun";
import { projectSlugForTitle } from "../lib/runtimeDb";

const runtime = createDefaultRuntime();

/** Skip redundant polling applies while the backend state is unchanged. */
let lastProcessingSignature = "";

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
  runStatus: GraphRunStatus;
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
  relayout: (sizes?: GraphLayoutSizes) => void;
  exportManifest: () => ReactFlowGraphManifest;
  /** Sync canvas node/edge/run state from the durable backend state. */
  applyProcessingState: (state: GraphProcessingState) => void;
  runGraph: () => Promise<void>;
  runNode: (nodeId: string) => Promise<void>;
  runNodeCascade: (nodeId: string) => Promise<void>;
  pauseGraph: () => void;
  resumeGraph: () => void;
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
  runStatus: "idle",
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
    lastProcessingSignature = "";
    set({
      source,
      nodes: parsed.manifest.nodes,
      edges: parsed.manifest.edges,
      globalConfig: parsed.manifest.config ?? {},
      guardrails: parsed.manifest.guardrails ?? [],
      memory: parsed.manifest.memory ?? emptyMemory(),
      graphTitle: parsed.manifest.title ?? null,
      sourceDiagnostics: parsed.diagnostics,
      isRunning: false,
      runStatus: "idle",
      lastError: null,
      executionWaves: [],
      guardrailEdgeIds: {},
    });
  },

  setProjectId: (projectId) => {
    lastProcessingSignature = "";
    set({ projectId: projectSlugForTitle(projectId) });
  },

  resetSource: () => {
    const parsed = parseGraphSource(SAMPLE_SOURCE);
    lastProcessingSignature = "";
    set({
      source: SAMPLE_SOURCE,
      nodes: parsed.manifest.nodes,
      edges: parsed.manifest.edges,
      globalConfig: parsed.manifest.config ?? {},
      guardrails: parsed.manifest.guardrails ?? [],
      memory: parsed.manifest.memory ?? emptyMemory(),
      graphTitle: parsed.manifest.title ?? null,
      sourceDiagnostics: parsed.diagnostics,
      isRunning: false,
      runStatus: "idle",
      lastError: null,
      executionWaves: [],
      guardrailEdgeIds: {},
    });
  },

  relayout: (sizes) => {
    const existing = get().nodes;
    const layoutSizes: GraphLayoutSizes = { ...(sizes ?? {}) };
    for (const node of existing) {
      if (layoutSizes[node.id]) continue;
      const width = node.measured?.width ?? node.width;
      const height = node.measured?.height ?? node.height;
      if (
        typeof width === "number" &&
        width > 0 &&
        typeof height === "number" &&
        height > 0
      ) {
        layoutSizes[node.id] = { width, height };
      }
    }

    const parsed = parseGraphSource(get().source, layoutSizes);
    const oldById = new Map(existing.map((node) => [node.id, node]));
    const nodes = parsed.manifest.nodes.map((node) => {
      const old = oldById.get(node.id);
      if (!old) return node;
      return {
        ...node,
        data: {
          ...node.data,
          status: old.data.status,
          lastOutputs: old.data.lastOutputs,
          error: old.data.error,
          thinkingTokens: old.data.thinkingTokens,
          outputTokens: old.data.outputTokens,
          thinkingText: old.data.thinkingText,
          outputText: old.data.outputText,
        },
      };
    });

    lastProcessingSignature = "";
    set({
      nodes,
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

  applyProcessingState: (processing) => {
    const signature = `${processing.project}|${processing.runId ?? ""}|${
      processing.status
    }|${processing.updatedAt}`;
    if (signature === lastProcessingSignature) return;
    lastProcessingSignature = signature;

    const previous = get();
    const nextNodes = previous.nodes.map((node) => {
      const nodeState = processing.nodes[node.id];
      if (!nodeState) return node;
      return {
        ...node,
        data: {
          ...node.data,
          status: nodeState.status,
          error: nodeState.error,
          lastOutputs: nodeState.lastOutputs,
          thinkingTokens: nodeState.thinkingTokens,
          outputTokens: nodeState.outputTokens,
          thinkingText: nodeState.thinkingText,
          outputText: nodeState.outputText,
        },
      };
    });
    const nextEdges = previous.edges.map((edge) => {
      const animated = Boolean(processing.edges[edge.id]);
      return edge.animated === animated ? edge : { ...edge, animated };
    });
    const guardrailEdgeIds: Record<string, boolean> = {};
    for (const edgeId of processing.guardrailEdges) {
      guardrailEdgeIds[edgeId] = true;
    }
    const isRunning = processing.status === "running";

    set({
      nodes: nextNodes,
      edges: nextEdges,
      isRunning,
      runStatus: processing.status,
      executionWaves: processing.waves,
      guardrailEdgeIds,
      lastError: processing.error ?? null,
    });

    if (
      previous.isRunning &&
      !isRunning &&
      processing.status === "success" &&
      nextNodes.some(
        (node) =>
          node.data.handlerType === "end" &&
          node.data.status === "success"
      )
    ) {
      playDoneSound();
    }
  },

  runGraph: async () => {
    if (get().isRunning) return;
    // The run is started by a click, so unlock audio for the end chime now.
    primeCompletionSound();
    prepareDoneSound();
    const project = get().projectId;
    if (!project) return;
    set({ lastError: null });
    try {
      const state = await startGraphRun(project, get().source);
      if (get().projectId === project) get().applyProcessingState(state);
    } catch (error) {
      if (get().projectId === project) {
        set({ lastError: (error as Error).message });
      }
    }
  },

  runNode: async (nodeId) => {
    if (get().isRunning) return;
    const project = get().projectId;
    const target = nodeId.trim();
    if (!project || !target) return;
    set({ lastError: null });
    try {
      const state = await startNodeRun(project, get().source, target);
      if (get().projectId === project) get().applyProcessingState(state);
    } catch (error) {
      if (get().projectId === project) {
        set({ lastError: (error as Error).message });
      }
    }
  },

  runNodeCascade: async (nodeId) => {
    if (get().isRunning) return;
    primeCompletionSound();
    prepareDoneSound();
    const project = get().projectId;
    const target = nodeId.trim();
    if (!project || !target) return;
    set({ lastError: null });
    try {
      const state = await startNodeRun(
        project,
        get().source,
        target,
        undefined,
        true
      );
      if (get().projectId === project) get().applyProcessingState(state);
    } catch (error) {
      if (get().projectId === project) {
        set({ lastError: (error as Error).message });
      }
    }
  },

  pauseGraph: () => {
    const project = get().projectId;
    if (!project) return;
    set((state) => ({
      isRunning: false,
      runStatus: "paused",
      guardrailEdgeIds: {},
      nodes: state.nodes.map((node) =>
        node.data.status === "running"
          ? {
              ...node,
              data: {
                ...node.data,
                status: "paused" as const,
                error: undefined,
                thinkingTokens: undefined,
                outputTokens: undefined,
              },
            }
          : node
      ),
      edges: state.edges.map((edge) =>
        edge.animated ? { ...edge, animated: false } : edge
      ),
    }));
    void pauseGraphRun(project).catch((error) => {
      console.warn("Could not pause graph run:", error);
    });
  },

  resumeGraph: () => {
    const project = get().projectId;
    if (!project) return;
    void resumeGraphRun(project)
      .then((state) => {
        if (get().projectId === project) get().applyProcessingState(state);
      })
      .catch((error) => {
        if (get().projectId === project) {
          set({ lastError: (error as Error).message });
        }
      });
  },

  stopGraph: () => {
    const project = get().projectId;
    if (!project) return;
    set((state) => ({
      isRunning: false,
      runStatus: "stopped",
      guardrailEdgeIds: {},
      nodes: state.nodes.map((node) =>
        node.data.status === "running"
          ? {
              ...node,
              data: {
                ...node.data,
                status: "cancelled" as const,
                error: undefined,
                thinkingTokens: undefined,
                outputTokens: undefined,
              },
            }
          : node
      ),
      edges: state.edges.map((edge) =>
        edge.animated ? { ...edge, animated: false } : edge
      ),
    }));
    void stopGraphRun(project).catch((error) => {
      console.warn("Could not stop graph run:", error);
    });
  },
}));
