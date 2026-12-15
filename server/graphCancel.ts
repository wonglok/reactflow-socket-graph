import { cancelProjectAgentSessions } from "./agent";
import {
  cancelProjectGenerations,
  type GenerationCancelReport,
  interruptProjectGenerationProcesses,
} from "./generationCancel";
import { JsonDbError, normalizeProjectSlug } from "./jsonDatabase";

export interface GraphCancelSummary {
  project: string;
  interruptedProcesses: number;
  sessions: { total: number; cancelled: number };
  sessionError?: string;
  generations: GenerationCancelReport;
}

/**
 * Stop all backend work for a project:
 * 1. SIGINT local music/image/video skill CLIs so their cancel handlers can
 *    send job-specific cancels.
 * 2. Ask configured Unsloth Studio endpoints to cancel active image/video jobs.
 * 3. Cancel active Eve agent sessions so turns, tasks, and sandbox process
 *    groups stop.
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
    pids: [],
  }));
  const generationsTask = cancelProjectGenerations(project).catch((error) => ({
    endpoints: 0,
    cancelled: [] as string[],
    errors: [(error as Error).message || "generation cancel failed"],
  }));

  // Let music/video SIGINT handlers send their cancel_id-based cancel calls
  // before Eve tears down the sandbox process group.
  if (local.interrupted > 0) {
    await new Promise((resolve) => setTimeout(resolve, 900));
  }

  let sessions = { total: 0, cancelled: 0 };
  let sessionError: string | undefined;
  try {
    sessions = await cancelProjectAgentSessions(project);
  } catch (error) {
    sessionError = (error as Error).message || "session cancel failed";
  }

  const generations = await generationsTask;
  return {
    project,
    interruptedProcesses: local.interrupted,
    sessions,
    ...(sessionError ? { sessionError } : {}),
    generations,
  };
}
