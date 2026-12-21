import { defineHandler } from "nitro";
import {
  JsonDbError,
  loadProjectNodeChats,
  normalizeProjectSlug,
  saveProjectNodeChatState,
  type NodeChatStatePatch,
} from "../jsonDatabase";

const MAX_BODY_BYTES = 4_000_000;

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
 * Persisted per-node chat history, open chat UI state, and prompt drafts.
 *
 * GET  /api/node-chats?project=<slug>
 *   -> { project, directory, updatedAt?, threads, openNodeId, drafts }
 * POST /api/node-chats { project, nodeId?, messages?, openNodeId?, drafts? }
 *   -> merge the patch and return the full chat state for the project
 */
export default defineHandler(async (event) => {
  const method = event.req.method.toUpperCase();
  const url = new URL(event.req.url);

  if (method === "GET") {
    const project = url.searchParams.get("project") ?? "";
    try {
      return json(await loadProjectNodeChats(project));
    } catch (error) {
      return json(
        { error: (error as Error).message },
        error instanceof JsonDbError ? 400 : 500
      );
    }
  }

  if (method !== "POST") {
    return json(
      { error: "Use GET to load node chats or POST to save a node chat." },
      405,
      { Allow: "GET, POST" }
    );
  }

  const contentLength = Number(
    event.req.headers.get("content-length") ?? "0"
  );
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return json({ error: "Chat payload is too large (max 4 MB)." }, 413);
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
    const patch: NodeChatStatePatch = {};
    if (body.nodeId !== undefined || body.messages !== undefined) {
      patch.nodeId = typeof body.nodeId === "string" ? body.nodeId : "";
      patch.messages = body.messages;
    }
    if ("openNodeId" in body) {
      patch.openNodeId = body.openNodeId;
    }
    if ("drafts" in body) {
      patch.drafts = body.drafts;
    }
    if (
      patch.nodeId === undefined &&
      patch.openNodeId === undefined &&
      patch.drafts === undefined
    ) {
      return json(
        { error: "Provide nodeId/messages, openNodeId, or drafts." },
        400
      );
    }
    return json(await saveProjectNodeChatState(rawProject, patch));
  } catch (error) {
    return json(
      { error: (error as Error).message },
      error instanceof JsonDbError ? 400 : 500
    );
  }
});
