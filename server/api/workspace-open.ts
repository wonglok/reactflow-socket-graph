import { defineHandler } from "nitro";
import { JsonDbError } from "../jsonDatabase";
import { openWorkspaceDirectory } from "../workspace";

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
 * POST /api/workspace-open { project }
 * Opens data/<project>/workspace in Finder / Explorer / the desktop file manager.
 */
export default defineHandler(async (event) => {
  if (event.req.method.toUpperCase() !== "POST") {
    return json({ error: "Use POST to open the workspace folder." }, 405);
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
    return json({
      ok: true,
      ...(await openWorkspaceDirectory(project)),
    });
  } catch (error) {
    return json(
      { error: (error as Error).message },
      error instanceof JsonDbError ? 400 : 500
    );
  }
});
