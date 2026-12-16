import { Client, type ClientSession, type SessionStreamEvent } from "eve/client";
import type { Delivery } from "eve/sessions";
import { buildManifestInput, extractManifestBlock } from "./manifestEdit";

export type AgentMode =
  | "assistant"
  | "manifest"
  | "node"
  | "node_chat"
  | "harness";

/** Manifest edits run in `agents/manifest`; everything else in `agents/runtime`. */
function agentNameFor(mode: AgentMode): "manifest" | "runtime" {
  return mode === "manifest" ? "manifest" : "runtime";
}

const ASSISTANT_INSTRUCTIONS = [
  "You are the assistant embedded in a node-graph editor.",
  "Nodes have typed sockets. In the editor's syntax, @input.socketId references an input socket,",
  "@config.key references a config value, @output references the node's result, and @nodeId references another node.",
  "Answer concisely. When you propose graph changes, describe them using that syntax.",
].join(" ");

const NODE_INSTRUCTIONS = [
  "You execute exactly one node in a node-graph runtime.",
  "Follow the node's agent instructions using the provided config and inputs.",
  "Every node agent shares this project's workspace; your sandbox working directory is the same directory for all nodes, so files written by one node are visible to later nodes.",
  "You may use the workspace tools when the node's instructions require reading or writing files.",
  "Return only a single valid JSON object with exactly the declared output keys.",
  "Do not use Markdown fences, prose, explanations, or extra keys.",
  "Match each value to the declared kind: string, number, boolean, json, record, any, or an array when the socket is marked [].",
  "If the node has no declared outputs, return {}.",
].join("\n");

const HARNESS_INSTRUCTIONS = [
  "You execute one harness node in the Graph Idea runtime.",
  "Your sandbox working directory is the current project's workspace.",
  "Use the available tools to inspect, edit, and run whatever the task requires.",
  "When you finish, reply with a short report of what changed and any command output that matters.",
].join("\n");

const NODE_CHAT_INSTRUCTIONS = [
  "You are chatting with the user about one specific node in a node-graph workflow.",
  "The node's id, label, declared agent instructions, resolved config, sockets, and last outputs are provided below.",
  "Your sandbox working directory is the current project's workspace — the same directory this node uses when it runs.",
  "Use the available workspace tools (bash, read_file, write_file, edit_file) to inspect files, update outputs, and redo or regenerate specific items when the user asks (for example regenerate one image, segment, video, or song item).",
  "Follow the node's declared instructions and project config where relevant. Change only what the user asked for; preserve other items and unrelated files.",
  "This is a conversation, not a node execution: reply in concise plain prose with a short report of what you checked or changed and any files touched. Do not wrap your reply in JSON unless the user asks.",
].join("\n");

const MODEL_LABEL =
  process.env.EVE_MODEL_LABEL?.trim() || "deepseek/deepseek-v4.1-flash";

/** Live eve sessions keyed by project, so stop-graph can cancel them. */
const activeSessionsByProject = new Map<string, Set<ClientSession>>();

function projectSessionKey(projectId: string): string {
  return projectId.trim().toLowerCase();
}

function registerActiveSession(
  projectId: string | undefined,
  session: ClientSession
): void {
  const key = projectId?.trim() ? projectSessionKey(projectId) : "";
  if (!key) return;
  let set = activeSessionsByProject.get(key);
  if (!set) {
    set = new Set();
    activeSessionsByProject.set(key, set);
  }
  set.add(session);
}

function unregisterActiveSession(
  projectId: string | undefined,
  session: ClientSession
): void {
  const key = projectId?.trim() ? projectSessionKey(projectId) : "";
  if (!key) return;
  const set = activeSessionsByProject.get(key);
  if (!set) return;
  set.delete(session);
  if (set.size === 0) activeSessionsByProject.delete(key);
}

/**
 * Request cooperative cancellation of every active eve session for a project.
 * Cancelling a session stops its turn, working tasks, and sandbox commands.
 */
export async function cancelProjectAgentSessions(
  projectId: string
): Promise<{ total: number; cancelled: number }> {
  const key = projectSessionKey(projectId);
  const sessions = key ? activeSessionsByProject.get(key) : undefined;
  if (!sessions || sessions.size === 0) {
    return { total: 0, cancelled: 0 };
  }
  const list = Array.from(sessions);
  const results = await Promise.allSettled(
    list.map((session) => session.cancel())
  );
  return {
    total: list.length,
    cancelled: results.filter((result) => result.status === "fulfilled").length,
  };
}

