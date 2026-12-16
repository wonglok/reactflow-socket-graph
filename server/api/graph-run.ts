import { defineHandler } from "nitro";
import {
  getGraphProcessingState,
  pauseGraphRun,
  resumeGraphRun,
  startGraphRun,
  startNodeRun,
  stopGraphRun,
} from "../graphRun";
import { JsonDbError, normalizeProjectSlug } from "../jsonDatabase";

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

function requestOrigin(event: {
  req: { url: string; headers: Headers };
}): string {
  try {
    const url = new URL(event.req.url);
    if (url.origin !== "null") return url.origin;
  } catch {
    // Relative request URL; fall back to Host header.
  }
  const host =
    event.req.headers.get("host") ??
    `127.0.0.1:${process.env.PORT?.trim() || 5173}`;
  const proto = event.req.headers.get("x-forwarded-proto") ?? "http";
  return `${proto}://${host}`;
}

/**
 * Durable backend graph execution state.
 *
 * GET  /api/graph-run?project=<slug>
 *   -> durable GraphProcessingState (running / success / error / stopped)
 * POST /api/graph-run { project, action: "run", source }
 *   -> start executing the manifest in the backend and persist state
 * POST /api/graph-run { project, action: "run_node", source, nodeId }
 *   -> execute one node using saved upstream outputs
 * POST /api/graph-run { project, action: "stop" }
 *   -> abort the backend run and cancel its generation/agent work
 */
export default defineHandler(async (event) => {
  const method = event.req.method.toUpperCase();
  const url = new URL(event.req.url);

  if (method === "GET") {
    const project = url.searchParams.get("project") ?? "";
    try {
      return json(await getGraphProcessingState(project));
    } catch (error) {
      return json(
        { error: (error as Error).message },
        error instanceof JsonDbError ? 400 : 500
      );
    }
  }

  if (method !== "POST") {
    return json(
      { error: "Use GET to read graph state or POST to run/stop the graph." },
      405,
      { Allow: "GET, POST" }
    );
  }

  const contentLength = Number(
    event.req.headers.get("content-length") ?? "0"
  );
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return json({ error: "Graph run request is too large (max 2 MB)." }, 413);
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

  const action =
    body.action === "stop"
      ? "stop"
      : body.action === "pause"
        ? "pause"
        : body.action === "resume"
          ? "resume"
          : body.action === "run"
            ? "run"
            : body.action === "run_node"
              ? "run_node"
              : "";

  try {
    if (action === "stop") {
      return json(await stopGraphRun(rawProject));
    }
    if (action === "pause") {
      return json(await pauseGraphRun(rawProject));
    }
    if (action === "resume") {
      return json(
        await resumeGraphRun(rawProject, {
          baseUrl: requestOrigin(event),
        })
      );
    }
    if (action === "run_node") {
      const source = typeof body.source === "string" ? body.source : "";
      const nodeId = typeof body.nodeId === "string" ? body.nodeId : "";
      return json(
        await startNodeRun(rawProject, {
          source,
          nodeId,
          cascade: body.cascade === true,
          baseUrl: requestOrigin(event),
        })
      );
    }
    if (action !== "run") {
      return json(
        {
          error:
            'Provide "action": "run", "run_node", "pause", "resume", or "stop".',
        },
        400
      );
    }
    const source = typeof body.source === "string" ? body.source : "";
    return json(
      await startGraphRun(rawProject, {
        source,
        baseUrl: requestOrigin(event),
      })
    );
  } catch (error) {
    return json(
      { error: (error as Error).message },
      error instanceof JsonDbError ? 400 : 500
    );
  }
});
