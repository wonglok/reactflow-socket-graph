import { safeFetch } from "./safeFetch";

export type NodeChatRole = "user" | "assistant" | "system";

export interface PersistedNodeChatMessage {
  id: string;
  role: NodeChatRole;
  content: string;
}

export interface NodeChatThreadsResponse {
  project: string;
  directory?: string;
  updatedAt?: string;
  threads: Record<string, PersistedNodeChatMessage[]>;
  openNodeId?: string | null;
  drafts?: Record<string, string>;
}

export interface NodeChatStatePatch {
  nodeId?: string;
  messages?: PersistedNodeChatMessage[];
  openNodeId?: string | null;
  drafts?: Record<string, string>;
}

async function readJson<T>(response: Response): Promise<T> {
  const payload = (await response.json().catch(() => ({}))) as {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(
      payload.error ?? `Node chat request failed (${response.status}).`
    );
  }
  return payload as T;
}

export async function loadNodeChats(
  project: string,
  signal?: AbortSignal
): Promise<NodeChatThreadsResponse> {
  const response = await safeFetch(
    `/api/node-chats?project=${encodeURIComponent(project)}`,
    { signal, cache: "no-store" }
  );
  return readJson<NodeChatThreadsResponse>(response);
}

export async function saveNodeChatState(
  project: string,
  patch: NodeChatStatePatch,
  signal?: AbortSignal
): Promise<NodeChatThreadsResponse> {
  const response = await safeFetch("/api/node-chats", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ project, ...patch }),
    signal,
  });
  return readJson<NodeChatThreadsResponse>(response);
}

export async function saveNodeChatThread(
  project: string,
  nodeId: string,
  messages: PersistedNodeChatMessage[],
  signal?: AbortSignal
): Promise<NodeChatThreadsResponse> {
  return saveNodeChatState(project, { nodeId, messages }, signal);
}
