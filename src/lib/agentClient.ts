export interface AgentRunResponse {
  text: string;
  model: string;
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
  /** True when the eve agent server is reachable. */
  configured: boolean;
  /** Every agent call runs through the eve agent. */
  backend?: "eve";
  /** Workflow id reported by the eve health route. */
  workflowId?: string;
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

/** Ask the eve assistant a question. */
export async function askAgent(
  message: string,
  signal?: AbortSignal,
  projectId?: string
): Promise<AgentRunResponse> {
  const response = await fetch("/api/agent", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message,
      ...(projectId ? { project: projectId } : {}),
    }),
    signal,
  });
  return readJson<AgentRunResponse>(response);
}

/** Execute one graph node from its agent text and return the raw reply. */
export async function askNodeAgent(
  message: string,
  signal?: AbortSignal,
  projectId?: string
): Promise<AgentRunResponse> {
  const response = await fetch("/api/agent", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message,
      mode: "node",
      ...(projectId ? { project: projectId } : {}),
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
    project?: string;
  },
  signal?: AbortSignal
): Promise<ManifestAgentResponse> {
  const response = await fetch("/api/agent", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...request, mode: "manifest" }),
    signal,
  });
  return readJson<ManifestAgentResponse>(response);
}

/** Check whether the eve agent server is reachable. */
export async function getAgentStatus(
  signal?: AbortSignal
): Promise<AgentStatusResponse> {
  const response = await fetch("/api/agent", { signal, cache: "no-store" });
  return readJson<AgentStatusResponse>(response);
}
