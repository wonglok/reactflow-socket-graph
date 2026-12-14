import { defineHandler } from "nitro";
import path from "node:path";
import { AgentRunError, runGraphAgent } from "../agent";
import { JsonDbError, normalizeProjectSlug } from "../jsonDatabase";
import { ensureWorkspaceDirectory } from "../workspace";

const MAX_BODY_BYTES = 200_000;
const MAX_PROMPT_CHARS = 50_000;

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

/** Absolute origin of this request, used to reach /eve/v1 on the same server. */
function requestOrigin(event: {
  req: { url: string; headers: Headers };
}): string {
  try {
    const url = new URL(event.req.url);
    if (url.origin !== "null") return url.origin;
  } catch {
    // Relative request URL; fall back to the Host header.
  }
  const host =
    event.req.headers.get("host") ??
    `127.0.0.1:${process.env.PORT?.trim() || 5173}`;
  const proto = event.req.headers.get("x-forwarded-proto") ?? "http";
  return `${proto}://${host}`;
}

/**
 * Run one graph node through the eve agent inside the project's workspace.
 *
 * POST /api/harness { project, prompt, nodeId? }
 */
export default defineHandler(async (event) => {
  if (event.req.method.toUpperCase() !== "POST") {
    return json({ error: "Use POST to run a harness node." }, 405);
  }

  const contentLength = Number(
    event.req.headers.get("content-length") ?? "0"
  );
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return json({ error: "Harness request is too large." }, 413);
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

  const project = normalizeProjectSlug(
    typeof body.project === "string" ? body.project : ""
  );
  if (!project) {
    return json({ error: "A valid project id is required." }, 400);
  }

  const prompt =
    typeof body.prompt === "string" ? body.prompt.trim() : "";
  if (!prompt) {
    return json({ error: "A non-empty prompt is required." }, 400);
  }
  if (prompt.length > MAX_PROMPT_CHARS) {
    return json(
      { error: `Prompt is too long (max ${MAX_PROMPT_CHARS} characters).` },
      400
    );
  }

  const nodeId =
    typeof body.nodeId === "string"
      ? body.nodeId.trim().slice(0, 200) || "node"
      : "node";

  let workingDirectory: string;

  try {
    const workspace = await ensureWorkspaceDirectory(project);
    workingDirectory = path.resolve(workspace.directory);
  } catch (error) {
    const status = error instanceof JsonDbError ? 400 : 500;
    return json({ error: (error as Error).message }, status);
  }

  if (body.stream === true) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        let open = true;
        const send = (name: string, payload: unknown) => {
          if (!open) return;
          try {
            controller.enqueue(
              encoder.encode(
                `event: ${name}\ndata: ${JSON.stringify(payload)}\n\n`
              )
            );
          } catch {
            open = false;
          }
        };

        try {
          send("start", { mode: "harness", project, nodeId });
          const result = await runGraphAgent(prompt, {
            mode: "harness",
            projectId: project,
            baseUrl: requestOrigin(event),
            signal: event.req.signal,
            onProgress: (progress) => send("progress", progress),
          });
          send("done", {
            text: result.text,
            model: result.model,
            project,
            nodeId,
            workspace: path.relative(process.cwd(), workingDirectory),
          });
        } catch (error) {
          send("error", {
            message: (error as Error).message || "Harness request failed.",
            kind: error instanceof AgentRunError ? error.kind : "failed",
          });
        } finally {
          open = false;
          try {
            controller.close();
          } catch {
            // The client already disconnected.
          }
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  }

  try {
    const result = await runGraphAgent(prompt, {
      mode: "harness",
      projectId: project,
      baseUrl: requestOrigin(event),
      signal: event.req.signal,
    });

    return json({
      text: result.text,
      model: result.model,
      project,
      nodeId,
      workspace: path.relative(process.cwd(), workingDirectory),
    });
  } catch (error) {
    console.error(`[harness] ${project}/${nodeId} failed:`, error);

    if (error instanceof AgentRunError) {
      const status =
        error.kind === "aborted"
          ? 499
          : error.kind === "timeout"
            ? 504
            : 502;
      return json(
        {
          error:
            error.kind === "aborted"
              ? "Harness run was aborted."
              : error.kind === "timeout"
                ? "Harness run timed out."
                : `Harness failed: ${error.message}. Check that the eve agent is running and its model is configured.`,
        },
        status
      );
    }

    return json(
      {
        error:
          `Harness failed: ${(error as Error).message}. ` +
          "Check that the eve agent is running and its model is configured.",
      },
      502
    );
  }
});
