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

/** Execute a node prompt through the local Claude Code harness. */
export async function runHarnessNode(
  request: {
    project: string;
    prompt: string;
    nodeId?: string;
  },
  signal?: AbortSignal
): Promise<HarnessRunResponse> {
  const response = await fetch("/api/harness", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal,
  });
  return readJson<HarnessRunResponse>(response);
}
