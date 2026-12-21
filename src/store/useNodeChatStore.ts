import { create } from "zustand";
import {
  askNodeChat,
  type AgentChatTurn,
  type AgentProgress,
  type NodeChatContext,
} from "../lib/agentClient";
import {
  loadNodeChats,
  saveNodeChatState,
  type NodeChatStatePatch,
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
  /** Unsent prompt box text keyed by node id. */
  drafts: Record<string, string>;
  sending: Record<string, boolean>;
  progress: Record<string, AgentProgress | null>;
  errors: Record<string, string | null>;

  loadChats: (projectId: string) => Promise<void>;
  openNodeChat: (nodeId: string) => void;
  closeNodeChat: () => void;
  setDraft: (nodeId: string, text: string) => void;
  clearThread: (nodeId: string) => void;
  sendNodeChat: (nodeId: string, message: string) => Promise<void>;
  stopNodeChat: (nodeId: string) => void;
}

function nextId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

const controllers = new Map<string, AbortController>();
const saveQueues = new Map<string, Promise<void>>();
const uiSaveQueues = new Map<string, Promise<void>>();
const draftTimers = new Map<string, ReturnType<typeof setTimeout>>();
let loadToken = 0;
let localRevision = 0;
let localUiRevision = 0;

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
      await saveNodeChatState(project, { nodeId, messages: snapshot });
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

function queueUiSave(
  projectId: string,
  patch: NodeChatStatePatch
): void {
  const project = projectId.trim();
  if (!project) return;
  const key = `ui:${project}`;
  const previous = uiSaveQueues.get(key) ?? Promise.resolve();
  const next = previous
    .catch(() => undefined)
    .then(async () => {
      await saveNodeChatState(project, patch);
    })
    .catch((error) => {
      console.warn(
        `[node-chat] Could not save chat UI state for "${project}":`,
        error
      );
    });
  uiSaveQueues.set(key, next);
  void next.finally(() => {
    if (uiSaveQueues.get(key) === next) uiSaveQueues.delete(key);
  });
}

function persistDraft(
  projectId: string,
  nodeId: string,
  text: string,
  immediate = false
): void {
  const project = projectId.trim();
  if (!project || !nodeId) return;
  const key = `${project}:${nodeId}`;
  const existing = draftTimers.get(key);
  if (existing) clearTimeout(existing);
  if (immediate) {
    draftTimers.delete(key);
    queueUiSave(project, { drafts: { [nodeId]: text } });
    return;
  }
  const timer = setTimeout(() => {
    draftTimers.delete(key);
    queueUiSave(project, { drafts: { [nodeId]: text } });
  }, 300);
  draftTimers.set(key, timer);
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
  drafts: {},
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
    const uiRevisionAtStart = localUiRevision;
    set({
      activeProjectId: project,
      openNodeId: null,
      threads: {},
      drafts: {},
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
      const uiPatch =
        localUiRevision === uiRevisionAtStart
          ? {
              openNodeId:
                typeof data.openNodeId === "string" ? data.openNodeId : null,
              drafts: { ...(data.drafts ?? {}) },
            }
          : {};
      if (localRevision !== revisionAtStart) {
        const current = get().threads;
        const merged: Record<string, NodeChatMessage[]> = { ...loaded };
        for (const [nodeId, localThread] of Object.entries(current)) {
          merged[nodeId] = mergeThread(loaded[nodeId], localThread);
        }
        set({ threads: merged, ...uiPatch });
      } else {
        set({ threads: loaded, ...uiPatch });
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
    localUiRevision++;
    set({ openNodeId: nodeId });
    const project =
      get().activeProjectId ?? useGraphStore.getState().projectId;
    queueUiSave(project, { openNodeId: nodeId });
  },

  closeNodeChat: () => {
    localUiRevision++;
    set({ openNodeId: null });
    const project =
      get().activeProjectId ?? useGraphStore.getState().projectId;
    queueUiSave(project, { openNodeId: null });
  },

  setDraft: (nodeId, text) => {
    localUiRevision++;
    set((state) => {
      const next = { ...state.drafts };
      if (text) next[nodeId] = text;
      else delete next[nodeId];
      return { drafts: next };
    });
    const project =
      get().activeProjectId ?? useGraphStore.getState().projectId;
    persistDraft(project, nodeId, text);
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
    localUiRevision++;
    set((state) => {
      const drafts = { ...state.drafts };
      delete drafts[nodeId];
      return {
        activeProjectId: built.project,
        threads: { ...state.threads, [nodeId]: threadWithUser },
        drafts,
        sending: { ...state.sending, [nodeId]: true },
        progress: { ...state.progress, [nodeId]: null },
        errors: { ...state.errors, [nodeId]: null },
      };
    });
    persistDraft(built.project, nodeId, "", true);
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
