import { create } from "zustand";
import {
  askNodeChat,
  type AgentChatTurn,
  type AgentProgress,
  type NodeChatContext,
} from "../lib/agentClient";
import {
  loadNodeChats,
  saveNodeChatThread,
  type PersistedNodeChatMessage,
} from "../lib/nodeChats";
import { resolveConfigForNode } from "../engine/configResolver";
import { useGraphStore } from "./useGraphStore";

export interface NodeChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
}

interface NodeChatState {
  openNodeId: string | null;
  activeProjectId: string | null;
  threads: Record<string, NodeChatMessage[]>;
  sending: Record<string, boolean>;
  progress: Record<string, AgentProgress | null>;
  errors: Record<string, string | null>;

  loadChats: (projectId: string) => Promise<void>;
  openNodeChat: (nodeId: string) => void;
  closeNodeChat: () => void;
  clearThread: (nodeId: string) => void;
  sendNodeChat: (nodeId: string, message: string) => Promise<void>;
  stopNodeChat: (nodeId: string) => void;
}

function nextId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

const controllers = new Map<string, AbortController>();
const saveQueues = new Map<string, Promise<void>>();
let loadToken = 0;
let localRevision = 0;

function queueChatSave(
  projectId: string,
  nodeId: string,
  messages: NodeChatMessage[]
): void {
  const project = projectId.trim();
  if (!project || !nodeId) return;
  const key = `${project}:${nodeId}`;
  const snapshot: PersistedNodeChatMessage[] = messages.map((message) => ({
    id: message.id,
    role: message.role,
    content: message.content,
  }));
  const previous = saveQueues.get(key) ?? Promise.resolve();
  const next = previous
    .catch(() => undefined)
    .then(async () => {
      await saveNodeChatThread(project, nodeId, snapshot);
    })
    .catch((error) => {
      console.warn(
        `[node-chat] Could not save chat history for "${nodeId}" in "${project}":`,
        error
      );
    });
  saveQueues.set(key, next);
  void next.finally(() => {
    if (saveQueues.get(key) === next) saveQueues.delete(key);
  });
}

function mergeThread(
  loaded: NodeChatMessage[] | undefined,
  local: NodeChatMessage[] | undefined
): NodeChatMessage[] {
  if (!local || local.length === 0) return loaded ?? [];
  if (!loaded || loaded.length === 0) return local;
  const seen = new Set<string>();
  const merged: NodeChatMessage[] = [];
  for (const message of [...loaded, ...local]) {
    if (seen.has(message.id)) continue;
    seen.add(message.id);
    merged.push(message);
  }
  return merged;
}

function buildNodeContext(nodeId: string): {
  project: string;
  nodeContext: NodeChatContext;
} | null {
  const graph = useGraphStore.getState();
  const node = graph.nodes.find((candidate) => candidate.id === nodeId);
  if (!node) return null;

  const nodeIds = graph.nodes.map((candidate) => candidate.id);
  const config = resolveConfigForNode(graph.globalConfig, nodeIds, nodeId);
  const upstream = graph.edges
    .filter((edge) => edge.target === nodeId)
    .map((edge) => ({
      sourceNodeId: edge.source,
      sourceHandle: edge.sourceHandle ?? "",
      targetHandle: edge.targetHandle ?? "",
      ...(edge.data?.guardrail ? { guardrail: edge.data.guardrail } : {}),
    }));

  return {
    project: graph.projectId,
    nodeContext: {
      id: node.id,
      label: node.data.label,
      handlerType: node.data.handlerType,
      ...(node.data.text ? { text: node.data.text } : {}),
      ...(node.data.status ? { status: node.data.status } : {}),
      ...(node.data.error ? { error: node.data.error } : {}),
      config,
      inputs: node.data.inputs.map((socket) => ({
        id: socket.id,
        ...(socket.label ? { label: socket.label } : {}),
        kind: socket.kind,
        ...(socket.multi ? { multi: true } : {}),
        ...(socket.defaultValue !== undefined
          ? { defaultValue: socket.defaultValue }
          : {}),
      })),
      outputs: node.data.outputs.map((socket) => ({
        id: socket.id,
        ...(socket.label ? { label: socket.label } : {}),
        kind: socket.kind,
        ...(socket.multi ? { multi: true } : {}),
        ...(socket.defaultValue !== undefined
          ? { defaultValue: socket.defaultValue }
          : {}),
      })),
      ...(upstream.length > 0 ? { upstream } : {}),
      ...(node.data.lastOutputs
        ? { lastOutputs: node.data.lastOutputs }
        : {}),
    },
  };
}

