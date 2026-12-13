import { defineHandler } from "nitro";
import path from "node:path";
import { HarnessAgent } from "@ai-sdk/harness/agent";
import { claudeCode } from "@ai-sdk/harness-claude-code";
import { createLocalSandboxSession } from "ai-sandbox-local";
import {
  JsonDbError,
  loadProjectRuntime,
  normalizeProjectSlug,
} from "../jsonDatabase";
import { ensureWorkspaceDirectory } from "../workspace";
import { withFileMetadataSandbox } from "../localSandboxCompat";
import type { HarnessV1NetworkSandboxSession } from "@ai-sdk/harness";

const DEFAULT_HARNESS_MODEL =
  process.env.HARNESS_MODEL?.trim() || "unsloth/Qwen4-35B-A3B-MLX-4bit";
const MAX_BODY_BYTES = 200_000;
const MAX_PROMPT_CHARS = 50_000;
const HARNESS_TIMEOUT_MS = 15 * 60_000;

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
 * Run one graph node through the durable Claude Code harness inside the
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

  const agent = new HarnessAgent({
    harness: claudeCode,
    id: `graph-${project}-${nodeId}`.slice(0, 120),
    model: harnessModel,
    sandboxConfig: { workDir: "." },
  });

  const timeout = AbortSignal.timeout(HARNESS_TIMEOUT_MS);
  const signal = event.req.signal
    ? AbortSignal.any([event.req.signal, timeout])
    : timeout;

  let sandboxSession: HarnessV1NetworkSandboxSession | undefined;
  let session:
    | Awaited<ReturnType<typeof agent.createSession>>
    | undefined;

  try {
    sandboxSession = withFileMetadataSandbox(
      await createLocalSandboxSession({
        workingDirectory,
        // The harness bootstrap uses pnpm; expose the project's local bin so
        // it works even when pnpm is not installed globally.
        env: {
          PATH: `${path.join(process.cwd(), "node_modules", ".bin")}${
            path.delimiter
          }${process.env.PATH ?? ""}`,
        },
        abortSignal: signal,
      })
    );
    session = await agent.createSession({
      sandboxSession,
      abortSignal: signal,
    });

    const result = await agent.generate({
      session,
      prompt,
      abortSignal: signal,
    });

    return json({
      text: result.text,
      model: harnessModel,
      project,
      nodeId,
      workspace: path.relative(process.cwd(), workingDirectory),
    });
  } catch (error) {
    const aborted = signal.aborted;
    console.error(`[harness] ${project}/${nodeId} failed:`, error);

    return json(
      {
        error: aborted
          ? "Harness run was aborted or timed out."
          : `Harness failed: ${(error as Error).message}. ` +
            "Check that the `claude` CLI is installed and authenticated, and that the harness model is available.",
      },
      aborted ? 499 : 502
    );
  } finally {
    await Promise.resolve(session?.destroy()).catch(() => undefined);
    await Promise.resolve(sandboxSession?.destroy()).catch(() => undefined);
  }
});
