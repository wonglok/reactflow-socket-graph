import OpenAI from "openai";
import {
  Agent,
  run,
  setDefaultOpenAIClient,
  setOpenAIAPI,
  setTracingDisabled,
} from "@openai/agents";
import { buildManifestInput, extractManifestBlock } from "./manifestEdit";

export type AgentMode = "assistant" | "manifest";

const ASSISTANT_INSTRUCTIONS = [
  "You are the assistant embedded in a node-graph editor.",
  "Nodes have typed sockets. In the editor's syntax, @input.socketId references an input socket,",
  "@output references the node's result, and @nodeId references another node.",
  "Answer concisely. When you propose graph changes, describe them using that syntax.",
].join(" ");

const MANIFEST_INSTRUCTIONS = [
  "You edit a plain-text node-graph manifest.",
  'Nodes are "### node: <id>" blocks with optional label:, slug:, config:, input:, output:, and agent: fields.',
  'Typed collection memory lives under "## collections" as "### collection: <name>" blocks with item: and an indented field schema.',
  'Typed key-value memory lives under "## key-values" as "### key-value: <name>" blocks with key: and value: types.',
  'Guardrails live under "## guardrails" as "### guardrail: <name>" blocks with label:, description:, and agent: fields.',
  'The entry node uses "slug: start" with an output socket wired to the first step;',
  'the exit node uses "slug: end" with an input socket fed by the terminal step.',
  'Edges live under "## edges" as "@source.output.<socket> -> @target.inputs.<socket>" lines;',
  'append "guardrail: <name>" to an edge to attach a checker.',
  "Preserve existing content and make the smallest change that satisfies the request.",
  "Never invent node ids or sockets the user did not ask for.",
  "Reply with the complete updated manifest inside exactly one fenced ```text code block",
  "and put no prose outside that block.",
].join("\n");

/** Default agent model, served by the local Unsloth API. */
export const DEFAULT_AGENT_MODEL = "unsloth/Qwen4-35B-A3B-MLX-4bit";

export class AgentConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AgentConfigError";
  }
}

export interface UnslothConfig {
  /** OpenAI-compatible base URL, e.g. http://localhost:8888/v1 */
  baseURL: string;
  apiKey: string;
  /** Explicit model id, or undefined to discover it from GET /models. */
  model?: string;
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

export interface AgentRunOptions {
  signal?: AbortSignal;
  mode?: AgentMode;
  /** Current manifest source, included for manifest edits. */
  source?: string;
  /** Model picked in the UI; overrides LOCAL_UNSLOTH_MODEL. */
  model?: string;
  /** Prior chat turns, oldest first. */
  history?: AgentHistoryMessage[];
}

export interface AgentStatus {
  configured: boolean;
  baseURL?: string;
  model?: string;
  /** Default model used by the in-app agents. */
  manifestModel?: string;
  defaultModel?: string;
  modelSelection?: "env" | "default";
  error?: string;
}

export interface AvailableModel {
  id: string;
  loaded: boolean;
  quant?: string;
  status?: string;
}

export interface ModelCatalog {
  defaultModel: string;
  envModel?: string;
  models: AvailableModel[];
}

/** Accept an origin (http://host:8888) or a full base URL (…/v1). */
function normalizeBaseUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new AgentConfigError(
      `LOCAL_UNSLOTH_API_URL is not a valid URL: "${raw}"`
    );
  }

  const path = url.pathname.replace(/\/+$/, "");
  if (path === "") url.pathname = "/v1";
  url.search = "";
  url.hash = "";

  return url.toString().replace(/\/+$/, "");
}

export function readUnslothConfig(): UnslothConfig {
  const rawUrl = process.env.LOCAL_UNSLOTH_API_URL?.trim();
  const apiKey = process.env.LOCAL_UNSLOTH_API_KEY?.trim();

  if (!rawUrl) {
    throw new AgentConfigError("LOCAL_UNSLOTH_API_URL is not set.");
  }
  if (!apiKey) {
    throw new AgentConfigError("LOCAL_UNSLOTH_API_KEY is not set.");
  }

  const model = process.env.LOCAL_UNSLOTH_MODEL?.trim() || undefined;
  return { baseURL: normalizeBaseUrl(rawUrl), apiKey, model };
}

