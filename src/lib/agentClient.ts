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

export type StreamErrorKind =
  | "timeout"
  | "network"
  | "stream"
  | "parse"
  | "server";

/** Normalized error thrown by every streaming network call. */
export class StreamNetworkError extends Error {
  readonly kind: StreamErrorKind;
  readonly status?: number;
  readonly cause?: unknown;

  constructor(
    message: string,
    kind: StreamErrorKind,
    options: { cause?: unknown; status?: number } = {}
  ) {
    super(message);
    this.name = "StreamNetworkError";
    this.kind = kind;
    if (options.status !== undefined) this.status = options.status;
    if (options.cause !== undefined) this.cause = options.cause;
  }
}

const STREAM_TIMEOUT_PATTERN =
  /tcp\s*stream|tcpstream|timed?\s*out|\btimeout\b|etimedout|und_err_(?:body|headers|connect)_timeout/i;

const STREAM_NETWORK_PATTERN =
  /failed to fetch|load failed|network\s*error|econnreset|econnrefused|econnaborted|enotfound|ehostunreach|socket hang up|terminated|premature close|err_stream|body stream/i;

function createAbortError(error?: unknown): Error {
  if (error instanceof Error && error.name === "AbortError") return error;
  const abortError = new Error("The stream request was aborted.");
  abortError.name = "AbortError";
  return abortError;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error) return error;
  if (error && typeof error === "object") {
    const candidate = error as { message?: unknown; code?: unknown };
    if (typeof candidate.message === "string" && candidate.message) {
      return candidate.message;
    }
    if (typeof candidate.code === "string" && candidate.code) {
      return candidate.code;
    }
  }
  return "";
}

/**
 * Turn any fetch/reader/stream failure into a predictable error.
 * Aborts from the caller's signal stay `AbortError`; timeouts (including
 * TCPStream timeouts) and network drops become `StreamNetworkError`.
 */
function normalizeStreamError(
  error: unknown,
  signal: AbortSignal | undefined,
  isAborted: boolean
): Error {
  if (signal?.aborted || isAborted) return createAbortError(error);
  if (error instanceof StreamNetworkError) return error;
  if (error instanceof Error && error.name === "AbortError") return error;

  const message = errorMessage(error);
  const code =
    error && typeof error === "object"
      ? String((error as { code?: unknown }).code ?? "")
      : "";
  const probe = `${message} ${code}`.trim();

  if (STREAM_TIMEOUT_PATTERN.test(probe)) {
    return new StreamNetworkError(
      `Stream request timed out${message ? ` (${message})` : ""}. Please try again.`,
      "timeout",
      { cause: error }
    );
  }

  if (error instanceof TypeError || STREAM_NETWORK_PATTERN.test(probe)) {
    return new StreamNetworkError(
      `Stream network error${
        message ? `: ${message}` : ""
      }. Check your connection and try again.`,
      "network",
      { cause: error }
    );
  }

  return new StreamNetworkError(
    message || "Agent stream failed.",
    "stream",
    { cause: error }
  );
}

/** Normalize any network failure on a stream-capable request. */
export function toStreamNetworkError(
  error: unknown,
  signal?: AbortSignal
): Error {
  return normalizeStreamError(error, signal, signal?.aborted ?? false);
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

  try {
    return { event, payload: JSON.parse(dataLines.join("\n")) as unknown };
  } catch (error) {
    throw new StreamNetworkError(
      "Received a malformed event from the agent stream.",
      "parse",
      { cause: error }
    );
  }
}

