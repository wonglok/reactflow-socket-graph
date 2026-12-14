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

export type AgentMode = "assistant" | "manifest" | "node";

const ASSISTANT_INSTRUCTIONS = [
  "You are the assistant embedded in a node-graph editor.",
  "Nodes have typed sockets. In the editor's syntax, @input.socketId references an input socket,",
  "@output references the node's result, and @nodeId references another node.",
  "Answer concisely. When you propose graph changes, describe them using that syntax.",
].join(" ");

const MANIFEST_INSTRUCTIONS = `You edit a plain-text node-graph manifest for a socket-typed node graph.
Respond with the complete updated manifest only.

OUTPUT FORMAT
- Return exactly one fenced code block tagged "text" and put no prose before or after it.
- The block must contain the entire manifest, never a diff, patch, or fragment.

DOCUMENT ANATOMY
1. Optional title: "# <Graph Title>"
2. One or more node blocks.
3. Optional top-level sections, in this order: "## collections", "## key-values", "## guardrails", "## edges".
- Separate blocks and sections with blank lines.
- "//" starts a line comment. Lines beginning with "#", "##", or "###" are headings, not comments.

NODE BLOCK
### node: <node_id>
label: <Human Label>
slug: <handler-slug>
config:
  key: <JSON value>
input:
  <socketName>: <kind>
output:
  <socketName>: <kind>
agent:
  <freeform prompt>

- node_id uses letters, digits, "_" and "-", and starts with a letter or "_".
- Recommended field order: label, slug, config, input, output, agent. Omit fields that are not needed.
- label is optional and defaults to the humanized id.
- slug is optional lowercase kebab-case metadata. Every node runs its agent text at runtime; only the reserved slugs start, end, and harness have special behavior.
- config is optional flat key/value data made available to the node's agent. Use JSON values when valid: "usr_42", 0.6, 30, true, ["a", "b"], {"retries": 2}.
- agent contains the instructions executed at runtime for this node. It receives the resolved inputs and must produce the declared outputs. It does not create topology.

SOCKETS — KEY-VALUE FORMAT (REQUIRED)
input:
  userId: string
  style?: string = "pop"
  windowDays: number = 30
  values: number[]
output:
  points: number

- Use exactly one "socketName: kind" declaration per line, indented two spaces.
- Never write sockets as arrays, bullet lists, positional arguments, type-first syntax, or prose.
- "socketName?: kind" marks the socket optional. "kind[]" marks a multi-wire input.
- "= value" sets a JSON default and implies the socket is optional.
- A quoted label may follow the kind: name: string "Display label".
- Built-in kinds: string, number, boolean, json, record, any. Custom kinds are allowed.
- Wires attach only to input sockets.

START AND END
### node: start
label: Start
slug: start
output:
  trigger: boolean
agent:
  Kick off the run -> @output.

### node: end
label: End
slug: end
input:
  result: string
agent:
  Finish the run -> @output.

- "slug: start" is the entry node. Give it an output socket and wire it to the first real node(s).
- "slug: end" is the exit node. Wire the terminal node(s) into its input.
- Keep both nodes present unless the user explicitly asks to remove them.

EDGES
## edges
@start.output.trigger -> @user_source.inputs.trigger
@user_source.output.userId -> @profile_score.inputs.userId
@sum_scores.output.total -> @format_badge.inputs.score guardrail: score-in-range

- One edge per line, in the form "@source.output.<socket> -> @target.inputs.<socket>".
- Append "guardrail: <name>" to an edge to attach a checker.
- Topology must come from ## edges. Tokens such as @input.userId, @output, and @node_id inside agent prose are prompt references, not wiring.
- Never wire unknown nodes or sockets, never self-wire, and never duplicate an edge.

GUARDRAILS
## guardrails

### guardrail: score-in-range
label: Score In Range
description: A computed score must be plausible before it is shown to users.
agent:
  Allow values from 0 through 100 inclusive.
  Block negative values, values above 100, non-numbers, or fabricated scores.

- Guardrail names normalize to lowercase kebab-case.
- Attach a guardrail with "guardrail: <name>" on the edge it checks.
- At runtime the guardrail receives the value between source and target and answers ALLOW or BLOCK: <reason>. Write criteria, not code.

COLLECTIONS
## collections

### collection: score_history
label: Score History
description: Every score computed during the current run.
item:
  userId: string
  score: number
  at: string

KEY-VALUES
## key-values

### key-value: run-settings
label: Run Settings
description: Mutable settings shared by nodes in this run.
key: string
value:
  enabled: boolean
  threshold: number

- "item:", "key:", and "value:" use the same "name: kind" schema format, either one kind or an indented schema.
- Collection and key-value names normalize to lowercase kebab-case.

REFERENCE MANIFEST (follow this style)
# Lead Scoring Flow

### node: start
label: Start
slug: start
output:
  trigger: boolean
agent:
  Kick off the run -> @output.

### node: user_source
label: User Context
slug: input-user
config:
  userId: "usr_42"
input:
  trigger: boolean
output:
  userId: string
agent:
  Load the current user -> @output.

### node: profile_score
label: Profile Score
slug: score-profile
config:
  weight: 0.6
input:
  userId: string
output:
  points: number
agent:
  Read @user_source and score @input.userId -> @output.

### node: activity_score
label: Activity Score
slug: score-activity
config:
  windowDays: 30
input:
  userId: string
output:
  points: number
agent:
  Read @user_source and score recent activity -> @output.

### node: sum_scores
label: Aggregate Score
slug: math-sum
input:
  values: number[]
output:
  total: number
agent:
  Sum @input.values -> @output.

### node: format_badge
label: Format Badge
slug: text-template
config:
  template: "Lead Score: {{score}} pts"
input:
  score: string
output:
  label: string
agent:
  Format @input.score with @sum_scores -> @output.

### node: end
label: End
slug: end
input:
  result: string
agent:
  Finish the run -> @output.

## collections

### collection: score_history
label: Score History
description: Every score computed during the current run.
item:
  userId: string
  score: number
  at: string

## key-values

### key-value: run-settings
label: Run Settings
description: Mutable settings shared by nodes in this run.
key: string
value:
  enabled: boolean
  threshold: number

## guardrails

### guardrail: score-in-range
label: Score In Range
description: A computed score must be plausible before it is shown to users.
agent:
  You check a computed lead score.
  Allow values from 0 through 100 inclusive.
  Block negative values, values above 100, non-numbers, or fabricated scores.

## edges
@start.output.trigger -> @user_source.inputs.trigger
@user_source.output.userId -> @profile_score.inputs.userId
@user_source.output.userId -> @activity_score.inputs.userId
@profile_score.output.points -> @sum_scores.inputs.values
@activity_score.output.points -> @sum_scores.inputs.values
@sum_scores.output.total -> @format_badge.inputs.score guardrail: score-in-range
@format_badge.output.label -> @end.inputs.result

EDITING RULES
- Preserve existing ids, labels, sockets, config, memory, guardrails, and edges unless the request requires changing them.
- Make the smallest coherent change that satisfies the request.
- When adding a node, also add the edges that connect it into the flow.
- Reuse existing nodes and sockets instead of inventing duplicates.
- Keep the manifest valid: every edge must refer to a declared node and socket.
- If the request is ambiguous, make the minimal reasonable choice and keep the manifest valid.
- Do not add collections, key-values, guardrails, or harness nodes unless the request needs them.
- Never invent node ids or sockets the user did not ask for.`;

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
