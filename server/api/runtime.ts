import { defineHandler } from "nitro";
import {
  JsonDbError,
  loadProjectRuntime,
  saveProjectRuntime,
} from "../jsonDatabase";

const MAX_BODY_BYTES = 2_000_000;

function json(
  payload: unknown,
  status = 200,
  headers: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...headers,
    },
  });
}

/**
 * JSON runtime database.
 * GET  /api/runtime?project=<slug>  -> { memory, runs, directory }
 * POST /api/runtime                 -> save memory and (optionally) a run
 */
export default defineHandler(async (event) => {
  const method = event.req.method.toUpperCase();

  if (method === "GET") {
    const url = new URL(event.req.url);
    const project = url.searchParams.get("project") ?? "";

    try {
      return await loadProjectRuntime(project);
    } catch (error) {
      const status = error instanceof JsonDbError ? 400 : 500;
      return json({ error: (error as Error).message }, status);
    }
  }

  if (method !== "POST") {
    return json(
      { error: "Use GET to load runtime data or POST to save it." },
      405,
      { Allow: "GET, POST" }
    );
  }

  const contentLength = Number(
    event.req.headers.get("content-length") ?? "0"
  );
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return json(
      { error: "Runtime payload is too large (max 2 MB)." },
      413
    );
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

  const project = typeof body.project === "string" ? body.project : "";

  try {
    const saved = await saveProjectRuntime(project, body.memory, body.run);
    return json({ ok: true, ...saved });
  } catch (error) {
    const status = error instanceof JsonDbError ? 400 : 500;
    return json({ error: (error as Error).message }, status);
  }
});