export function getAgentStatus(): AgentStatus {
  try {
    const config = readUnslothConfig();
    return {
      configured: true,
      baseURL: config.baseURL,
      model: config.model ?? DEFAULT_AGENT_MODEL,
      manifestModel: config.model ?? DEFAULT_AGENT_MODEL,
      defaultModel: DEFAULT_AGENT_MODEL,
      modelSelection: config.model ? "env" : "default",
    };
  } catch (error) {
    return {
      configured: false,
      error: (error as Error).message,
    };
  }
}

interface UnslothModelEntry {
  id?: unknown;
  loaded?: unknown;
  task?: unknown;
  quant?: unknown;
  status?: { value?: unknown };
}

function isModelLoaded(entry: UnslothModelEntry | undefined): boolean {
  return (
    entry?.loaded === true ||
    entry?.status?.value === "loaded"
  );
}

function isTextModel(entry: UnslothModelEntry): boolean {
  return (
    typeof entry.id === "string" &&
    entry.id.length > 0 &&
    (entry.task === undefined || entry.task === "text-generation")
  );
}

async function listModels(
  config: UnslothConfig,
  signal?: AbortSignal
): Promise<UnslothModelEntry[]> {
  const timeout = AbortSignal.timeout(15_000);
  const response = await fetch(`${config.baseURL}/models`, {
    headers: { Authorization: `Bearer ${config.apiKey}` },
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new AgentConfigError(
      `Could not list Unsloth models (${response.status})${
        text ? `: ${text.slice(0, 300)}` : ""
      }`
    );
  }

  const payload = (await response.json()) as {
    data?: UnslothModelEntry[];
  };
  return payload.data ?? [];
}

/** Text models exposed by the local Unsloth server, loaded ones first. */
export async function getAvailableModels(): Promise<ModelCatalog> {
  const config = readUnslothConfig();
  const models = await listModels(config);

  const available: AvailableModel[] = models
    .filter(isTextModel)
    .map((entry) => ({
      id: entry.id as string,
      loaded: isModelLoaded(entry),
      ...(typeof entry.quant === "string" && entry.quant.trim()
        ? { quant: entry.quant.trim() }
        : {}),
      ...(typeof entry.status?.value === "string"
        ? { status: entry.status.value }
        : {}),
    }))
    .sort((a, b) => Number(b.loaded) - Number(a.loaded));

  return {
    defaultModel: DEFAULT_AGENT_MODEL,
    ...(config.model ? { envModel: config.model } : {}),
    models: available,
  };
}

const loadedModels = new Set<string>();
let activeLoad: { model: string; promise: Promise<void> } | null = null;

const LOAD_TIMEOUT_MS = 15 * 60_000;

async function loadModel(
  model: string,
  signal?: AbortSignal
): Promise<void> {
  const config = readUnslothConfig();
  const models = await listModels(config, signal);
  const entry = models.find((candidate) => candidate.id === model);

  if (isModelLoaded(entry)) {
    loadedModels.add(model);
    return;
  }

  const body: Record<string, unknown> = {
    model_path: model,
    use_saved_settings: true,
  };

  if (typeof entry?.quant === "string" && entry.quant.trim()) {
    body.gguf_variant = entry.quant.trim();
  }

  console.info(
    `[agent] Loading model ${model}${
      body.gguf_variant ? ` (${String(body.gguf_variant)})` : ""
    } via POST /v1/load`
  );

  const timeout = AbortSignal.timeout(LOAD_TIMEOUT_MS);
  const response = await fetch(`${config.baseURL}/load`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    let detail = text;
    try {
      const parsed = JSON.parse(text) as {
        detail?: unknown;
        error?: unknown;
      };
      const value = parsed.detail ?? parsed.error;
      if (typeof value === "string") detail = value;
      else if (value !== undefined) detail = JSON.stringify(value);
    } catch {
      // Keep the raw text.
    }
    throw new AgentConfigError(
      `Failed to load model "${model}" (${response.status}): ${
        detail.slice(0, 500) || "no details"
      }`
    );
  }

  await response.json().catch(() => undefined);

  // Some Unsloth builds return from /v1/load before the model is serving.
  // Wait until GET /v1/models reports it loaded.
  const deadline = Date.now() + LOAD_TIMEOUT_MS;
  while (true) {
    const current = await listModels(config, signal);
    const currentEntry = current.find(
      (candidate) => candidate.id === model
    );
    if (isModelLoaded(currentEntry)) {
      loadedModels.add(model);
      console.info(`[agent] Model ready: ${model}`);
      return;
    }
    if (Date.now() >= deadline) {
      throw new AgentConfigError(
        `Timed out waiting for "${model}" to finish loading`
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 1_500));
  }
}

/**
 * Ensure the selected model is resident before the Agents SDK sends a request.
 * Concurrent requests share one load.
 */
export async function ensureModelLoaded(
  model: string,
  signal?: AbortSignal
): Promise<void> {
  if (loadedModels.has(model)) return;

  if (activeLoad) {
    if (activeLoad.model === model) return activeLoad.promise;
    await activeLoad.promise.catch(() => undefined);
    if (loadedModels.has(model)) return;
  }

  const promise = loadModel(model, signal);
  activeLoad = { model, promise };

  try {
    await promise;
  } finally {
    if (activeLoad?.promise === promise) activeLoad = null;
  }
}

const cachedAgents = new Map<
  AgentMode,
  { agent: Agent; model: string; fingerprint: string }
>();

async function getAgent(
  mode: AgentMode,
  requestedModel?: string
): Promise<{ agent: Agent; model: string }> {
  const config = readUnslothConfig();
  const model = requestedModel ?? config.model ?? DEFAULT_AGENT_MODEL;
  const fingerprint = `${mode}|${config.baseURL}|${config.apiKey}|${model}`;
  const cached = cachedAgents.get(mode);

  if (cached && cached.fingerprint === fingerprint) {
    return { agent: cached.agent, model: cached.model };
  }

  const client = new OpenAI({
    apiKey: config.apiKey,
    baseURL: config.baseURL,
  });

  // Point the global Agents SDK provider at the local Unsloth server.
  // Local servers implement Chat Completions, not the Responses API.
  setDefaultOpenAIClient(client);
  setOpenAIAPI("chat_completions");
  setTracingDisabled(true);

  const agent = new Agent({
    name: mode === "manifest" ? "Manifest Editor" : "Graph Assistant",
    instructions:
      mode === "manifest" ? MANIFEST_INSTRUCTIONS : ASSISTANT_INSTRUCTIONS,
    model,
  });

  cachedAgents.set(mode, { agent, model, fingerprint });
  return { agent, model };
}

export async function runGraphAgent(
  input: string,
  options: AgentRunOptions = {}
): Promise<AgentRunResult> {
  const mode = options.mode ?? "assistant";
  const requestedModel = options.model?.trim() || undefined;
  const { agent, model } = await getAgent(mode, requestedModel);
  await ensureModelLoaded(model, options.signal);
  const agentInput =
    mode === "manifest"
      ? buildManifestInput(input, options.source, options.history)
      : input;

  const result = await run(
    agent,
    agentInput,
    options.signal ? { signal: options.signal } : {}
  );

  const finalOutput = result.finalOutput;
  const text =
    typeof finalOutput === "string"
      ? finalOutput
      : finalOutput == null
      ? ""
      : JSON.stringify(finalOutput);

  const manifest =
    mode === "manifest" ? extractManifestBlock(text) : null;

  return {
    text,
    model,
    ...(manifest ? { manifest } : {}),
  };
}