export const useNodeChatStore = create<NodeChatState>((set, get) => ({
  openNodeId: null,
  activeProjectId: null,
  threads: {},
  sending: {},
  progress: {},
  errors: {},

  loadChats: async (projectId) => {
    const project = projectId.trim();
    if (!project) return;
    const token = ++loadToken;

    for (const controller of controllers.values()) controller.abort();
    controllers.clear();
    const revisionAtStart = localRevision;
    set({
      activeProjectId: project,
      openNodeId: null,
      threads: {},
      sending: {},
      progress: {},
      errors: {},
    });

    try {
      const data = await loadNodeChats(project);
      if (token !== loadToken || get().activeProjectId !== project) return;
      const loaded = (data.threads ?? {}) as Record<
        string,
        NodeChatMessage[]
      >;
      if (localRevision !== revisionAtStart) {
        const current = get().threads;
        const merged: Record<string, NodeChatMessage[]> = { ...loaded };
        for (const [nodeId, localThread] of Object.entries(current)) {
          merged[nodeId] = mergeThread(loaded[nodeId], localThread);
        }
        set({ threads: merged });
      } else {
        set({ threads: loaded });
      }
    } catch (error) {
      if (token !== loadToken || get().activeProjectId !== project) return;
      console.warn(
        `[node-chat] Could not load chat history for "${project}":`,
        error
      );
    }
  },

  openNodeChat: (nodeId) => {
    set({ openNodeId: nodeId });
  },

  closeNodeChat: () => {
    set({ openNodeId: null });
  },

  clearThread: (nodeId) => {
    controllers.get(nodeId)?.abort();
    controllers.delete(nodeId);
    localRevision++;
    set((state) => ({
      threads: { ...state.threads, [nodeId]: [] },
      sending: { ...state.sending, [nodeId]: false },
      progress: { ...state.progress, [nodeId]: null },
      errors: { ...state.errors, [nodeId]: null },
    }));
    const project =
      get().activeProjectId ?? useGraphStore.getState().projectId;
    queueChatSave(project, nodeId, []);
  },

  stopNodeChat: (nodeId) => {
    controllers.get(nodeId)?.abort();
  },

  sendNodeChat: async (nodeId, raw) => {
    const message = raw.trim();
    if (!message || get().sending[nodeId]) return;

    const built = buildNodeContext(nodeId);
    if (!built) {
      set((state) => ({
        errors: {
          ...state.errors,
          [nodeId]: "This node is no longer in the manifest.",
        },
      }));
      return;
    }

    const thread = get().threads[nodeId] ?? [];
    const history: AgentChatTurn[] = thread
      .filter((entry) => entry.role === "user" || entry.role === "assistant")
      .slice(-8)
      .map((entry) => ({
        role: entry.role === "user" ? "user" : "assistant",
        content: entry.content,
      }));

    const userMessage: NodeChatMessage = {
      id: nextId(),
      role: "user",
      content: message,
    };
    const threadWithUser = [...thread, userMessage];

    localRevision++;
    set((state) => ({
      activeProjectId: built.project,
      threads: { ...state.threads, [nodeId]: threadWithUser },
      sending: { ...state.sending, [nodeId]: true },
      progress: { ...state.progress, [nodeId]: null },
      errors: { ...state.errors, [nodeId]: null },
    }));
    queueChatSave(built.project, nodeId, threadWithUser);

    const controller = new AbortController();
    controllers.set(nodeId, controller);

    try {
      const response = await askNodeChat(
        {
          message,
          history,
          project: built.project,
          nodeContext: built.nodeContext,
        },
        controller.signal,
        (progress) => {
          set((state) => ({
            progress: { ...state.progress, [nodeId]: progress },
          }));
        }
      );

      const assistantMessage: NodeChatMessage = {
        id: nextId(),
        role: "assistant",
        content: response.text?.trim() || "(empty reply)",
      };
      const nextThread = [
        ...(get().threads[nodeId] ?? []),
        assistantMessage,
      ];
      localRevision++;
      set((state) => ({
        threads: {
          ...state.threads,
          [nodeId]: nextThread,
        },
      }));
      queueChatSave(built.project, nodeId, nextThread);
    } catch (error) {
      if ((error as Error).name === "AbortError") {
        const nextThread: NodeChatMessage[] = [
          ...(get().threads[nodeId] ?? []),
          { id: nextId(), role: "system", content: "Request stopped." },
        ];
        localRevision++;
        set((state) => ({
          threads: {
            ...state.threads,
            [nodeId]: nextThread,
          },
        }));
        queueChatSave(built.project, nodeId, nextThread);
      } else {
        set((state) => ({
          errors: {
            ...state.errors,
            [nodeId]: (error as Error).message,
          },
        }));
      }
    } finally {
      if (controllers.get(nodeId) === controller) controllers.delete(nodeId);
      set((state) => ({
        sending: { ...state.sending, [nodeId]: false },
        progress: { ...state.progress, [nodeId]: null },
      }));
    }
  },
}));
