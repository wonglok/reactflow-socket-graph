import { create } from "zustand";
import {
  askNodeChat,
  type AgentChatTurn,
  type AgentProgress,
  type NodeChatContext,
} from "../lib/agentClient";
import { resolveConfigForNode } from "../engine/configResolver";
import { useGraphStore } from "./useGraphStore";

export interface NodeChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
}

interface NodeChatState {
  openNodeId: string | null;
  threads: Record<string, NodeChatMessage[]>;
  sending: Record<string, boolean>;
  progress: Record<string, AgentProgress | null>;
  errors: Record<string, string | null>;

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
  threads: {},
  sending: {},
  progress: {},
  errors: {},

  openNodeChat: (nodeId) => {
    set({ openNodeId: nodeId });
  },

  closeNodeChat: () => {
    set({ openNodeId: null });
  },

  clearThread: (nodeId) => {
    controllers.get(nodeId)?.abort();
    controllers.delete(nodeId);
    set((state) => ({
      threads: { ...state.threads, [nodeId]: [] },
      sending: { ...state.sending, [nodeId]: false },
      progress: { ...state.progress, [nodeId]: null },
      errors: { ...state.errors, [nodeId]: null },
    }));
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

    set((state) => ({
      threads: { ...state.threads, [nodeId]: [...thread, userMessage] },
      sending: { ...state.sending, [nodeId]: true },
      progress: { ...state.progress, [nodeId]: null },
      errors: { ...state.errors, [nodeId]: null },
    }));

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
      set((state) => ({
        threads: {
          ...state.threads,
          [nodeId]: [...(state.threads[nodeId] ?? []), assistantMessage],
        },
      }));
    } catch (error) {
      if ((error as Error).name === "AbortError") {
        set((state) => ({
          threads: {
            ...state.threads,
            [nodeId]: [
              ...(state.threads[nodeId] ?? []),
              { id: nextId(), role: "system", content: "Request stopped." },
            ],
          },
        }));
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
