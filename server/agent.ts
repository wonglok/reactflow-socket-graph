import OpenAI from "openai";
import {
  Agent,
  run,
  setDefaultOpenAIClient,
  setOpenAIAPI,
  setTracingDisabled,
} from "@openai/agents";
import { runClaudeCli } from "./claudeCli";
import { buildManifestInput, extractManifestBlock } from "./manifestEdit";
import manifestSystemPrompt from "./syntx-system-prompt.md?raw";

export type AgentMode = "assistant" | "manifest" | "node";

const ASSISTANT_INSTRUCTIONS = [
  "You are the assistant embedded in a node-graph editor.",
  "Nodes have typed sockets. In the editor's syntax, @input.socketId references an input socket,",
  "@output references the node's result, and @nodeId references another node.",
  "Answer concisely. When you propose graph changes, describe them using that syntax.",
].join(" ");

const MANIFEST_INSTRUCTIONS = manifestSystemPrompt.trim();

const NODE_INSTRUCTIONS = [
  "You execute exactly one node in a node-graph runtime.",
  "Follow the node's agent instructions using the provided config and inputs.",
  "Return only a single valid JSON object with exactly the declared output keys.",
  "Do not use Markdown fences, prose, explanations, or extra keys.",
  "Match each value to the declared kind: string, number, boolean, json, record, any, or an array when the socket is marked [].",
  "If the node has no declared outputs, return {}.",
].join("\n");

/** Default agent model, served by OpenRouter. */
export const DEFAULT_AGENT_MODEL = "deepseek/deepseek-v4.1-flash";

const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";
const MANIFEST_CLI_TIMEOUT_MS = 10 * 60_000;

export class AgentConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AgentConfigError";
  }
}

export interface OpenRouterConfig {
  /** OpenAI-compatible base URL. */
  baseURL: string;
  apiKey: string;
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
  /** Model picked in the UI; overrides DEFAULT_AGENT_MODEL. */
  model?: string;
  /** Prior chat turns, oldest first. */
  history?: AgentHistoryMessage[];
}

export interface AgentStatus {
  configured: boolean;
  provider?: "openrouter";
  baseURL?: string;
  model?: string;
  /** Backend used by the Manifest Agent chat. */
  manifestBackend?: "claude-cli";
  /** Default model used by the in-app agents. */
  manifestModel?: string;
  defaultModel?: string;
  modelSelection?: "env" | "default";
  error?: string;
}

export interface AvailableModel {
  id: string;
  name?: string;
  contextLength?: number;
}

export interface ModelCatalog {
  defaultModel: string;
  models: AvailableModel[];
}

export function readOpenRouterConfig(): OpenRouterConfig {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();

  if (!apiKey) {
    throw new AgentConfigError(
      "OPENROUTER_API_KEY is not set. Add it to the server environment (see .env.example)."
    );
  }

  return { baseURL: OPENROUTER_BASE_URL, apiKey };
}

export function getAgentStatus(): AgentStatus {
  try {
    const config = readOpenRouterConfig();
    return {
      configured: true,
      provider: "openrouter",
      baseURL: config.baseURL,
      model: DEFAULT_AGENT_MODEL,
      manifestBackend: "claude-cli",
      manifestModel: "claude-cli",
      defaultModel: DEFAULT_AGENT_MODEL,
      modelSelection: "default",
    };
  } catch (error) {
    return {
      configured: false,
      manifestBackend: "claude-cli",
      manifestModel: "claude-cli",
      error: (error as Error).message,
    };
  }
}

interface OpenRouterModelEntry {
  id?: unknown;
  name?: unknown;
  context_length?: unknown;
  architecture?: {
    input_modalities?: unknown;
    output_modalities?: unknown;
  };
}

function supportsText(entry: OpenRouterModelEntry): boolean {
  const inputs = entry.architecture?.input_modalities;
  const outputs = entry.architecture?.output_modalities;
  const textIn = !Array.isArray(inputs) || inputs.includes("text");
  const textOut = !Array.isArray(outputs) || outputs.includes("text");
  return textIn && textOut;
}

function toAvailableModel(entry: OpenRouterModelEntry): AvailableModel | null {
  if (typeof entry.id !== "string" || entry.id.length === 0) return null;
  if (!supportsText(entry)) return null;

  return {
    id: entry.id,
    ...(typeof entry.name === "string" && entry.name.trim()
      ? { name: entry.name.trim() }
      : {}),
    ...(typeof entry.context_length === "number"
      ? { contextLength: entry.context_length }
      : {}),
  };
}