export type AgentErrorKind = "aborted" | "failed";

export class AgentRunError extends Error {
  readonly kind: AgentErrorKind;

  constructor(message: string, kind: AgentErrorKind) {
    super(message);
    this.name = "AgentRunError";
    this.kind = kind;
  }
}

export interface AgentRunResult {
  text: string;
  model: string;
  /** Extracted manifest when the agent edited one. */
  manifest?: string;
}

export interface AgentHistoryMessage {
  role: "user" | "assistant";
  content: string;
}

export type AgentToolCallStatus =
  | "preparing"
  | "requested"
  | "running"
  | "completed"
  | "failed"
  | "rejected"
  | "interrupted"
  | "abandoned";

/** One tool/agent/skill call observed in the session stream. */
export interface AgentToolCall {
  callId: string;
  name: string;
  kind?: string;
  label?: string;
  status: AgentToolCallStatus;
  /** Streamed or final input, capped for display. */
  inputText: string;
  /** Latest progress output or final output, capped for display. */
  outputText?: string;
  error?: string;
}

/** Live token progress for one agent turn. */
export interface AgentProgress {
  /** Characters of reasoning received so far. */
  thinkingChars: number;
  /** Characters of visible output received so far. */
  outputChars: number;
  /** Reasoning tokens received so far. */
  thinkingTokens: number;
  /** Output tokens: estimated while streaming, exact after `usage.recorded`. */
  outputTokens: number;
  /** Input tokens reported by the provider; 0 until usage arrives. */
  inputTokens: number;
  /** False once the provider's exact usage has been recorded. */
  estimated: boolean;
  /** Accumulated reasoning text streamed so far. */
  thinkingText: string;
  /** Accumulated visible output text streamed so far. */
  outputText: string;
  /** Tool calls observed so far, in order of appearance. */
  toolCalls: AgentToolCall[];
}

export type AgentProgressHandler = (progress: AgentProgress) => void;

export interface AgentRunOptions {
  signal?: AbortSignal;
  mode?: AgentMode;
  /** Current manifest source, included for manifest edits. */
  source?: string;
  /** Formatted context block describing the node for `node_chat` turns. */
  nodeChatContext?: string;
  /** Prior chat turns, oldest first. */
  history?: AgentHistoryMessage[];
  /** Project slug; selects `data/<project>/workspace` as the sandbox root. */
  projectId?: string;
  /** Origin where the eve routes are mounted (the app origin). */
  baseUrl?: string;
  /** Receives throttled token progress while the turn streams. */
  onProgress?: AgentProgressHandler;
}

export interface AgentStatus {
  configured: boolean;
  /** All agent calls run through the eve agent server. */
  backend: "eve";
  /** Workflow id reported by the eve health route. */
  workflowId?: string;
  error?: string;
}

function eveOrigin(baseUrl?: string): string {
  const configured = process.env.EVE_BASE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  if (baseUrl) return baseUrl.replace(/\/+$/, "");
  return `http://127.0.0.1:${process.env.PORT?.trim() || 5173}`;
}

/** Base URL of one named workspace agent, e.g. http://host/eve/manifest. */
function eveBaseUrl(mode: AgentMode, baseUrl?: string): string {
  return `${eveOrigin(baseUrl)}/eve/${agentNameFor(mode)}`;
}

function instructionsFor(mode: AgentMode): string {
  switch (mode) {
    case "node":
      return NODE_INSTRUCTIONS;
    case "node_chat":
      return NODE_CHAT_INSTRUCTIONS;
    case "harness":
      return HARNESS_INSTRUCTIONS;
    default:
      return ASSISTANT_INSTRUCTIONS;
  }
}

function createClient(options: AgentRunOptions, mode: AgentMode): Client {
  const project = options.projectId?.trim();
  if (!project) {
    throw new AgentRunError(
      "A project id is required to select the shared project workspace.",
      "failed"
    );
  }
  const token = process.env.EVE_API_TOKEN?.trim();

  return new Client({
    baseUrl: eveBaseUrl(mode, options.baseUrl),
    headers: {
      "x-eve-project": project,
      ...(token ? { "x-eve-token": token } : {}),
    },
  });
}

const TOOL_TEXT_LIMIT = 4000;

function capToolText(text: string): string {
  if (text.length <= TOOL_TEXT_LIMIT) return text;
  return `${text.slice(0, TOOL_TEXT_LIMIT)}\n… (truncated)`;
}

