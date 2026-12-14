import { defineHandler } from "nitro";
import path from "node:path";
import { runClaudeCli, ClaudeCliError } from "../claudeCli";
import {
  JsonDbError,
  loadProjectRuntime,
  normalizeProjectSlug,
} from "../jsonDatabase";
import { ensureWorkspaceDirectory } from "../workspace";

const DEFAULT_HARNESS_MODEL =
  process.env.HARNESS_MODEL?.trim() || "claude-sonnet-4-5";
const MAX_BODY_BYTES = 200_000;
const MAX_PROMPT_CHARS = 50_000;
const HARNESS_TIMEOUT_MS = 15 * 60_000;
const MAX_HARNESS_OUTPUT_BYTES = 5 * 1024 * 1024;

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
 * Run one graph node through a spawned Claude Code CLI process inside the
 * project's workspace.
 *
 * POST /api/harness { project, prompt, nodeId?, model? }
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
  let harnessModel = DEFAULT_HARNESS_MODEL;

  try {
    const stored = await loadProjectRuntime(project);
    if (stored.harnessModel) harnessModel = stored.harnessModel;
    if (typeof body.model === "string" && body.model.trim()) {
      harnessModel = body.model.trim().slice(0, 200);
    }

    const workspace = await ensureWorkspaceDirectory(project);
    workingDirectory = path.resolve(workspace.directory);
  } catch (error) {
    const status = error instanceof JsonDbError ? 400 : 500;
    return json({ error: (error as Error).message }, status);
  }

  try {
    const result = await runClaudeCli({
      prompt,
      cwd: workingDirectory,
      model: harnessModel,
      // Harness nodes edit files and run commands autonomously. There is no
      // sandbox isolation; only the project workspace path is enforced.
      permissionMode: "bypassPermissions",
      timeoutMs: HARNESS_TIMEOUT_MS,
      signal: event.req.signal,
      maxOutputBytes: MAX_HARNESS_OUTPUT_BYTES,
    });

    return json({
      text: result.text,
      model: result.model ?? harnessModel,
      project,
      nodeId,
      workspace: path.relative(process.cwd(), workingDirectory),
    });
  } catch (error) {
    console.error(`[harness] ${project}/${nodeId} failed:`, error);

    if (error instanceof ClaudeCliError) {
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
                : `Harness failed: ${error.message}. Check that the \`claude\` CLI is installed and authenticated, and that the harness model is available.`,
        },
        status
      );
    }

    return json(
      {
        error:
          `Harness failed: ${(error as Error).message}. ` +
          "Check that the `claude` CLI is installed and authenticated.",
      },
      502
    );
  }
});
