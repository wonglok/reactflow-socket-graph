import { cancelProjectAgentSessions } from "./agent";
import {
  cancelProjectGenerations,
  type GenerationCancelReport,
  interruptProjectGenerationProcesses,
  isProcessAlive,
  signalProcesses,
  terminateProjectGenerationProcesses,
} from "./generationCancel";
import { JsonDbError, normalizeProjectSlug } from "./jsonDatabase";

export interface GraphCancelSummary {
  project: string;
  interruptedProcesses: number;
  terminatedProcesses: number;
  sessions: { total: number; cancelled: number };
  sessionError?: string;
  generations: GenerationCancelReport;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForProcessesToExit(
  pids: number[],
  timeoutMs: number
): Promise<void> {
  if (pids.length === 0) return;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!pids.some(isProcessAlive)) return;
    await delay(100);
  }
}

async function forceStopProcesses(pids: number[]): Promise<number> {
  const alive = pids.filter(isProcessAlive);
  if (alive.length === 0) return 0;
  signalProcesses(alive, "SIGTERM");
  await delay(300);
  signalProcesses(
    alive.filter(isProcessAlive),
    "SIGKILL"
  );
  return alive.length;
}

/**
 * Stop all backend work for a project:
 * 1. SIGINT every process working inside the project workspace (image,
 *    video, music skill CLIs, plus any helper/child processes), so the
 *    music/video cancel handlers can send job-specific cancels.
 * 2. Ask configured Unsloth Studio endpoints to cancel active image/video jobs.
 * 3. Cancel active Eve agent sessions so turns, tasks, and sandbox process
 *    groups stop.
 * 4. Force-stop anything still alive in the workspace.
 */
export async function cancelProjectWork(
  rawProject: string
): Promise<GraphCancelSummary> {
  const project = normalizeProjectSlug(rawProject);
  if (!project) {
    throw new JsonDbError("A valid project id is required.");
  }

  const local = await interruptProjectGenerationProcesses(project).catch(() => ({
    interrupted: 0,
    pids: [] as number[],
  }));
  const generationsTask = cancelProjectGenerations(project).catch((error) => ({
    endpoints: 0,
    cancelled: [] as string[],
    errors: [(error as Error).message || "generation cancel failed"],
  }));

  // Let music/video SIGINT handlers send their cancel_id-based cancel calls
  // before Eve tears down the sandbox process group. Exit is usually quick,
  // so poll instead of always sleeping the full grace period.
  if (local.interrupted > 0) {
    await waitForProcessesToExit(local.pids, 2200);
  }

  let sessions = { total: 0, cancelled: 0 };
  let sessionError: string | undefined;
  try {
    sessions = await cancelProjectAgentSessions(project);
  } catch (error) {
    sessionError = (error as Error).message || "session cancel failed";
  }

  let terminatedProcesses = await forceStopProcesses(local.pids).catch(() => 0);
  try {
    const remaining = await terminateProjectGenerationProcesses(
      project,
      "SIGTERM"
    );
    if (remaining.terminated > 0) {
      terminatedProcesses += remaining.terminated;
      await delay(300);
      const killed = await terminateProjectGenerationProcesses(
        project,
        "SIGKILL"
      );
      terminatedProcesses += killed.terminated;
    }
  } catch {
    // Best effort; session cancellation already tears down sandbox groups.
  }

  const generations = await generationsTask;
  return {
    project,
    interruptedProcesses: local.interrupted,
    terminatedProcesses,
    sessions,
    ...(sessionError ? { sessionError } : {}),
    generations,
  };
}
