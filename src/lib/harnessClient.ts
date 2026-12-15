import {
  postEventStream,
  toStreamNetworkError,
  type AgentProgressHandler,
} from "./agentClient";

export interface HarnessRunResponse {
  text: string;
  model: string;
  project: string;
  nodeId: string;
  workspace: string;
}

async function readJson<T>(response: Response): Promise<T> {
  const payload = (await response.json().catch(() => ({}))) as {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(
      payload.error ?? `Harness request failed (${response.status}).`
    );
  }
  return payload as T;
}

/** Execute a node prompt through the Eve workspace harness. */
export async function runHarnessNode(
  request: {
    project: string;
    prompt: string;
    nodeId?: string;
  },
  signal?: AbortSignal,
  onProgress?: AgentProgressHandler
): Promise<HarnessRunResponse> {
  if (onProgress) {
    return postEventStream<HarnessRunResponse>(
      "/api/harness",
      { ...request, stream: true },
      signal,
      onProgress
    );
  }

  try {
    const response = await fetch("/api/harness", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
      signal,
    });
    return await readJson<HarnessRunResponse>(response);
  } catch (error) {
    throw toStreamNetworkError(error, signal);
  }
}
