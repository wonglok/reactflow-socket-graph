import type { GraphProcessingState } from "../types/graph";
import { safeFetch } from "./safeFetch";

async function readJson<T>(response: Response): Promise<T> {
  const payload = (await response.json().catch(() => ({}))) as {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(
      payload.error ?? `Graph run request failed (${response.status}).`
    );
  }
  return payload as T;
}

export async function getGraphProcessingState(
  project: string,
  signal?: AbortSignal
): Promise<GraphProcessingState> {
  const response = await safeFetch(
    `/api/graph-run?project=${encodeURIComponent(project)}`,
    { signal, cache: "no-store" }
  );
  return readJson<GraphProcessingState>(response);
}

export async function startGraphRun(
  project: string,
  source: string,
  signal?: AbortSignal
): Promise<GraphProcessingState> {
  const response = await safeFetch("/api/graph-run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ project, action: "run", source }),
    signal,
  });
  return readJson<GraphProcessingState>(response);
}

export async function startNodeRun(
  project: string,
  source: string,
  nodeId: string,
  signal?: AbortSignal,
  cascade = false
): Promise<GraphProcessingState> {
  const response = await safeFetch("/api/graph-run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      project,
      action: "run_node",
      source,
      nodeId,
      ...(cascade ? { cascade: true } : {}),
    }),
    signal,
  });
  return readJson<GraphProcessingState>(response);
}

export async function stopGraphRun(
  project: string,
  signal?: AbortSignal
): Promise<GraphProcessingState> {
  const response = await safeFetch("/api/graph-run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ project, action: "stop" }),
    signal,
  });
  return readJson<GraphProcessingState>(response);
}

export async function pauseGraphRun(
  project: string,
  signal?: AbortSignal
): Promise<GraphProcessingState> {
  const response = await safeFetch("/api/graph-run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ project, action: "pause" }),
    signal,
  });
  return readJson<GraphProcessingState>(response);
}

export async function resumeGraphRun(
  project: string,
  signal?: AbortSignal
): Promise<GraphProcessingState> {
  const response = await safeFetch("/api/graph-run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ project, action: "resume" }),
    signal,
  });
  return readJson<GraphProcessingState>(response);
}
