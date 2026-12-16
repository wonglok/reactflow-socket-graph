import { defineHandler } from "nitro";
import {
  AgentRunError,
  getAgentStatus,
  runGraphAgent,
  type AgentHistoryMessage,
  type AgentMode,
} from "../agent";

const MAX_BODY_BYTES = 1_000_000;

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

function formatNodeChatContext(raw: unknown): string | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const ctx = raw as Record<string, unknown>;
  const id = typeof ctx.id === "string" ? ctx.id.trim().slice(0, 200) : "";
  if (!id) return undefined;

  const stringify = (value: unknown, max: number): string | undefined => {
    if (value === undefined) return undefined;
    try {
      const text = JSON.stringify(value, null, 2);
      return text ? text.slice(0, max) : undefined;
    } catch {
      return undefined;
    }
  };

  const lines: string[] = ["Current node context:", `Node id: ${id}`];
  if (typeof ctx.label === "string" && ctx.label.trim()) {
    lines.push(`Label: ${ctx.label.trim().slice(0, 400)}`);
  }
  if (typeof ctx.handlerType === "string" && ctx.handlerType.trim()) {
    lines.push(`Handler type (slug): ${ctx.handlerType.trim().slice(0, 120)}`);
  }
  if (typeof ctx.status === "string" && ctx.status.trim()) {
    lines.push(`Last run status: ${ctx.status.trim().slice(0, 40)}`);
  }
  if (typeof ctx.error === "string" && ctx.error.trim()) {
    lines.push(`Last run error: ${ctx.error.trim().slice(0, 4000)}`);
  }
  if (typeof ctx.text === "string" && ctx.text.trim()) {
    lines.push(
      "",
      "Node instructions (declared `agent:` text):",
      ctx.text.trim().slice(0, 60_000)
    );
  }

  const config = stringify(ctx.config, 40_000);
  if (config) lines.push("", "Resolved config:", config);

  const inputs = stringify(ctx.inputs, 20_000);
  if (inputs) lines.push("", "Declared input sockets:", inputs);

  const outputs = stringify(ctx.outputs, 20_000);
  if (outputs) lines.push("", "Declared output sockets:", outputs);

  const upstream = stringify(ctx.upstream, 20_000);
  if (upstream) lines.push("", "Incoming wires (upstream nodes):", upstream);

  const lastOutputs = stringify(ctx.lastOutputs, 20_000);
  if (lastOutputs) lines.push("", "Last outputs:", lastOutputs);

  return lines.join("\n");
}

/**
 * Nitro API route for the eve agent.
 * GET  /api/agent  -> eve health status
 * POST /api/agent  -> run the agent; `mode: "manifest"` edits the manifest,
 *                     `mode: "node"` executes one graph node,
 *                     `mode: "node_chat"` chats with one node (needs
 *                     `nodeContext`), and `mode: "harness"` runs a workspace
 *                     task with tools
 */
export default defineHandler(async (event) => {
  const method = event.req.method.toUpperCase();

  if (method === "GET") {
    try {
      return await getAgentStatus(requestOrigin(event));
    } catch (error) {
      return json(
        {
          configured: false,
          backend: "eve",
          error:
            (error as Error)?.message ||
            "Could not check the eve agent server.",
        },
        502
      );
    }
  }

  if (method !== "POST") {
    return json(
      { error: "Use GET for status or POST to run the agent." },
      405,
      { Allow: "GET, POST" }
    );
  }

  const contentLength = Number(
    event.req.headers.get("content-length") ?? "0"
  );
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return json(
      { error: "Request body is too large (max 1 MB)." },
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

  const message =
    typeof body.message === "string" ? body.message.trim() : "";
  if (!message) {
    return json(
      { error: 'Provide a non-empty "message" string in the JSON body.' },
      400
    );
  }

  const mode: AgentMode =
    body.mode === "manifest"
      ? "manifest"
      : body.mode === "node"
        ? "node"
        : body.mode === "node_chat"
          ? "node_chat"
          : body.mode === "harness"
            ? "harness"
            : "assistant";
  const source = typeof body.source === "string" ? body.source : undefined;
  const nodeChatContext = formatNodeChatContext(body.nodeContext);
  if (mode === "node_chat" && !nodeChatContext) {
    return json(
      {
        error:
          'Provide a "nodeContext" object with at least an "id" for node_chat.',
      },
      400
    );
  }
  const projectId =
    typeof body.project === "string" ? body.project.trim() : undefined;
  if (!projectId) {
    return json(
      {
        error:
          'Provide a "project" id so every node agent uses the same project workspace.',
      },
      400
    );
  }

  const history: AgentHistoryMessage[] = [];
  if (Array.isArray(body.history)) {
    for (const entry of body.history.slice(-12)) {
      if (!entry || typeof entry !== "object") continue;
      const { role, content } = entry as {
        role?: unknown;
        content?: unknown;
      };
      if (
        (role === "user" || role === "assistant") &&
        typeof content === "string"
      ) {
        history.push({ role, content: content.slice(0, 20_000) });
      }
    }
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
          send("start", { mode, project: projectId });
          const result = await runGraphAgent(message, {
            signal: event.req.signal,
            mode,
            source,
            history,
            projectId,
            baseUrl: requestOrigin(event),
            ...(nodeChatContext ? { nodeChatContext } : {}),
            onProgress: (progress) => send("progress", progress),
          });
          send("done", result);
        } catch (error) {
          send("error", {
            message:
              (error as Error).message || "Agent request failed.",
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
    const result = await runGraphAgent(message, {
      signal: event.req.signal,
      mode,
      source,
      history,
      projectId,
      baseUrl: requestOrigin(event),
      ...(nodeChatContext ? { nodeChatContext } : {}),
    });
    return result;
  } catch (error) {
    const status =
      error instanceof AgentRunError
        ? error.kind === "aborted"
          ? 499
          : 502
        : error instanceof SyntaxError
          ? 400
          : 500;
    return json(
      {
        error:
          (error as Error).message || "Agent request failed.",
      },
      status
    );
  }
});
