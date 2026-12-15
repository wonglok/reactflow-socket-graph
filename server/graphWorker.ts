import type {
  ReactFlowGraphManifest,
  RuntimeMemorySnapshot,
  SocketNodeData,
  SocketValues,
} from "../src/types/graph";
import { cancelProjectAgentSessions } from "./agent";
import { createServerGraphRuntime } from "./graphNodeRuntime";

interface WorkerStartPayload {
  project: string;
  manifest: ReactFlowGraphManifest;
  baseUrl?: string;
  memory: RuntimeMemorySnapshot;
  completedOutputs?: Record<string, SocketValues>;
}

type WorkerOutboundMessage =
  | { type: "ready" }
  | { type: "node"; nodeId: string; patch: Partial<SocketNodeData> }
  | { type: "edge"; edgeId: string; animated: boolean }
  | { type: "guardrail"; edgeId: string; running: boolean }
  | { type: "memory"; snapshot: RuntimeMemorySnapshot }
  | { type: "completed" }
  | { type: "failed"; error: string }
  | { type: "aborted" };

let activeProject: string | null = null;
let activeController: AbortController | null = null;
let shuttingDown = false;

function send(message: WorkerOutboundMessage): void {
  if (!process.connected || typeof process.send !== "function") return;
  try {
    process.send(message);
  } catch {
    // Parent process is gone.
  }
}

function sendFinalAndExit(message: WorkerOutboundMessage): void {
  if (!process.connected || typeof process.send !== "function") {
    process.exit(0);
    return;
  }
  try {
    process.send(message);
  } catch {
    process.exit(0);
    return;
  }
  // Keep the worker alive briefly so the parent receives the final message
  // before it terminates this process.
  setTimeout(() => process.exit(0), 10000).unref();
}

async function runWorkflow(payload: WorkerStartPayload): Promise<void> {
  activeProject = payload.project;
  const controller = new AbortController();
  activeController = controller;
  let settled = false;

  try {
    const runtime = createServerGraphRuntime(payload.baseUrl);
    await runtime.execute(
      payload.manifest,
      {
        onNodeUpdate: (nodeId, patch) =>
          send({ type: "node", nodeId, patch }),
        onEdgeUpdate: (edgeId, animated) =>
          send({ type: "edge", edgeId, animated }),
        onEdgeGuardrailUpdate: (edgeId, running) =>
          send({ type: "guardrail", edgeId, running }),
        onMemorySnapshot: (snapshot) =>
          send({ type: "memory", snapshot }),
      },
      controller.signal,
      payload.memory,
      payload.project,
      payload.completedOutputs
        ? { completedOutputs: payload.completedOutputs }
        : undefined
    );
    settled = true;
    if (controller.signal.aborted || shuttingDown) {
      send({ type: "aborted" });
    } else {
      sendFinalAndExit({ type: "completed" });
    }
  } catch (error) {
    if (!settled) settled = true;
    if (controller.signal.aborted || shuttingDown) {
      send({ type: "aborted" });
    } else {
      sendFinalAndExit({
        type: "failed",
        error: (error as Error)?.message || "Graph worker failed.",
      });
    }
  } finally {
    if (activeController === controller) activeController = null;
  }
}

process.on("message", (message: unknown) => {
  const data = message as { type?: string; payload?: WorkerStartPayload };
  if (data?.type === "start" && data.payload) {
    void runWorkflow(data.payload);
  }
});

async function shutdown(): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  activeController?.abort();
  const project = activeProject;
  if (project) {
    await Promise.race([
      cancelProjectAgentSessions(project).catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, 1200)),
    ]);
  }
  process.exit(0);
}

process.on("SIGTERM", () => {
  void shutdown();
});
process.on("SIGINT", () => {
  void shutdown();
});
process.on("disconnect", () => {
  void shutdown();
});

send({ type: "ready" });