function appendToolDelta(current: string, delta: string): string {
  if (current.length >= TOOL_TEXT_LIMIT) return current;
  return capToolText(current + delta);
}

function formatToolValue(value: unknown): string {
  if (typeof value === "string") return capToolText(value);
  try {
    return capToolText(JSON.stringify(value, null, 2) ?? String(value));
  } catch {
    return capToolText(String(value));
  }
}

/** Stream a delivery's events into throttled token progress updates. */
async function consumeProgress(
  delivery: Delivery<unknown>,
  signal: AbortSignal,
  onProgress: AgentProgressHandler
): Promise<void> {
  const partKinds = new Map<string, string>();
  const toolCalls = new Map<string, AgentToolCall>();
  let thinkingChars = 0;
  let outputChars = 0;
  let thinkingText = "";
  let outputText = "";
  let inputTokens = 0;
  let outputTokens = 0;
  let exact = false;
  let lastSent = 0;

  const emit = (force = false) => {
    const now = Date.now();
    if (!force && now - lastSent < 80) return;
    lastSent = now;
    const estimatedOutput = Math.ceil(outputChars / 4);
    onProgress({
      thinkingChars,
      outputChars,
      thinkingTokens: Math.ceil(thinkingChars / 4),
      outputTokens: exact
        ? Math.max(outputTokens, estimatedOutput)
        : estimatedOutput,
      inputTokens,
      estimated: !exact,
      thinkingText,
      outputText,
      toolCalls: Array.from(toolCalls.values(), (call) => ({ ...call })),
    });
  };

  const ensureToolCall = (
    callId: string,
    patch: Partial<Omit<AgentToolCall, "callId">> = {}
  ): AgentToolCall => {
    let call = toolCalls.get(callId);
    if (!call) {
      call = {
        callId,
        name: patch.name ?? "tool",
        status: patch.status ?? "preparing",
        inputText: patch.inputText ?? "",
      };
      toolCalls.set(callId, call);
    }
    if (patch.name) call.name = patch.name;
    if (patch.kind !== undefined) call.kind = patch.kind;
    if (patch.label !== undefined) call.label = patch.label;
    if (patch.status !== undefined) call.status = patch.status;
    if (patch.inputText !== undefined) call.inputText = patch.inputText;
    if (patch.outputText !== undefined) call.outputText = patch.outputText;
    if (patch.error !== undefined) call.error = patch.error;
    return call;
  };

  const events: AsyncIterable<SessionStreamEvent> = delivery.stream({ signal });
  for await (const event of events) {
    if (event.type === "content.delta") {
      const { partId, kind, delta } = event.data;
      if (kind) partKinds.set(partId, kind);
      const resolved = kind ?? partKinds.get(partId) ?? "text";
      if (resolved === "reasoning") {
        thinkingChars += delta.length;
        thinkingText += delta;
      } else if (resolved === "text") {
        outputChars += delta.length;
        outputText += delta;
      }
      emit();
    } else if (event.type === "call.input") {
      const { callId, name, kind, delta } = event.data;
      const existing = toolCalls.get(callId);
      ensureToolCall(callId, {
        ...(name ? { name } : {}),
        ...(kind ? { kind } : {}),
        status: existing?.status ?? "preparing",
        inputText: appendToolDelta(existing?.inputText ?? "", delta),
      });
      emit();
    } else if (event.type === "call.requested") {
      const { callId, capability, input, inputError } = event.data;
      const existing = toolCalls.get(callId);
      ensureToolCall(callId, {
        name: capability.name ?? existing?.name ?? "tool",
        kind: capability.kind,
        ...(capability.label !== undefined
          ? { label: capability.label }
          : {}),
        status:
          existing && existing.status !== "preparing"
            ? existing.status
            : "requested",
        ...(input !== undefined
          ? { inputText: formatToolValue(input) }
          : {}),
        ...(inputError ? { error: inputError.message } : {}),
      });
      emit();
    } else if (event.type === "call.started") {
      ensureToolCall(event.data.callId, { status: "running" });
      emit();
    } else if (event.type === "call.progress") {
      const { callId, output, label } = event.data;
      const existing = toolCalls.get(callId);
      ensureToolCall(callId, {
        ...(label !== undefined ? { label } : {}),
        status:
          existing && existing.status !== "preparing"
            ? existing.status
            : "running",
        outputText: formatToolValue(output),
      });
      emit();
    } else if (event.type === "call.settled") {
      const { callId, outcome, output, label, error } = event.data;
      ensureToolCall(callId, {
        ...(label !== undefined ? { label } : {}),
        status: outcome,
        ...(output !== undefined
          ? { outputText: formatToolValue(output) }
          : {}),
        ...(error ? { error: error.message } : {}),
      });
      emit(true);
    } else if (event.type === "usage.recorded") {
      inputTokens += event.data.usage.inputTokens;
      outputTokens += event.data.usage.outputTokens;
      exact = true;
      emit(true);
    }
  }

  emit(true);
}

