import { defineHandler } from "nitro";
import { cancelProjectAgentSessions } from "../agent";
import {
  cancelProjectGenerations,
  interruptProjectGenerationProcesses,
} from "../generationCancel";
import { JsonDbError, normalizeProjectSlug } from "../jsonDatabase";

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * POST /api/graph-cancel { project }
 *
 * Stops work started by a running graph:
 * 1. SIGINT local music/image/video skill CLIs in the project workspace so
 *    their cancel handlers can send job-specific cancels.
 * 2. Ask configured Unsloth Studio MCP endpoints to cancel active image/video
 *    generations.
 * 3. Cancel active Eve agent sessions, which stops turns, tasks, and sandbox
 *    process groups.
 */
export default defineHandler(async (event) => {
  if (event.req.method.toUpperCase() !== "POST") {
    return json({ error: "Use POST to cancel graph tasks." }, 405);
  }

  let body: Record<string, unknown>;
  try {
    body = (await event.req.json()) as Record<string, unknown>;
  } catch {
    return json({ error: "Request body must be valid JSON." }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ error: "Request body must be a JSON object." }, 400);
  }

  const rawProject = typeof body.project === "string" ? body.project : "";
  const project = normalizeProjectSlug(rawProject);
  if (!project) {
    return json(
      { error: new JsonDbError("A valid project id is required.").message },
      400
    );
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
  if (local.interrupted > 0) await delay(900);

  let sessions = { total: 0, cancelled: 0 };
  let sessionError: string | undefined;
  try {
    sessions = await cancelProjectAgentSessions(project);
  } catch (error) {
    sessionError = (error as Error).message || "session cancel failed";
  }

  const generations = await generationsTask;
  return json({
    ok: true,
    project,
    interruptedProcesses: local.interrupted,
    sessions,
    ...(sessionError ? { sessionError } : {}),
    generations,
  });
});
