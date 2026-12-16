import { defineHandler } from "nitro";
import { JsonDbError } from "../jsonDatabase";
import {
  acknowledgeGraphControl,
  enqueueGraphControl,
  getGraphControlState,
} from "../graphControl";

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
 * Graph run/stop control queue shared by the Manifest Agent tools and the
 * open editor.
 *
 * GET  /api/graph-control?project=<slug>
 *   -> { project, command, queued, lastAck }
 * POST /api/graph-control { project, action: "run" | "run_node" | "stop", source?, nodeId? }
 *   -> enqueue a control command (nodeId required for run_node)
 * POST /api/graph-control { project, ack: { commandId, status, message? } }
 *   -> acknowledge a delivered command
 */
export default defineHandler(async (event) => {
  const method = event.req.method.toUpperCase();
  const url = new URL(event.req.url);

  if (method === "GET") {
    const project = url.searchParams.get("project") ?? "";
    try {
      return json(await getGraphControlState(project));
    } catch (error) {
      return json(
        { error: (error as Error).message },
        error instanceof JsonDbError ? 400 : 500
      );
    }
  }

  if (method !== "POST") {
    return json(
      { error: "Use GET to read graph control or POST to enqueue/acknowledge." },
      405,
      { Allow: "GET, POST" }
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
    if (body.ack && typeof body.ack === "object" && !Array.isArray(body.ack)) {
      const ack = body.ack as Record<string, unknown>;
      return json(
        await acknowledgeGraphControl(
          project,
          typeof ack.commandId === "string" ? ack.commandId : "",
          ack.status,
          typeof ack.message === "string" ? ack.message : undefined
        )
      );
    }
    return json(
      await enqueueGraphControl(
        project,
        body.action,
        typeof body.source === "string" ? body.source : "api",
        typeof body.nodeId === "string" ? body.nodeId : undefined
      )
    );
  } catch (error) {
    return json(
      { error: (error as Error).message },
      error instanceof JsonDbError ? 400 : 500
    );
  }
});
