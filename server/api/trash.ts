import { defineHandler } from "nitro";
import {
  JsonDbError,
  deleteTrashItems,
  listTrash,
  restoreTrashItems,
} from "../jsonDatabase";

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
 * Trash bucket for projects moved to data/.trash.
 * GET  /api/trash -> list trashed projects
 * POST /api/trash { action: "restore" | "delete", ids: string[] }
 */
export default defineHandler(async (event) => {
  const method = event.req.method.toUpperCase();

  if (method === "GET") {
    try {
      return json({ items: await listTrash() });
    } catch (error) {
      return json({ error: (error as Error).message }, 500);
    }
  }

  if (method !== "POST") {
    return json(
      {
        error:
          "Use GET to list trash items, or POST with { action, ids } to restore or permanently delete them.",
      },
      405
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

  const action = typeof body.action === "string" ? body.action : "";
  if (action !== "restore" && action !== "delete") {
    return json(
      { error: 'The "action" field must be "restore" or "delete".' },
      400
    );
  }

  const ids = Array.isArray(body.ids)
    ? body.ids.filter((id): id is string => typeof id === "string")
    : [];
  if (ids.length === 0) {
    return json({ error: "Select at least one trash item." }, 400);
  }

  try {
    if (action === "restore") {
      const result = await restoreTrashItems(ids);
      if (result.restored.length === 0 && result.failed.length > 0) {
        return json(
          { error: result.failed[0].error, ok: false, ...result },
          result.failed[0].error.includes("already exists") ? 409 : 400
        );
      }
      return json({ ok: result.failed.length === 0, ...result });
    }

    const result = await deleteTrashItems(ids);
    if (result.deleted.length === 0 && result.failed.length > 0) {
      return json(
        { error: result.failed[0].error, ok: false, ...result },
        400
      );
    }
    return json({ ok: result.failed.length === 0, ...result });
  } catch (error) {
    const status = error instanceof JsonDbError ? 400 : 500;
    return json({ error: (error as Error).message }, status);
  }
});
