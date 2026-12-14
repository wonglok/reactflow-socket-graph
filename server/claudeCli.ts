import { spawn } from "node:child_process";

export type ClaudeCliErrorKind =
  | "spawn"
  | "aborted"
  | "timeout"
  | "exit"
  | "protocol";

export class ClaudeCliError extends Error {
  readonly kind: ClaudeCliErrorKind;

  constructor(message: string, kind: ClaudeCliErrorKind) {
    super(message);
    this.name = "ClaudeCliError";
    this.kind = kind;
  }
}

export interface ClaudeCliOptions {
  /** Prompt sent to `claude -p` over stdin. */
  prompt: string;
  /** Working directory for the subprocess. */
  cwd?: string;
  /** Optional model id/alias passed with --model. */
  model?: string;
  /**
   * Built-in tools to expose. "none" disables tools (used by the manifest
   * agent); "default" keeps Claude Code's normal tool set.
   */
  tools?: "none" | "default" | string;
  /** Permission mode for non-interactive tool use. */
  permissionMode?:
    | "acceptEdits"
    | "auto"
    | "bypassPermissions"
    | "manual"
    | "dontAsk"
    | "plan";
  timeoutMs?: number;
  signal?: AbortSignal;
  maxOutputBytes?: number;
}

export interface ClaudeCliResult {
  text: string;
  model?: string;
  sessionId?: string;
}

const DEFAULT_TIMEOUT_MS = 15 * 60_000;
const DEFAULT_MAX_OUTPUT_BYTES = 10 * 1024 * 1024;

interface ClaudeCliJsonResult {
  is_error?: unknown;
  subtype?: unknown;
  result?: unknown;
  session_id?: unknown;
  modelUsage?: unknown;
}

function firstModelName(modelUsage: unknown): string | undefined {
  if (
    typeof modelUsage !== "object" ||
    modelUsage === null ||
    Array.isArray(modelUsage)
  ) {
    return undefined;
  }
  const [name] = Object.keys(modelUsage);
  return name || undefined;
}

function describeFailure(
  parsed: ClaudeCliJsonResult,
  stderr: string
): string {
  const result =
    typeof parsed.result === "string" ? parsed.result.trim() : "";
  const subtype =
    typeof parsed.subtype === "string" ? parsed.subtype : "error";
  const detail = result || stderr.trim();
  return `Claude CLI failed (${subtype})${detail ? `: ${detail.slice(0, 800)}` : ""}`;
}

/**
 * Run the Claude Code CLI non-interactively and return its text result.
 *
 * The prompt is written to stdin so large manifests do not hit argv limits.
 * `--output-format json` gives a single result object with the model name.
 */
export function runClaudeCli(
  options: ClaudeCliOptions
): Promise<ClaudeCliResult> {
  const cli = process.env.CLAUDE_CLI_PATH?.trim() || "claude";
  const args = ["-p", "--output-format", "json", "--no-session-persistence"];

  const model = options.model?.trim();
  if (model) args.push("--model", model);

  if (options.tools === "none") {
    args.push("--tools", "");
  } else if (options.tools) {
    args.push("--tools", options.tools);
  }

  if (options.permissionMode) {
    args.push("--permission-mode", options.permissionMode);
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxOutputBytes =
    options.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES;
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const signal = options.signal
    ? AbortSignal.any([options.signal, timeoutSignal])
    : timeoutSignal;

  return new Promise<ClaudeCliResult>((resolve, reject) => {
    let settled = false;
    let stdout = "";
    let stderr = "";
    let outputLimitHit = false;

    const finish = (
      error: ClaudeCliError | null,
      result?: ClaudeCliResult
    ) => {
      if (settled) return;
      settled = true;
      if (error) reject(error);
      else resolve(result ?? { text: "" });
    };

    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(cli, args, {
        cwd: options.cwd,
        env: process.env,
        stdio: ["pipe", "pipe", "pipe"],
        signal,
      });
    } catch (error) {
      finish(
        new ClaudeCliError(
          `Could not start the claude CLI: ${(error as Error).message}`,
          "spawn"
        )
      );
      return;
    }

    const noteOutput = (chunk: Buffer | string, target: "stdout" | "stderr") => {
      const text = chunk.toString();
      if (target === "stdout") stdout += text;
      else stderr += text;

      if (stdout.length + stderr.length > maxOutputBytes) {
        outputLimitHit = true;
        child.kill("SIGKILL");
      }
    };

    child.stdout?.on("data", (chunk: Buffer) => noteOutput(chunk, "stdout"));
    child.stderr?.on("data", (chunk: Buffer) => noteOutput(chunk, "stderr"));

    child.on("error", (error) => {
      if (signal.aborted) return;
      finish(
        new ClaudeCliError(
          `Could not start the claude CLI: ${error.message}`,
          "spawn"
        )
      );
    });

    child.on("close", (code) => {
      if (signal.aborted) {
        if (timeoutSignal.aborted) {
          finish(
            new ClaudeCliError(
              `Claude CLI timed out after ${Math.round(timeoutMs / 1000)}s.`,
              "timeout"
            )
          );
        } else {
          finish(
            new ClaudeCliError("Claude CLI run was aborted.", "aborted")
          );
        }
        return;
      }

      if (outputLimitHit) {
        finish(
          new ClaudeCliError(
            `Claude CLI output exceeded ${maxOutputBytes} bytes.`,
            "protocol"
          )
        );
        return;
      }

      const raw = stdout.trim();
      if (code !== 0) {
        const detail = (stderr.trim() || raw).slice(0, 800);
        finish(
          new ClaudeCliError(
            `Claude CLI exited with code ${code ?? "null"}${
              detail ? `: ${detail}` : ""
            }`,
            "exit"
          )
        );
        return;
      }

      if (!raw) {
        finish(
          new ClaudeCliError("Claude CLI returned no output.", "protocol")
        );
        return;
      }

      try {
        const parsed = JSON.parse(raw) as ClaudeCliJsonResult;
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          if (parsed.is_error === true) {
            finish(
              new ClaudeCliError(
                describeFailure(parsed, stderr),
                "protocol"
              )
            );
            return;
          }

          const text =
            typeof parsed.result === "string"
              ? parsed.result
              : parsed.result == null
              ? ""
              : JSON.stringify(parsed.result);

          finish(null, {
            text,
            ...(firstModelName(parsed.modelUsage)
              ? { model: firstModelName(parsed.modelUsage) as string }
              : {}),
            ...(typeof parsed.session_id === "string"
              ? { sessionId: parsed.session_id }
              : {}),
          });
          return;
        }
      } catch {
        // Older CLI builds may stream plain text even with --output-format
        // json; fall back to the raw output.
      }

      finish(null, { text: raw });
    });

    child.stdin?.on("error", () => {
      // The close handler reports the actual failure.
    });
    child.stdin?.end(options.prompt, "utf8");
  });
}
