import { getSelectedModel } from "./modelSelection";

export interface AgentRunResponse {
  text: string;
  model: string;
}

export interface AvailableModel {
  id: string;
  name?: string;
  contextLength?: number;
}

export interface ModelCatalogResponse {
  defaultModel: string;
  models: AvailableModel[];
}

export interface ManifestAgentResponse extends AgentRunResponse {
  /** Complete updated manifest extracted by the server, when available. */
  manifest?: string;
}

export interface AgentChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface AgentStatusResponse {
  configured: boolean;
  baseURL?: string;
  model?: string;
  /** Backend used by the Manifest Agent chat. */
  manifestBackend?: "claude-cli";
  /** Default model used by the in-app agents. */
  manifestModel?: string;
  defaultModel?: string;
  modelSelection?: "env" | "default";
  error?: string;
}

async function readJson<T>(response: Response): Promise<T> {
  const payload = (await response.json().catch(() => ({}))) as {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(
      payload.error ?? `Agent request failed (${response.status}).`
    );
  }
  return payload as T;
}

/** Ask the OpenRouter-backed agent a question. */
export async function askAgent(
  message: string,
  signal?: AbortSignal
): Promise<AgentRunResponse> {
  const model = getSelectedModel();
  const response = await fetch("/api/agent", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, ...(model ? { model } : {}) }),
    signal,
  });
  return readJson<AgentRunResponse>(response);
}

/** Execute one graph node from its agent text and return the raw reply. */
export async function askNodeAgent(
  message: string,
  signal?: AbortSignal
): Promise<AgentRunResponse> {
  const model = getSelectedModel();
  const response = await fetch("/api/agent", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message,
      mode: "node",
      ...(model ? { model } : {}),
    }),
    signal,
  });
  return readJson<AgentRunResponse>(response);
}

/** Ask the manifest-editing agent for a revised graph manifest. */
export async function askManifestAgent(
  request: {
    message: string;
    source: string;
    history?: AgentChatTurn[];
  },
  signal?: AbortSignal
): Promise<ManifestAgentResponse> {
  const model = getSelectedModel();
  const response = await fetch("/api/agent", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...request,
      mode: "manifest",
      ...(model ? { model } : {}),
    }),
    signal,
  });
  return readJson<ManifestAgentResponse>(response);
}

/** Check whether the server sees OPENROUTER_API_KEY. */
export async function getAgentStatus(
  signal?: AbortSignal
): Promise<AgentStatusResponse> {
  const response = await fetch("/api/agent", { signal, cache: "no-store" });
  return readJson<AgentStatusResponse>(response);
}

/** List the text models exposed by OpenRouter. */
export async function getModelCatalog(
  signal?: AbortSignal
): Promise<ModelCatalogResponse> {
  const response = await fetch("/api/models", { signal, cache: "no-store" });
  return readJson<ModelCatalogResponse>(response);
}
