import { defineHandler } from "nitro";
import {
  AgentConfigError,
  getAgentStatus,
  runGraphAgent,
  type AgentHistoryMessage,
  type AgentMode,
} from "../agent";
import { ClaudeCliError } from "../claudeCli";

const MAX_BODY_BYTES = 1_000_000;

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
 * Nitro API route for the OpenRouter-backed agent.
 * GET  /api/agent  -> configuration status (never returns the key)
 * POST /api/agent  -> run the agent; `mode: "manifest"` edits the manifest and
 *                     `mode: "node"` executes one graph node from its agent text
 */
export default defineHandler(async (event) => {
  const method = event.req.method.toUpperCase();

  if (method === "GET") {
    return getAgentStatus();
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
        : "assistant";
  const source = typeof body.source === "string" ? body.source : undefined;
  const model =
    typeof body.model === "string"
      ? body.model.trim().slice(0, 200) || undefined
      : undefined;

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

  try {
    const result = await runGraphAgent(message, {
      signal: event.req.signal,
      mode,
      source,
      model,
      history,
    });
    return result;
  } catch (error) {
    const status =
      error instanceof ClaudeCliError
        ? error.kind === "aborted"
          ? 499
          : error.kind === "timeout"
            ? 504
            : 502
        : error instanceof AgentConfigError
          ? 503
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
