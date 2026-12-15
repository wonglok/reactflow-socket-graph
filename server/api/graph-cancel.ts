import { defineHandler } from "nitro";
import { cancelProjectWork } from "../graphCancel";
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

/**
 * POST /api/graph-cancel { project }
 *
 * Cancels all backend generation and agent work for a project. Used by the
 * graph run stop flow and available directly for stop-graph tools.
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
  if (!normalizeProjectSlug(rawProject)) {
    return json(
      { error: new JsonDbError("A valid project id is required.").message },
      400
    );
  }

  try {
    const summary = await cancelProjectWork(rawProject);
    return json({ ok: true, ...summary });
  } catch (error) {
    return json(
      { error: (error as Error).message },
      error instanceof JsonDbError ? 400 : 500
    );
  }
});
