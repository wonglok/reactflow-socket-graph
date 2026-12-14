import type { SocketDefinition, SocketValues } from "../types/graph";
import { resolveConfigTokens } from "./configResolver";

export interface NodeAgentPromptOptions {
  nodeId: string;
  label: string;
  instructions: string;
  config: Record<string, unknown>;
  inputs: SocketValues;
  outputs: SocketDefinition[];
}

function formatValue(value: unknown): string {
  if (value === undefined) return "undefined";
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function socketDescription(socket: SocketDefinition): string {
  const kind = socket.multi ? `${socket.kind}[]` : socket.kind;
  return `"${socket.id}": ${kind}`;
}

/** Build the prompt sent to the LLM for a single node execution. */
export function buildNodeAgentPrompt({
  nodeId,
  label,
  instructions,
  config,
  inputs,
  outputs,
}: NodeAgentPromptOptions): string {
  const outputLines =
    outputs.length > 0
      ? outputs.map((socket) => `- ${socketDescription(socket)}`).join("\n")
      : "- (no declared outputs)";

  return [
    "You are executing one node in a node-graph runtime.",
    `Node: ${nodeId} (${label})`,
    "",
    "Agent instructions:",
    resolveConfigTokens(
      instructions.trim() ||
        `Complete the "${label}" step using the provided inputs.`,
      config
    ),
    "",
    "Config:",
    formatValue(config),
    "",
    "Inputs:",
    formatValue(inputs),
    "",
    "In the instructions, @input.<name> refers to a value under Inputs, @config.<name> refers to a value under Config, and @output refers to the JSON object you return.",
    "",
    "Required output sockets:",
    outputLines,
    "",
    outputs.length > 0
      ? 'Reply with exactly one valid JSON object and nothing else, using exactly these keys. Do not wrap it in Markdown fences. Values must match the declared kinds; array sockets must be JSON arrays.'
      : "This node has no declared outputs. Reply with exactly {}.",
  ].join("\n");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

/** Pull the first balanced JSON object out of a possibly chatty reply. */
function extractBalancedObject(text: string): string | null {
  const start = text.indexOf("{");
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = start; index < text.length; index += 1) {
    const char = text[index];

    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }

    if (char === '"') {
      inString = true;
    } else if (char === "{") {
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      if (depth === 0) return text.slice(start, index + 1);
    }
  }

  return null;
}

function parseObjectReply(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  const candidates: string[] = [];

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) candidates.push(fenced[1].trim());
  candidates.push(trimmed);

  for (const candidate of candidates) {
    try {
      const parsed: unknown = JSON.parse(candidate);
      if (isRecord(parsed)) return parsed;
    } catch {
      // Fall through to balanced-object extraction.
    }

    const extracted = extractBalancedObject(candidate);
    if (extracted) {
      try {
        const parsed: unknown = JSON.parse(extracted);
        if (isRecord(parsed)) return parsed;
      } catch {
        // Try the next candidate.
      }
    }
  }

  return null;
}

function coerceScalar(value: unknown, socket: SocketDefinition): unknown {
  switch (socket.kind) {
    case "string":
      if (typeof value === "string") return value;
      if (typeof value === "object" && value !== null) {
        return JSON.stringify(value);
      }
      return String(value);
    case "number": {
      const number = typeof value === "number" ? value : Number(value);
      if (!Number.isFinite(number)) {
        throw new Error(
          `Output "${socket.id}" expects a number, got ${JSON.stringify(value)}`
        );
      }
      return number;
    }
    case "boolean": {
      if (typeof value === "boolean") return value;
      if (value === "true" || value === 1 || value === "1") return true;
      if (value === "false" || value === 0 || value === "0") return false;
      throw new Error(
        `Output "${socket.id}" expects a boolean, got ${JSON.stringify(value)}`
      );
    }
    default:
      return value;
  }
}

export function coerceNodeOutput(
  value: unknown,
  socket: SocketDefinition
): unknown {
  if (!socket.multi) return coerceScalar(value, socket);

  const list =
    value === undefined || value === null
      ? []
      : Array.isArray(value)
      ? value
      : [value];

  return list.map((item) => coerceScalar(item, socket));
}

/** Convert the agent's reply into the node's declared output sockets. */
export function parseNodeAgentOutput(
  text: string,
  outputs: SocketDefinition[]
): SocketValues {
  if (outputs.length === 0) return {};

  const parsed = parseObjectReply(text);

  if (!parsed) {
    const raw = text.trim();
    if (
      outputs.length === 1 &&
      (outputs[0].kind === "string" || outputs[0].kind === "any")
    ) {
      return { [outputs[0].id]: raw };
    }

    throw new Error(
      `Agent did not return a JSON object for the node outputs: ${
        raw.slice(0, 200) || "(empty reply)"
      }`
    );
  }

  const values: SocketValues = {};

  for (const socket of outputs) {
    if (!(socket.id in parsed) || parsed[socket.id] == null) {
      if (socket.multi) {
        values[socket.id] = [];
        continue;
      }
      if (socket.required === false) continue;
      throw new Error(
        `Agent reply is missing required output "${socket.id}"`
      );
    }

    values[socket.id] = coerceNodeOutput(parsed[socket.id], socket);
  }

  return values;
}
