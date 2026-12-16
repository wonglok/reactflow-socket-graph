import { safeFetch } from "./safeFetch";

export type GraphControlAction = "run" | "run_node" | "stop";

export interface GraphControlCommand {
  id: string;
  action: GraphControlAction;
  requestedAt: string;
  source?: string;
  /** Target node id for `run_node` commands. */
  nodeId?: string;
}

export interface GraphControlAck {
  commandId: string;
  action?: GraphControlAction;
  status: "done" | "error";
  message?: string;
  acknowledgedAt: string;
}

export interface GraphControlState {
  project: string;
  command: GraphControlCommand | null;
  queued: number;
  lastAck: GraphControlAck | null;
}

async function readJson<T>(response: Response): Promise<T> {
  const payload = (await response.json().catch(() => ({}))) as {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(
      payload.error ?? `Graph control request failed (${response.status}).`
    );
  }
  return payload as T;
}

export async function getGraphControlState(
  project: string,
  signal?: AbortSignal
): Promise<GraphControlState> {
  const response = await safeFetch(
    `/api/graph-control?project=${encodeURIComponent(project)}`,
    { signal, cache: "no-store" }
  );
  return readJson<GraphControlState>(response);
}

export async function acknowledgeGraphControl(
  project: string,
  commandId: string,
  status: "done" | "error",
  message?: string,
  signal?: AbortSignal
): Promise<GraphControlState> {
  const response = await safeFetch("/api/graph-control", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      project,
      ack: { commandId, status, ...(message ? { message } : {}) },
    }),
    signal,
  });
  return readJson<GraphControlState>(response);
}

/** Stop server-side agent sessions and music/image/video generation tasks. */
export async function cancelGraphTasks(
  project: string,
  signal?: AbortSignal
): Promise<{ ok: boolean; project: string }> {
  const response = await safeFetch("/api/graph-cancel", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ project }),
    signal,
  });
  return readJson<{ ok: boolean; project: string }>(response);
}