/** POST with SSE progress streaming, returning the final `done` payload. */
export async function postEventStream<T>(
  url: string,
  body: Record<string, unknown>,
  signal: AbortSignal | undefined,
  onProgress: AgentProgressHandler
): Promise<T> {
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  let aborted = false;

  const onAbort = () => {
    aborted = true;
    // Unblock a pending read() when the caller cancels mid-stream.
    if (reader) {
      void reader.cancel().catch(() => {});
    }
  };
  if (signal) {
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
  }

  try {
    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify({ ...body, stream: true }),
        signal,
      });
    } catch (error) {
      throw normalizeStreamError(error, signal, aborted);
    }

    if (!response.ok) {
      const payload = (await response
        .json()
        .catch(() => ({}))) as { error?: string };
      throw new StreamNetworkError(
        payload.error ?? `Agent request failed (${response.status}).`,
        "server",
        { status: response.status }
      );
    }

    if (!response.body) {
      throw new StreamNetworkError(
        "The agent stream is unavailable.",
        "stream"
      );
    }

    try {
      reader = response.body.getReader();
    } catch (error) {
      throw normalizeStreamError(error, signal, aborted);
    }

    const decoder = new TextDecoder();
    let buffer = "";
    let result: T | null = null;
    let streamError: Error | null = null;

    const handle = (block: string) => {
      const parsed = parseSseBlock(block);
      if (!parsed) return;

      if (parsed.event === "progress") {
        try {
          onProgress(parsed.payload as AgentProgress);
        } catch (error) {
          // A UI progress callback must not tear down the network stream.
          console.error("[agentClient] progress handler failed:", error);
        }
      } else if (parsed.event === "done") {
        result = parsed.payload as T;
      } else if (parsed.event === "error") {
        const payload = parsed.payload as { message?: string };
        streamError = new StreamNetworkError(
          payload.message ?? "Agent request failed.",
          "server"
        );
      }
    };

    while (true) {
      if (signal?.aborted || aborted) throw createAbortError();
      let chunk: { done: boolean; value?: Uint8Array };
      try {
        chunk = await reader.read();
      } catch (error) {
        throw normalizeStreamError(error, signal, aborted);
      }
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });

      let boundary = buffer.indexOf("\n\n");
      while (boundary !== -1) {
        handle(buffer.slice(0, boundary));
        buffer = buffer.slice(boundary + 2);
        boundary = buffer.indexOf("\n\n");
      }
    }

    if (signal?.aborted || aborted) throw createAbortError();
    if (buffer.trim()) handle(buffer);
    if (streamError) throw streamError;
    if (!result) {
      throw new StreamNetworkError(
        "Agent stream ended without a result.",
        "stream"
      );
    }
    return result;
  } catch (error) {
    throw normalizeStreamError(error, signal, aborted);
  } finally {
    signal?.removeEventListener("abort", onAbort);
    if (reader) {
      try {
        await reader.cancel();
      } catch {
        // Stream already closed or errored.
      }
      try {
        reader.releaseLock();
      } catch {
        // Lock already released.
      }
    }
  }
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

  try {
    const response = await fetch("/api/agent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
    return await readJson<T>(response);
  } catch (error) {
    throw toStreamNetworkError(error, signal);
  }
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

export interface NodeChatContext {
  id: string;
  label?: string;
  handlerType?: string;
  text?: string;
  status?: string;
  error?: string;
  config?: Record<string, unknown>;
  inputs?: Array<{
    id: string;
    label?: string;
    kind: string;
    multi?: boolean;
    defaultValue?: unknown;
  }>;
  outputs?: Array<{
    id: string;
    label?: string;
    kind: string;
    multi?: boolean;
    defaultValue?: unknown;
  }>;
  upstream?: Array<{
    sourceNodeId: string;
    sourceHandle: string;
    targetHandle: string;
    guardrail?: string;
  }>;
  lastOutputs?: Record<string, unknown>;
}

/** Chat with one specific graph node inside the project workspace. */
export async function askNodeChat(
  request: {
    message: string;
    history?: AgentChatTurn[];
    project?: string;
    nodeContext: NodeChatContext;
  },
  signal?: AbortSignal,
  onProgress?: AgentProgressHandler
): Promise<AgentRunResponse> {
  return postAgent<AgentRunResponse>(
    { ...request, mode: "node_chat" },
    signal,
    onProgress
  );
}

/** Check whether the eve agent server is reachable. */
export async function getAgentStatus(
  signal?: AbortSignal
): Promise<AgentStatusResponse> {
  try {
    const response = await fetch("/api/agent", { signal, cache: "no-store" });
    return await readJson<AgentStatusResponse>(response);
  } catch (error) {
    throw toStreamNetworkError(error, signal);
  }
}