async function listModels(
  config: OpenRouterConfig,
  signal?: AbortSignal
): Promise<OpenRouterModelEntry[]> {
  const timeout = AbortSignal.timeout(15_000);
  const response = await fetch(`${config.baseURL}/models`, {
    headers: { Authorization: `Bearer ${config.apiKey}` },
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new AgentConfigError(
      `Could not list OpenRouter models (${response.status})${
        text ? `: ${text.slice(0, 300)}` : ""
      }`
    );
  }

  const payload = (await response.json()) as {
    data?: OpenRouterModelEntry[];
  };
  return payload.data ?? [];
}

/** Text models exposed by OpenRouter, default model first. */
export async function getAvailableModels(): Promise<ModelCatalog> {
  const config = readOpenRouterConfig();
  const models = await listModels(config);

  const available: AvailableModel[] = models
    .map(toAvailableModel)
    .filter((model): model is AvailableModel => model !== null)
    .sort((a, b) => {
      if (a.id === DEFAULT_AGENT_MODEL) return -1;
      if (b.id === DEFAULT_AGENT_MODEL) return 1;
      return a.id.localeCompare(b.id);
    });

  return {
    defaultModel: DEFAULT_AGENT_MODEL,
    models: available,
  };
}

const cachedAgents = new Map<
  AgentMode,
  { agent: Agent; model: string; fingerprint: string }
>();

async function getAgent(
  mode: AgentMode,
  requestedModel?: string
): Promise<{ agent: Agent; model: string }> {
  const config = readOpenRouterConfig();
  const model = requestedModel ?? DEFAULT_AGENT_MODEL;
  const fingerprint = `${mode}|${config.baseURL}|${config.apiKey}|${model}`;
  const cached = cachedAgents.get(mode);

  if (cached && cached.fingerprint === fingerprint) {
    return { agent: cached.agent, model: cached.model };
  }

  const client = new OpenAI({
    apiKey: config.apiKey,
    baseURL: config.baseURL,
    defaultHeaders: {
      "HTTP-Referer": "https://graph-idea.app",
      "X-Title": "Graph Idea",
    },
  });

  // Point the global Agents SDK provider at OpenRouter.
  // OpenRouter implements Chat Completions, not the Responses API.
  setDefaultOpenAIClient(client);
  setOpenAIAPI("chat_completions");
  setTracingDisabled(true);

  const agent = new Agent({
    name:
      mode === "manifest"
        ? "Manifest Editor"
        : mode === "node"
        ? "Graph Node"
        : "Graph Assistant",
    instructions:
      mode === "manifest"
        ? MANIFEST_INSTRUCTIONS
        : mode === "node"
        ? NODE_INSTRUCTIONS
        : ASSISTANT_INSTRUCTIONS,
    model,
  });

  cachedAgents.set(mode, { agent, model, fingerprint });
  return { agent, model };
}

/**
 * Manifest edits run through a spawned Claude Code CLI process. The toolbar
 * model selection only applies to OpenRouter node/guardrail agents.
 */
async function runManifestAgent(
  input: string,
  options: AgentRunOptions
): Promise<AgentRunResult> {
  const prompt = [
    MANIFEST_INSTRUCTIONS,
    "",
    "---",
    "",
    buildManifestInput(input, options.source, options.history),
  ].join("\n");

  const result = await runClaudeCli({
    prompt,
    tools: "none",
    timeoutMs: MANIFEST_CLI_TIMEOUT_MS,
    signal: options.signal,
  });

  const text = result.text;
  const manifest = extractManifestBlock(text);

  return {
    text,
    model: result.model ?? "claude-cli",
    ...(manifest ? { manifest } : {}),
  };
}

export async function runGraphAgent(
  input: string,
  options: AgentRunOptions = {}
): Promise<AgentRunResult> {
  const mode = options.mode ?? "assistant";

  if (mode === "manifest") {
    return runManifestAgent(input, options);
  }

  const requestedModel = options.model?.trim() || undefined;
  const { agent, model } = await getAgent(mode, requestedModel);
  const agentInput = input;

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

  return { text, model };
}
