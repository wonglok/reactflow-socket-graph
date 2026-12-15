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

export type AgentToolCallStatus =
  | "preparing"
  | "requested"
  | "running"
  | "completed"
  | "failed"
  | "rejected"
  | "interrupted"
  | "abandoned";

/** One tool/agent/skill call observed in the session stream. */
export interface AgentToolCall {
  callId: string;
  name: string;
  kind?: string;
  label?: string;
  status: AgentToolCallStatus;
  inputText: string;
  outputText?: string;
  error?: string;
}

/** Live token progress for one agent turn. */
export interface AgentProgress {
  thinkingChars: number;
  outputChars: number;
  thinkingTokens: number;
  outputTokens: number;
  inputTokens: number;
  /** False once the provider's exact usage has been recorded. */
  estimated: boolean;
  /** Accumulated reasoning text streamed so far. */
  thinkingText?: string;
  /** Accumulated visible output text streamed so far. */
  outputText?: string;
  /** Tool calls observed so far, in order of appearance. */
  toolCalls?: AgentToolCall[];
}

export type AgentProgressHandler = (progress: AgentProgress) => void;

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

function parseSseBlock(block: string): {
  event: string;
  payload: unknown;
} | null {
  let event = "message";
  const dataLines: string[] = [];

  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
  }

  if (dataLines.length === 0) return null;
  return { event, payload: JSON.parse(dataLines.join("\n")) as unknown };
}

/** POST with SSE progress streaming, returning the final `done` payload. */
export async function postEventStream<T>(
  url: string,
  body: Record<string, unknown>,
  signal: AbortSignal | undefined,
  onProgress: AgentProgressHandler
): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
    },
    body: JSON.stringify({ ...body, stream: true }),
    signal,
  });

  if (!response.ok) {
    throw new Error(
      (await response
        .json()
        .catch(() => ({} as { error?: string }))
        .then((payload) => (payload as { error?: string }).error)) ??
        `Agent request failed (${response.status}).`
    );
  }

  const reader = response.body?.getReader();
  if (!reader) throw new Error("The agent stream is unavailable.");

  const decoder = new TextDecoder();
  let buffer = "";
  let result: T | null = null;
  let streamError: Error | null = null;

  const handle = (block: string) => {
    const parsed = parseSseBlock(block);
    if (!parsed) return;

    if (parsed.event === "progress") {
      onProgress(parsed.payload as AgentProgress);
    } else if (parsed.event === "done") {
      result = parsed.payload as T;
    } else if (parsed.event === "error") {
      const payload = parsed.payload as { message?: string };
      streamError = new Error(payload.message ?? "Agent request failed.");
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let boundary = buffer.indexOf("\n\n");
    while (boundary !== -1) {
      handle(buffer.slice(0, boundary));
      buffer = buffer.slice(boundary + 2);
      boundary = buffer.indexOf("\n\n");
    }
  }

  if (buffer.trim()) handle(buffer);
  if (streamError) throw streamError;
  if (!result) throw new Error("Agent stream ended without a result.");
  return result;
}

/** POST a turn, streaming progress only when a handler is provided. */
async function postAgent<T>(
  body: Record<string, unknown>,
  signal: AbortSignal | undefined,
  onProgress?: AgentProgressHandler
): Promise<T> {
  if (onProgress) {
    return postEventStream<T>("/api/agent", body, signal, onProgress);
  }

  const response = await fetch("/api/agent", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  return readJson<T>(response);
}

/** Ask the eve assistant a question. */
export async function askAgent(
  message: string,
  signal?: AbortSignal,
  projectId?: string,
  onProgress?: AgentProgressHandler
): Promise<AgentRunResponse> {
  return postAgent<AgentRunResponse>(
    { message, ...(projectId ? { project: projectId } : {}) },
    signal,
    onProgress
  );
}

/** Execute one graph node from its agent text and return the raw reply. */
export async function askNodeAgent(
  message: string,
  signal?: AbortSignal,
  projectId?: string,
  onProgress?: AgentProgressHandler
): Promise<AgentRunResponse> {
  return postAgent<AgentRunResponse>(
    {
      message,
      mode: "node",
      ...(projectId ? { project: projectId } : {}),
    },
    signal,
    onProgress
  );
}

/** Ask the manifest-editing agent for a revised graph manifest. */
export async function askManifestAgent(
  request: {
    message: string;
    source: string;
    history?: AgentChatTurn[];
    project?: string;
  },
  signal?: AbortSignal,
  onProgress?: AgentProgressHandler
): Promise<ManifestAgentResponse> {
  return postAgent<ManifestAgentResponse>(
    { ...request, mode: "manifest" },
    signal,
    onProgress
  );
}

/** Check whether the eve agent server is reachable. */
export async function getAgentStatus(
  signal?: AbortSignal
): Promise<AgentStatusResponse> {
  const response = await fetch("/api/agent", { signal, cache: "no-store" });
  return readJson<AgentStatusResponse>(response);
}