function toRunError(error: unknown, signal: AbortSignal): AgentRunError {
  if (signal.aborted) {
    return new AgentRunError("Eve agent run was aborted.", "aborted");
  }
  const message =
    (error as Error)?.message || "Eve agent request failed.";
  return new AgentRunError(message, "failed");
}

/** Run one turn against the eve agent and return its reply text. */
async function runEveAgent(
  prompt: string,
  options: AgentRunOptions,
  mode: AgentMode
): Promise<{ text: string; model: string }> {
  // No time limit: the turn runs until it finishes or the caller aborts.
  const signal = options.signal ?? new AbortController().signal;
  const client = createClient(options, mode);

  try {
    const { session, delivery } = await client.sessions.create({
      message: prompt,
      signal,
    });
    registerActiveSession(options.projectId, session);

    const progressTask = options.onProgress
      ? consumeProgress(delivery, signal, options.onProgress).catch(
          () => undefined
        )
      : null;

    try {
      const result = await delivery.result({ signal });
      if (result.status === "failed") {
        throw new AgentRunError(
          `Eve agent failed (${result.error.code}): ${result.error.message}`,
          "failed"
        );
      }
      return {
        text: result.reply ?? "",
        model: MODEL_LABEL,
      };
    } finally {
      if (progressTask) await progressTask;
      if (signal.aborted) {
        // Give the graph-cancel endpoint a moment to SIGINT local generation
        // scripts so their job-specific cancel handlers can run before the
        // sandbox tears the process group down.
        await new Promise((resolve) => setTimeout(resolve, 1400));
        await session.cancel().catch(() => undefined);
      }
      // Retire the one-shot session; ignore cleanup failures.
      await session
        .end()
        .then((control) => control.result())
        .catch(() => undefined);
      unregisterActiveSession(options.projectId, session);
    }
  } catch (error) {
    if (error instanceof AgentRunError) throw error;
    throw toRunError(error, signal);
  }
}

export async function getAgentStatus(baseUrl?: string): Promise<AgentStatus> {
  const origin = eveOrigin(baseUrl);
  const names = ["manifest", "runtime"] as const;

  const checks = await Promise.allSettled(
    names.map(async (name) => {
      try {
        const client = new Client({ baseUrl: `${origin}/eve/${name}` });
        return await client.health();
      } catch (error) {
        throw new Error(
          (error as Error)?.message || `Health check failed for "${name}".`
        );
      }
    })
  );

  const failures = checks
    .map((check, index) =>
      check.status === "rejected"
        ? `${names[index]}: ${(check.reason as Error).message}`
        : null
    )
    .filter((item): item is string => item !== null);

  const manifestHealth = checks[0];
  const workflowId =
    manifestHealth.status === "fulfilled"
      ? manifestHealth.value.workflowId
      : undefined;

  if (failures.length > 0) {
    return {
      configured: false,
      backend: "eve",
      error: `Eve agent is not reachable (${failures.join("; ")}).`,
    };
  }

  return {
    configured: true,
    backend: "eve",
    ...(workflowId ? { workflowId } : {}),
  };
}

export async function runGraphAgent(
  input: string,
  options: AgentRunOptions = {}
): Promise<AgentRunResult> {
  const mode = options.mode ?? "assistant";

  // The manifest agent owns the syntax instructions; only the turn input
  // (source, history, request) is sent.
  const prompt =
    mode === "manifest"
      ? buildManifestInput(input, options.source, options.history)
      : mode === "node_chat" && options.nodeChatContext?.trim()
        ? [
            instructionsFor(mode),
            "",
            options.nodeChatContext.trim(),
            "",
            input,
          ].join("\n")
        : [instructionsFor(mode), "", input].join("\n");

  const { text, model } = await runEveAgent(prompt, options, mode);

  if (mode !== "manifest") return { text, model };

  const manifest = extractManifestBlock(text);
  return { text, model, ...(manifest ? { manifest } : {}) };
}
