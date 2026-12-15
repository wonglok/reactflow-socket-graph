import type {
  CollectionMemoryDefinition,
  GraphEdge,
  GraphNode,
  GuardrailDefinition,
  KeyValueMemoryDefinition,
  MemoryFieldDefinition,
  MemoryTypeDefinition,
  ReactFlowGraphManifest,
  SocketDefinition,
  SocketNodeData,
} from "../types/graph";
import { SocketTypeSystem } from "../engine/SocketTypeSystem";

export type DiagnosticSeverity = "error" | "warning" | "info";

export interface Diagnostic {
  severity: DiagnosticSeverity;
  message: string;
  /** 1-based line number in the source text. */
  line: number;
  nodeId?: string;
}

/** Where an input socket line lives, so canvas edits can patch the text. */
export interface SocketSourceSpan {
  /** 0-based line index. */
  line: number;
  indent: number;
  /** Raw text after "<-", or null when the socket has no wire clause. */
  wireText: string | null;
}

export interface NodeSourceBlock {
  id: string;
  /** 0-based line index of the "### node:" header. */
  headerLine: number;
  /** 0-based, exclusive end of the node block. */
  endLine: number;
  /** 0-based line index of the "agent:" key, when present. */
  logicKeyLine?: number;
  /** 0-based, exclusive end of the logic payload. */
  logicEndLine?: number;
  inputSockets: Map<string, SocketSourceSpan>;
}

export interface ParsedGraph {
  manifest: ReactFlowGraphManifest;
  diagnostics: Diagnostic[];
  blocks: Map<string, NodeSourceBlock>;
}

export interface WireConnection {
  source: string;
  sourceHandle: string;
  target: string;
  targetHandle: string;
}

const NODE_HEADER = /^#{2,3}\s*node\s*:?\s*([A-Za-z_][A-Za-z0-9_-]*)\s*$/i;
const H1_HEADER = /^#\s+(.+?)\s*$/;
const META_LINE = /^([A-Za-z_][A-Za-z0-9_.-]*)\s*:\s*(.*)$/;
const SOCKET_LINE =
  /^([A-Za-z_][A-Za-z0-9_-]*)(\?)?\s*:\s*([^\s[\]]+)(\[\])?\s*(?:"((?:[^"\\]|\\.)*)")?$/;
const WIRE_REF = /^@([A-Za-z_][A-Za-z0-9_-]*)(?:\.([A-Za-z_][A-Za-z0-9_-]*))?$/;

const typeSystem = new SocketTypeSystem();

interface RawLine {
  raw: string;
  indent: number;
  /** 0-based line index. */
  index: number;
}

interface WireRef {
  sourceId: string;
  sourceHandle?: string;
  raw: string;
}

interface ParsedSocketLine {
  socket: SocketDefinition;
  refs: WireRef[];
  invalidRefs: string[];
  wireText: string | null;
}

interface InputRefGroup {
  socketId: string;
  line: number;
  refs: WireRef[];
}

interface NodeAccumulator {
  id: string;
  headerLine: number;
  duplicate: boolean;
  label?: string;
  handler?: string;
  inputs: SocketDefinition[];
  outputs: SocketDefinition[];
  inputSpans: Map<string, SocketSourceSpan>;
  inputRefs: InputRefGroup[];
  logic?: string;
  logicKeyLine?: number;
  logicEndLine?: number;
}

function indentOf(raw: string): number {
  return (raw.match(/^[ \t]*/)?.[0] ?? "").length;
}

function humanize(id: string): string {
  return id
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function normalizeSlug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function parseValue(raw: string): unknown {
  const text = raw.trim();
  if (text === "") return "";
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseText(raw: string): string {
  const text = raw.trim();
  if (text.startsWith('"') && text.endsWith('"')) {
    try {
      return String(JSON.parse(text));
    } catch {
      return text.slice(1, -1);
    }
  }
  return text;
}

function trimBlankLines(value: string): string {
  const lines = value.split("\n");
  while (lines.length && lines[0].trim() === "") lines.shift();
  while (lines.length && lines[lines.length - 1].trim() === "") lines.pop();
  return lines.join("\n");
}

function readIndentedLines(
  lines: string[],
  keyIndex: number,
  keyIndent: number
): { lines: RawLine[]; nextIndex: number } {
  const collected: RawLine[] = [];
  let index = keyIndex + 1;

  while (index < lines.length) {
    const raw = lines[index];
    const trimmed = raw.trim();
    if (trimmed === "") {
      collected.push({ raw, indent: Number.POSITIVE_INFINITY, index });
      index++;
      continue;
    }
    const indent = indentOf(raw);
    if (indent <= keyIndent) break;
    collected.push({ raw, indent, index });
    index++;
  }

  return { lines: collected, nextIndex: index };
}

function readBracedLines(
  lines: string[],
  keyIndex: number
): { lines: RawLine[]; nextIndex: number; error?: string } {
  const keyLine = lines[keyIndex];
  const open = keyLine.indexOf("{");
  if (open === -1) return { lines: [], nextIndex: keyIndex + 1 };

  const afterOpen = keyLine.slice(open + 1);
  const closeInLine = afterOpen.indexOf("}");
  const collected: RawLine[] = [];

  if (closeInLine !== -1) {
    const inner = afterOpen.slice(0, closeInLine);
    if (inner.trim()) {
      collected.push({ raw: inner, indent: 0, index: keyIndex });
    }
    return { lines: collected, nextIndex: keyIndex + 1 };
  }

  if (afterOpen.trim()) {
    collected.push({ raw: afterOpen, indent: 0, index: keyIndex });
  }

  let index = keyIndex + 1;
  while (index < lines.length) {
    const raw = lines[index];
    if (raw.trim().startsWith("}")) {
      return { lines: collected, nextIndex: index + 1 };
    }
    collected.push({ raw, indent: indentOf(raw), index });
    index++;
  }

  return {
    lines: collected,
    nextIndex: index,
    error: "Missing closing '}' for block",
  };
}

function parseSocketLine(raw: string): ParsedSocketLine | { error: string } {
  const line = raw.trim();
  if (!line) return { error: "Empty socket definition" };

  const arrowIndex = line.indexOf("<-");
  let left = arrowIndex === -1 ? line : line.slice(0, arrowIndex).trim();
  const wireText =
    arrowIndex === -1 ? null : line.slice(arrowIndex + 2).trim();

  let defaultText: string | null = null;
  const equalsIndex = left.indexOf("=");
  if (equalsIndex !== -1) {
    defaultText = left.slice(equalsIndex + 1).trim();
    left = left.slice(0, equalsIndex).trim();
  }

  const match = left.match(SOCKET_LINE);
  if (!match) return { error: `Cannot parse socket "${line}"` };

  const [, id, optional, kind, multi, label] = match;
  const socket: SocketDefinition = { id, kind };

  if (optional) socket.required = false;
  if (multi) socket.multi = true;
  if (label !== undefined) {
    try {
      socket.label = JSON.parse(`"${label}"`);
    } catch {
      socket.label = label;
    }
  }
  if (defaultText !== null) {
    socket.defaultValue = parseValue(defaultText);
    socket.required = false;
  }

  const refs: WireRef[] = [];
  const invalidRefs: string[] = [];

  if (wireText) {
    for (const part of wireText.split(",")) {
      const token = part.trim();
      if (!token) continue;
      const ref = token.match(WIRE_REF);
      if (!ref) {
        invalidRefs.push(token);
        continue;
      }
      refs.push({ sourceId: ref[1], sourceHandle: ref[2], raw: token });
    }
  }

  return { socket, refs, invalidRefs, wireText };
}

interface ExplicitEdge {
  sourceId: string;
  sourceHandle?: string;
  targetId: string;
  targetHandle?: string;
  guardrail?: string;
  line: number;
  raw: string;
}

interface GuardrailAccumulator {
  name: string;
  line: number;
  label?: string;
  description?: string;
  agent?: string;
  duplicate: boolean;
}

interface CollectionAccumulator {
  name: string;
  line: number;
  label?: string;
  description?: string;
  item?: MemoryTypeDefinition;
  duplicate: boolean;
}

interface KeyValueAccumulator {
  name: string;
  line: number;
  label?: string;
  description?: string;
  keyType?: MemoryTypeDefinition;
  valueType?: MemoryTypeDefinition;
  duplicate: boolean;
}

const CONFIG_SECTION = /^#{1,3}\s*config\s*:?\s*$/i;
const GUARDRAIL_SECTION = /^#{1,3}\s*guard[ -]?rails?\s*:?\s*$/i;
const GUARDRAIL_SECTION_LINE = /^guard[ -]?rails?\s*:\s*$/i;
const GUARDRAIL_HEADER =
  /^#{2,4}\s*guard[ -]?rails?\s*:?\s*([A-Za-z_][A-Za-z0-9_-]*)\s*$/i;
const EDGE_GUARDRAIL_ATTR =
  /\s+guard[ -]?rails?\s*:\s*([A-Za-z0-9_.-]+)\s*$/i;

const COLLECTION_SECTION = /^#{1,3}\s*collections?\s*:?\s*$/i;
const COLLECTION_SECTION_LINE = /^collections?\s*:\s*$/i;
const COLLECTION_HEADER =
  /^#{2,4}\s*collection\s*:?\s*([A-Za-z_][A-Za-z0-9_-]*)\s*$/i;

const KEY_VALUE_SECTION = /^#{1,3}\s*(?:key[ -]?values?|kv)\s*:?\s*$/i;
const KEY_VALUE_SECTION_LINE = /^(?:key[ -]?values?|kv)\s*:\s*$/i;
const KEY_VALUE_HEADER =
  /^#{2,4}\s*(?:key[ -]?values?|kv)\s*:?\s*([A-Za-z_][A-Za-z0-9_-]*)\s*$/i;

const MEMORY_FIELD =
  /^([A-Za-z_][A-Za-z0-9_-]*)(\?)?\s*:\s*([^\s]+)\s*$/;

function isEdgeHeading(trimmed: string): boolean {
  return (
    /^#{1,3}\s*edges?\s*:?\s*$/i.test(trimmed) ||
    /^edges\s*:\s*$/i.test(trimmed)
  );
}

function isConfigHeading(trimmed: string): boolean {
  return CONFIG_SECTION.test(trimmed);
}

function isGuardrailHeading(trimmed: string): boolean {
  return (
    GUARDRAIL_SECTION.test(trimmed) || GUARDRAIL_SECTION_LINE.test(trimmed)
  );
}

function isCollectionHeading(trimmed: string): boolean {
  return (
    COLLECTION_SECTION.test(trimmed) || COLLECTION_SECTION_LINE.test(trimmed)
  );
}

function isKeyValueHeading(trimmed: string): boolean {
  return (
    KEY_VALUE_SECTION.test(trimmed) || KEY_VALUE_SECTION_LINE.test(trimmed)
  );
}

function parseEdgeSide(
  side: string,
  role: "source" | "target"
): { nodeId: string; handle?: string } | { error: string } {
  const match = side.match(
    /^@([A-Za-z_][A-Za-z0-9_-]*)(?:\.([A-Za-z_][A-Za-z0-9_.-]*))?$/
  );
  if (!match) {
    return {
      error: `Cannot parse ${role} "${side}" (use @node.${role === "source" ? "output" : "inputs"}.socket)`,
    };
  }

  const nodeId = match[1];
  const tail = match[2];
  if (!tail) return { nodeId };

  const marker = tail.match(
    /^(inputs?|outputs?)\.([A-Za-z_][A-Za-z0-9_-]*)$/i
  );
  if (marker) {
    const direction = marker[1].toLowerCase();
    if (role === "source" && direction.startsWith("input")) {
      return {
        error: `Edge source "@${nodeId}" must use ".output.socket", not ".${marker[1]}"`,
      };
    }
    if (role === "target" && direction.startsWith("output")) {
      return {
        error: `Edge target "@${nodeId}" must use ".inputs.socket", not ".${marker[1]}"`,
      };
    }
    return { nodeId, handle: marker[2] };
  }

  if (tail.includes(".")) {
    return { error: `Cannot parse ${role} "${side}"` };
  }

  return { nodeId, handle: tail };
}

function parseEdgeLineText(
  rawLine: string,
  line: number
): ExplicitEdge | { error: string } {
  let text = rawLine.trim();
  if (!text || text.startsWith("//")) return { error: "Not an edge" };

  text = text.replace(/^[-*]\s+/, "");
  const commentIndex = text.indexOf("//");
  if (commentIndex !== -1) text = text.slice(0, commentIndex).trim();

  const parts = text.split("->");
  if (parts.length !== 2) {
    return {
      error: `Cannot parse edge "${rawLine.trim()}" (use @source.output.socket -> @target.inputs.socket)`,
    };
  }

  const source = parseEdgeSide(parts[0].trim(), "source");
  if ("error" in source) return source;

  // Optional trailing attribute: guardrail: <name>
  let targetText = parts[1].trim();
  let guardrail: string | undefined;
  const guardrailAttr = targetText.match(EDGE_GUARDRAIL_ATTR);
  if (guardrailAttr) {
    guardrail = normalizeSlug(guardrailAttr[1]);
    targetText = targetText.slice(0, guardrailAttr.index).trim();
    if (!guardrail) {
      return {
        error: `Invalid guardrail name "${guardrailAttr[1]}"`,
      };
    }
  }

  const target = parseEdgeSide(targetText, "target");
  if ("error" in target) return target;

  if (!target.handle) {
    return {
      error: `Edge target "@${target.nodeId}" must name an input socket`,
    };
  }

  return {
    sourceId: source.nodeId,
    sourceHandle: source.handle,
    targetId: target.nodeId,
    targetHandle: target.handle,
    ...(guardrail ? { guardrail } : {}),
    line,
    raw: text,
  };
}

export interface GraphLayoutSize {
  width?: number;
  height?: number;
}

export type GraphLayoutSizes = Record<string, GraphLayoutSize>;

export function parseGraphSource(
  source: string,
  layoutSizes?: GraphLayoutSizes
): ParsedGraph {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const diagnostics: Diagnostic[] = [];
  const nodes: GraphNode[] = [];
  const blocks = new Map<string, NodeSourceBlock>();
  const inputRefsByNode = new Map<string, InputRefGroup[]>();
  const explicitEdges: ExplicitEdge[] = [];
  const globalConfig: Record<string, unknown> = {};
  const configStack: Array<{
    indent: number;
    container: Record<string, unknown>;
  }> = [];
  const guardrails: GuardrailDefinition[] = [];
  const guardrailNames = new Set<string>();
  const collections: CollectionMemoryDefinition[] = [];
  const keyValues: KeyValueMemoryDefinition[] = [];
  const collectionNames = new Set<string>();
  const keyValueNames = new Set<string>();
  const seenIds = new Set<string>();
  let title: string | undefined;
  let acc: NodeAccumulator | null = null;
  let gacc: GuardrailAccumulator | null = null;
  let cacc: CollectionAccumulator | null = null;
  let kvacc: KeyValueAccumulator | null = null;
  let section:
    | "none"
    | "config"
    | "edges"
    | "guardrails"
    | "collections"
    | "keyValues" = "none";
  let index = 0;

  const warn = (message: string, line: number, nodeId?: string) =>
    diagnostics.push({ severity: "warning", message, line: line + 1, nodeId });
  const error = (message: string, line: number, nodeId?: string) =>
    diagnostics.push({ severity: "error", message, line: line + 1, nodeId });

  const finalize = () => {
    if (!acc) return;
    const current = acc;
    acc = null;
    if (current.duplicate) return;

    const data: SocketNodeData = {
      handlerType: current.handler ?? "manual-node",
      label: current.label ?? humanize(current.id),
      inputs: current.inputs,
      outputs: current.outputs,
    };
    if (current.logic?.trim()) data.text = current.logic;

    nodes.push({
      id: current.id,
      type: "socketNode",
      position: { x: 0, y: 0 },
      data,
    });

    blocks.set(current.id, {
      id: current.id,
      headerLine: current.headerLine,
      endLine: index,
      logicKeyLine: current.logicKeyLine,
      logicEndLine: current.logicEndLine,
      inputSockets: current.inputSpans,
    });
    inputRefsByNode.set(current.id, current.inputRefs);
  };

  const startGuardrail = (rawName: string, line: number) => {
    const name = normalizeSlug(rawName);
    const duplicate = !name || guardrailNames.has(name);
    if (!name) {
      error(`Invalid guardrail name "${rawName}"`, line);
    } else if (duplicate) {
      error(`Duplicate guardrail "${name}" ignored`, line);
    } else {
      guardrailNames.add(name);
    }
    gacc = {
      name,
      line,
      duplicate: duplicate || !name,
    };
  };

  const finalizeGuardrail = () => {
    if (!gacc) return;
    const current = gacc;
    gacc = null;
    if (current.duplicate) return;

    if (!current.agent?.trim()) {
      warn(`Guardrail "${current.name}" has no "agent:" instructions`, current.line);
    }

    guardrails.push({
      name: current.name,
      ...(current.label ? { label: current.label } : {}),
      ...(current.description ? { description: current.description } : {}),
      agent: current.agent?.trim() ?? "",
    });
  };

  const parseMemoryType = (
    rest: string,
    keyIndex: number,
    keyIndent: number
  ): { type: MemoryTypeDefinition; nextIndex: number } => {
    const trimmed = rest.trim();

    if (trimmed && trimmed !== "|") {
      if (/\s/.test(trimmed)) {
        warn(
          `Cannot parse memory type "${trimmed}" (use a kind or an indented field block)`,
          keyIndex
        );
        return { type: { kind: "any" }, nextIndex: keyIndex + 1 };
      }
      return { type: { kind: trimmed }, nextIndex: keyIndex + 1 };
    }

    const read = readIndentedLines(lines, keyIndex, keyIndent);
    const fields: MemoryFieldDefinition[] = [];

    for (const line of read.lines) {
      const text = line.raw.trim();
      if (!text || text.startsWith("//")) continue;

      const match = text.match(MEMORY_FIELD);
      if (!match) {
        warn(
          `Cannot parse memory field "${text}" (use name: kind or name?: kind)`,
          line.index
        );
        continue;
      }

      if (fields.some((field) => field.id === match[1])) {
        warn(`Duplicate memory field "${match[1]}" ignored`, line.index);
        continue;
      }

      fields.push({
        id: match[1],
        kind: match[3],
        ...(match[2] ? { required: false } : {}),
      });
    }

    if (fields.length === 0) {
      warn('Empty memory type block; using "any"', keyIndex);
      return { type: { kind: "any" }, nextIndex: read.nextIndex };
    }

    return { type: { fields }, nextIndex: read.nextIndex };
  };

  const startCollection = (rawName: string, line: number) => {
    const name = normalizeSlug(rawName);
    const duplicate = !name || collectionNames.has(name);
    if (!name) {
      error(`Invalid collection name "${rawName}"`, line);
    } else if (duplicate) {
      error(`Duplicate collection "${name}" ignored`, line);
    } else {
      collectionNames.add(name);
    }
    cacc = { name, line, duplicate: duplicate || !name };
  };

  const finalizeCollection = () => {
    if (!cacc) return;
    const current = cacc;
    cacc = null;
    if (current.duplicate) return;

    if (!current.item) {
      warn(
        `Collection "${current.name}" has no "item:" type; using "any"`,
        current.line
      );
    }

    collections.push({
      name: current.name,
      label: current.label ?? humanize(current.name),
      ...(current.description ? { description: current.description } : {}),
      item: current.item ?? { kind: "any" },
    });
  };

  const parseCollectionField = (
    current: CollectionAccumulator,
    text: string,
    lineIndex: number
  ): number => {
    const meta = text.match(META_LINE);
    if (!meta) {
      warn(`Cannot parse collection line "${text}"`, lineIndex);
      return lineIndex + 1;
    }

    const key = meta[1].toLowerCase();
    const rest = meta[2];

    if (key === "label") {
      current.label = parseText(rest);
      return lineIndex + 1;
    }
    if (key === "description" || key === "desc") {
      current.description = parseText(rest);
      return lineIndex + 1;
    }
    if (key === "item") {
      if (current.item) {
        warn(
          `Duplicate "item:" in collection "${current.name}" ignored`,
          lineIndex
        );
        return lineIndex + 1;
      }
      const parsed = parseMemoryType(rest, lineIndex, 0);
      current.item = parsed.type;
      return parsed.nextIndex;
    }

    warn(`Unknown collection key "${meta[1]}"`, lineIndex);
    return lineIndex + 1;
  };

  const startKeyValue = (rawName: string, line: number) => {
    const name = normalizeSlug(rawName);
    const duplicate = !name || keyValueNames.has(name);
    if (!name) {
      error(`Invalid key-value name "${rawName}"`, line);
    } else if (duplicate) {
      error(`Duplicate key-value memory "${name}" ignored`, line);
    } else {
      keyValueNames.add(name);
    }
    kvacc = { name, line, duplicate: duplicate || !name };
  };

  const finalizeKeyValue = () => {
    if (!kvacc) return;
    const current = kvacc;
    kvacc = null;
    if (current.duplicate) return;

    if (!current.keyType) {
      warn(
        `Key-value "${current.name}" has no "key:" type; using "string"`,
        current.line
      );
    }
    if (!current.valueType) {
      warn(
        `Key-value "${current.name}" has no "value:" type; using "any"`,
        current.line
      );
    }

    keyValues.push({
      name: current.name,
      label: current.label ?? humanize(current.name),
      ...(current.description ? { description: current.description } : {}),
      key: current.keyType ?? { kind: "string" },
      value: current.valueType ?? { kind: "any" },
    });
  };

  const parseKeyValueField = (
    current: KeyValueAccumulator,
    text: string,
    lineIndex: number
  ): number => {
    const meta = text.match(META_LINE);
    if (!meta) {
      warn(`Cannot parse key-value line "${text}"`, lineIndex);
      return lineIndex + 1;
    }

    const key = meta[1].toLowerCase();
    const rest = meta[2];

    if (key === "label") {
      current.label = parseText(rest);
      return lineIndex + 1;
    }
    if (key === "description" || key === "desc") {
      current.description = parseText(rest);
      return lineIndex + 1;
    }
    if (key === "key") {
      if (current.keyType) {
        warn(
          `Duplicate "key:" in key-value "${current.name}" ignored`,
          lineIndex
        );
        return lineIndex + 1;
      }
      const parsed = parseMemoryType(rest, lineIndex, 0);
      current.keyType = parsed.type;
      return parsed.nextIndex;
    }
    if (key === "value") {
      if (current.valueType) {
        warn(
          `Duplicate "value:" in key-value "${current.name}" ignored`,
          lineIndex
        );
        return lineIndex + 1;
      }
      const parsed = parseMemoryType(rest, lineIndex, 0);
      current.valueType = parsed.type;
      return parsed.nextIndex;
    }

    warn(`Unknown key-value key "${meta[1]}"`, lineIndex);
    return lineIndex + 1;
  };

  const finalizeBlocks = () => {
    finalize();
    finalizeGuardrail();
    finalizeCollection();
    finalizeKeyValue();
  };

  const parseGuardrailField = (
    current: GuardrailAccumulator,
    text: string,
    lineIndex: number
  ): number => {
    const meta = text.match(META_LINE);
    if (!meta) {
      warn(
        `Cannot parse guardrail line "${text}"`,
        lineIndex
      );
      return lineIndex + 1;
    }

    const key = meta[1].toLowerCase();
    const rest = meta[2];

    if (key === "label") {
      current.label = parseText(rest);
      return lineIndex + 1;
    }
    if (key === "description" || key === "desc") {
      current.description = parseText(rest);
      return lineIndex + 1;
    }
    if (key === "agent" || key === "logic") {
      const trimmed = rest.trim();
      if (trimmed && trimmed !== "|") {
        current.agent = parseText(trimmed);
        return lineIndex + 1;
      }

      const read = readIndentedLines(lines, lineIndex, 0);
      const nonBlank = read.lines.filter((line) => line.raw.trim() !== "");
      const baseIndent =
        nonBlank.length > 0
          ? Math.min(...nonBlank.map((line) => line.indent))
          : 0;
      current.agent = trimBlankLines(
        read.lines
          .map((line) =>
            line.raw.trim() === "" ? "" : line.raw.slice(baseIndent)
          )
          .join("\n")
      );
      return read.nextIndex;
    }

    warn(`Unknown guardrail key "${meta[1]}"`, lineIndex);
    return lineIndex + 1;
  };

  const parseLogic = (
    current: NodeAccumulator,
    rest: string,
    keyIndex: number,
    keyIndent: number
  ): number => {
    current.logicKeyLine = keyIndex;
    const trimmed = rest.trim();

    if (trimmed && !trimmed.startsWith("|")) {
      current.logic = trimmed;
      current.logicEndLine = keyIndex + 1;
      return keyIndex + 1;
    }

    const read = readIndentedLines(lines, keyIndex, keyIndent);
    const nonBlank = read.lines.filter((line) => line.raw.trim() !== "");

    if (nonBlank.length > 0) {
      const baseIndent = Math.min(...nonBlank.map((line) => line.indent));
      const payload = read.lines
        .map((line) =>
          line.raw.trim() === "" ? "" : line.raw.slice(baseIndent)
        )
        .join("\n");

      current.logic = trimBlankLines(payload);
      current.logicEndLine = read.nextIndex;
      return read.nextIndex;
    }

    // Freeform prompt block: unindented text after "agent:" continues until
    // the next node/field boundary. This supports:
    //   agent:
    //   read @lyrics_writing and then write @output
    let freeIndex = keyIndex + 1;
    const freeLines: string[] = [];

    while (freeIndex < lines.length) {
      const rawLine = lines[freeIndex];
      const text = rawLine.trim();
      const atTop = indentOf(rawLine) === 0;
      const isBoundary =
        atTop &&
        (NODE_HEADER.test(rawLine) ||
          /^#{1,6}\s/.test(text) ||
          /^(label|slug|handler|input|output|agent|logic)\s*:/i.test(
            text
          ));

      if (isBoundary) break;
      freeLines.push(rawLine);
      freeIndex++;
    }

    current.logic = trimBlankLines(freeLines.join("\n"));
    current.logicEndLine = freeIndex;
    return freeIndex;
  };

  const parseSockets = (
    current: NodeAccumulator,
    kind: "input" | "output",
    rest: string,
    keyIndex: number,
    keyIndent: number
  ): number => {
    const trimmed = rest.trim();
    let blockLines: RawLine[];
    let nextIndex: number;

    if (trimmed.startsWith("{")) {
      const read = readBracedLines(lines, keyIndex);
      if (read.error) error(read.error, keyIndex, current.id);
      blockLines = read.lines;
      nextIndex = read.nextIndex;
    } else if (trimmed) {
      blockLines = [{ raw: trimmed, indent: keyIndent + 2, index: keyIndex }];
      nextIndex = keyIndex + 1;
    } else {
      const read = readIndentedLines(lines, keyIndex, keyIndent);
      blockLines = read.lines;
      nextIndex = read.nextIndex;
    }

    for (const line of blockLines) {
      const text = line.raw.trim();
      if (!text || text.startsWith("//")) continue;

      const parsed = parseSocketLine(text);
      if ("error" in parsed) {
        error(parsed.error, line.index, current.id);
        continue;
      }

      const { socket, refs, invalidRefs, wireText } = parsed;
      for (const invalid of invalidRefs) {
        error(
          `Invalid wire reference "${invalid}" (use @node.socket)`,
          line.index,
          current.id
        );
      }

      const target = kind === "input" ? current.inputs : current.outputs;
      if (target.some((existing) => existing.id === socket.id)) {
        warn(
          `Duplicate ${kind} socket "${socket.id}" ignored`,
          line.index,
          current.id
        );
        continue;
      }
      target.push(socket);

      if (kind === "input") {
        current.inputSpans.set(socket.id, {
          line: line.index,
          indent: line.indent,
          wireText,
        });
        current.inputRefs.push({
          socketId: socket.id,
          line: line.index,
          refs,
        });
      }
    }

    return nextIndex;
  };

  while (index < lines.length) {
    const raw = lines[index];
    const trimmed = raw.trim();

    if (trimmed === "" || trimmed.startsWith("//")) {
      index++;
      continue;
    }

    const indent = indentOf(raw);
    const nodeMatch = indent === 0 ? raw.match(NODE_HEADER) : null;
    const guardrailMatch =
      indent === 0 ? trimmed.match(GUARDRAIL_HEADER) : null;
    const collectionMatch =
      indent === 0 ? trimmed.match(COLLECTION_HEADER) : null;
    const keyValueMatch =
      indent === 0 ? trimmed.match(KEY_VALUE_HEADER) : null;

    // Top-level sections: config, edges, guardrails, collection memory and
    // key-value memory. Any section change finalizes the block being edited.
    if (indent === 0 && isConfigHeading(trimmed)) {
      finalizeBlocks();
      section = "config";
      configStack.length = 0;
      index++;
      continue;
    }

    if (indent === 0 && isEdgeHeading(trimmed)) {
      finalizeBlocks();
      section = "edges";
      index++;
      continue;
    }

    if (indent === 0 && isGuardrailHeading(trimmed)) {
      finalizeBlocks();
      section = "guardrails";
      index++;
      continue;
    }

    if (indent === 0 && isCollectionHeading(trimmed)) {
      finalizeBlocks();
      section = "collections";
      index++;
      continue;
    }

    if (indent === 0 && isKeyValueHeading(trimmed)) {
      finalizeBlocks();
      section = "keyValues";
      index++;
      continue;
    }

    if (section === "config") {
      if (nodeMatch) {
        section = "none";
        // Fall through so the node header starts a new block.
      } else if (indent === 0 && trimmed.startsWith("#")) {
        section = "none";
        index++;
        continue;
      } else {
        const meta = trimmed.match(META_LINE);
        if (!meta) {
          error(`Cannot parse config line "${trimmed}"`, index);
        } else {
          while (
            configStack.length > 0 &&
            indent <= configStack[configStack.length - 1].indent
          ) {
            configStack.pop();
          }
          const container =
            configStack.length > 0
              ? configStack[configStack.length - 1].container
              : globalConfig;
          const key = meta[1];
          const valueText = meta[2].trim();
          if (valueText === "") {
            const existing = container[key];
            const child = isPlainObject(existing) ? existing : {};
            container[key] = child;
            configStack.push({ indent, container: child });
          } else {
            container[key] = parseValue(valueText);
          }
        }
        index++;
        continue;
      }
    }

    if (section === "edges") {
      if (nodeMatch) {
        section = "none";
        // Fall through so the node header starts a new block.
      } else if (indent === 0 && trimmed.startsWith("#")) {
        section = "none";
        index++;
        continue;
      } else {
        const edge = parseEdgeLineText(raw, index);
        if ("error" in edge) {
          error(edge.error, index);
        } else {
          explicitEdges.push(edge);
        }
        index++;
        continue;
      }
    }

    if (section === "guardrails") {
      if (guardrailMatch) {
        finalizeGuardrail();
        startGuardrail(guardrailMatch[1], index);
        index++;
        continue;
      }
      if (nodeMatch || (indent === 0 && trimmed.startsWith("#"))) {
        finalizeGuardrail();
        section = "none";
        // Fall through to the node/heading handling below.
      } else if (!gacc) {
        warn("Text outside a guardrail block is ignored", index);
        index++;
        continue;
      } else {
        index = parseGuardrailField(gacc, trimmed, index);
        continue;
      }
    }

    if (section === "collections") {
      if (collectionMatch) {
        finalizeCollection();
        startCollection(collectionMatch[1], index);
        index++;
        continue;
      }
      if (nodeMatch) {
        finalizeCollection();
        section = "none";
        // Fall through so the node header starts a new block.
      } else if (indent === 0 && trimmed.startsWith("#")) {
        finalizeCollection();
        section = "none";
        index++;
        continue;
      } else if (!cacc) {
        warn("Text outside a collection block is ignored", index);
        index++;
        continue;
      } else if (indent > 0) {
        warn("Unexpected indented line in a collection block", index);
        index++;
        continue;
      } else {
        index = parseCollectionField(cacc, trimmed, index);
        continue;
      }
    }

    if (section === "keyValues") {
      if (keyValueMatch) {
        finalizeKeyValue();
        startKeyValue(keyValueMatch[1], index);
        index++;
        continue;
      }
      if (nodeMatch) {
        finalizeKeyValue();
        section = "none";
        // Fall through so the node header starts a new block.
      } else if (indent === 0 && trimmed.startsWith("#")) {
        finalizeKeyValue();
        section = "none";
        index++;
        continue;
      } else if (!kvacc) {
        warn("Text outside a key-value block is ignored", index);
        index++;
        continue;
      } else if (indent > 0) {
        warn("Unexpected indented line in a key-value block", index);
        index++;
        continue;
      } else {
        index = parseKeyValueField(kvacc, trimmed, index);
        continue;
      }
    }

    if (nodeMatch) {
      finalize();
      const id = nodeMatch[1];
      const duplicate = seenIds.has(id);
      if (duplicate) {
        error(`Duplicate node id "${id}" ignored`, index, id);
      } else {
        seenIds.add(id);
      }
      acc = {
        id,
        headerLine: index,
        duplicate,
        inputs: [],
        outputs: [],
        inputSpans: new Map(),
        inputRefs: [],
      };
      index++;
      continue;
    }

    if (!acc) {
      const h1 = raw.match(H1_HEADER);
      if (indent === 0 && h1 && !trimmed.startsWith("##")) {
        if (!title) title = h1[1].trim();
      } else if (!trimmed.startsWith("#")) {
        warn("Text outside a node block is ignored", index);
      }
      index++;
      continue;
    }

    if (indent === 0) {
      const meta = raw.match(META_LINE);
      if (meta) {
        const key = meta[1].toLowerCase();
        const rest = meta[2];

        if (key === "label") {
          acc.label = parseText(rest);
          index++;
          continue;
        }
        if (key === "slug" || key === "handler") {
          // "slug" is canonical; "handler" remains a permissive alias.
          // Slugs are always normalized to kebab-case.
          acc.handler = normalizeSlug(parseText(rest)) || undefined;
          index++;
          continue;
        }
        if (key === "config") {
          warn(
            "Node-level config is not supported; declare values under ### config",
            index,
            acc.id
          );
          index++;
          continue;
        }
        if (key === "input" || key === "output") {
          index = parseSockets(acc, key, rest, index, indent);
          continue;
        }
        if (key === "agent" || key === "logic") {
          // "agent" is canonical; "logic" remains a permissive alias.
          index = parseLogic(acc, rest, index, indent);
          continue;
        }

        warn(`Unknown node key "${meta[1]}"`, index, acc.id);
        index++;
        continue;
      }

      if (trimmed.startsWith("#")) {
        finalize();
        continue;
      }

      warn(`Unrecognized line "${trimmed}"`, index, acc.id);
      index++;
      continue;
    }

    warn("Unexpected indented line (is it under input/output?)", index, acc.id);
    index++;
  }

  finalizeBlocks();

  // ---------------------------------------------------------------------
  // Compile wires to edges (inline "<-" refs + explicit "## edges" lines).
  // ---------------------------------------------------------------------
  const nodeMap = new Map(nodes.map((node) => [node.id, node]));
  const edges: GraphEdge[] = [];
  const edgeIds = new Set<string>();
  const incomingCounts = new Map<string, number>();
  const incomingFirstLine = new Map<string, number>();

  const addWire = (params: {
    sourceId: string;
    sourceHandle?: string;
    targetId: string;
    targetHandle: string;
    guardrail?: string;
    line: number;
    raw: string;
  }) => {
    const targetNode = nodeMap.get(params.targetId);
    if (!targetNode) {
      error(`Unknown node "@${params.targetId}"`, params.line);
      return;
    }
    if (params.sourceId === params.targetId) {
      error(
        `Node "${params.targetId}" cannot wire to itself`,
        params.line,
        params.targetId
      );
      return;
    }

    const targetSocket = targetNode.data.inputs.find(
      (socket) => socket.id === params.targetHandle
    );
    if (!targetSocket) {
      error(
        `"@${params.targetId}" has no input "${params.targetHandle}"`,
        params.line,
        params.targetId
      );
      return;
    }

    const sourceNode = nodeMap.get(params.sourceId);
    if (!sourceNode) {
      error(`Unknown node "@${params.sourceId}"`, params.line, params.targetId);
      return;
    }

    let sourceHandle = params.sourceHandle;
    if (!sourceHandle) {
      if (sourceNode.data.outputs.length === 1) {
        sourceHandle = sourceNode.data.outputs[0].id;
      } else {
        error(
          `"@${params.sourceId}" has ${sourceNode.data.outputs.length} outputs; specify an output socket`,
          params.line,
          params.targetId
        );
        return;
      }
    }

    const sourceSocket = sourceNode.data.outputs.find(
      (socket) => socket.id === sourceHandle
    );
    if (!sourceSocket) {
      error(
        `"@${params.sourceId}" has no output "${sourceHandle}"`,
        params.line,
        params.targetId
      );
      return;
    }

    let guardrail: string | undefined;
    if (params.guardrail) {
      const name = normalizeSlug(params.guardrail);
      if (!guardrailNames.has(name)) {
        error(
          `Unknown guardrail "${params.guardrail}"`,
          params.line,
          params.targetId
        );
      } else {
        guardrail = name;
      }
    }

    const edgeId = `e:${params.sourceId}.${sourceHandle}->${params.targetId}.${params.targetHandle}`;
    if (edgeIds.has(edgeId)) {
      warn(
        `Duplicate wire ${params.raw} ignored`,
        params.line,
        params.targetId
      );
      return;
    }
    edgeIds.add(edgeId);

    const compatible = typeSystem.isCompatible(
      sourceSocket.kind,
      targetSocket.kind
    );
    if (!compatible) {
      error(
        `Incompatible wire "${sourceSocket.kind}" -> "${targetSocket.kind}" on "${params.targetHandle}"`,
        params.line,
        params.targetId
      );
    }

    edges.push({
      id: edgeId,
      source: params.sourceId,
      sourceHandle,
      target: params.targetId,
      targetHandle: params.targetHandle,
      ...(guardrail ? { data: { guardrail } } : {}),
      ...(compatible
        ? {}
        : { style: { stroke: "#f43f5e", strokeWidth: 1.8 } }),
    });

    const key = `${params.targetId}:${params.targetHandle}`;
    incomingCounts.set(key, (incomingCounts.get(key) ?? 0) + 1);
    if (!incomingFirstLine.has(key)) {
      incomingFirstLine.set(key, params.line);
    }
  };

  for (const node of nodes) {
    const groups = inputRefsByNode.get(node.id) ?? [];
    for (const group of groups) {
      for (const ref of group.refs) {
        addWire({
          sourceId: ref.sourceId,
          sourceHandle: ref.sourceHandle,
          targetId: node.id,
          targetHandle: group.socketId,
          line: group.line,
          raw: ref.raw,
        });
      }
    }
  }

  for (const edge of explicitEdges) {
    if (!edge.targetHandle) continue;
    addWire({
      sourceId: edge.sourceId,
      sourceHandle: edge.sourceHandle,
      targetId: edge.targetId,
      targetHandle: edge.targetHandle,
      guardrail: edge.guardrail,
      line: edge.line,
      raw: edge.raw,
    });
  }

  for (const node of nodes) {
    const block = blocks.get(node.id);
    for (const socket of node.data.inputs) {
      const key = `${node.id}:${socket.id}`;
      const count = incomingCounts.get(key) ?? 0;

      if (count > 1 && !socket.multi) {
        error(
          `Input "${socket.id}" accepts one wire but has ${count}`,
          incomingFirstLine.get(key) ?? block?.headerLine ?? 0,
          node.id
        );
      }

      if (
        socket.required !== false &&
        socket.defaultValue === undefined &&
        count === 0
      ) {
        warn(
          `Required input "${socket.id}" is unconnected`,
          block?.inputSockets.get(socket.id)?.line ??
            block?.headerLine ??
            0,
          node.id
        );
      }
    }
  }

  // ---------------------------------------------------------------------
  // Layout + manifest.
  // ---------------------------------------------------------------------
  const { cyclic } = layoutNodes(nodes, edges, layoutSizes);
  if (cyclic.length > 0) {
    const first = blocks.get(cyclic[0]);
    error(
      `Cycle detected involving nodes: ${cyclic.join(", ")}`,
      first?.headerLine ?? 0,
      cyclic[0]
    );
  }

  diagnostics.sort((a, b) => a.line - b.line);

  return {
    manifest: {
      version: "2.0.0",
      id: title ? normalizeSlug(title) : "text-graph",
      ...(title ? { title } : {}),
      ...(Object.keys(globalConfig).length > 0
        ? { config: globalConfig }
        : {}),
      nodes,
      edges,
      ...(guardrails.length > 0 ? { guardrails } : {}),
      ...(collections.length > 0 || keyValues.length > 0
        ? { memory: { collections, keyValues } }
        : {}),
    },
    diagnostics,
    blocks,
  };
}

function estimateNodeSize(node: GraphNode): { width: number; height: number } {
  const data = node.data;
  const isStartOrEnd =
    data.handlerType === "start" || data.handlerType === "end";
  const socketRows = Math.max(data.inputs.length, data.outputs.length);
  const footer = isStartOrEnd ? 0 : 56;
  const header = 52;
  const streamPanel = 78;
  const body = isStartOrEnd ? 104 : 98;
  const sockets = socketRows > 0 ? 20 + socketRows * 26 : 0;
  return {
    width: 320,
    height: header + streamPanel + body + sockets + footer,
  };
}

function layoutNodes(
  list: GraphNode[],
  edgeList: GraphEdge[],
  sizes?: GraphLayoutSizes
): { cyclic: string[] } {
  const ids = new Set(list.map((node) => node.id));
  const inDegree = new Map<string, number>();
  const adjacency = new Map<string, string[]>();

  for (const node of list) {
    inDegree.set(node.id, 0);
    adjacency.set(node.id, []);
  }

  for (const edge of edgeList) {
    if (!ids.has(edge.source) || !ids.has(edge.target)) continue;
    adjacency.get(edge.source)!.push(edge.target);
    inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1);
  }

  const layers: GraphNode[][] = [];
  const byId = new Map(list.map((node) => [node.id, node]));
  const visited = new Set<string>();
  let frontier = list.filter((node) => (inDegree.get(node.id) ?? 0) === 0);

  while (frontier.length > 0) {
    layers.push(frontier);
    const next: GraphNode[] = [];
    for (const node of frontier) {
      visited.add(node.id);
      for (const targetId of adjacency.get(node.id) ?? []) {
        const degree = (inDegree.get(targetId) ?? 0) - 1;
        inDegree.set(targetId, degree);
        if (degree === 0) {
          const target = byId.get(targetId);
          if (target) next.push(target);
        }
      }
    }
    frontier = next;
  }

  const cyclic = list.filter((node) => !visited.has(node.id));
  if (cyclic.length > 0) layers.push(cyclic);

  // Width/height come from the rendered nodes when available (Auto Layout),
  // otherwise from a content estimate so the initial layout still leaves room
  // for the stream panel, sockets, and output footer.
  const sizeOf = (node: GraphNode): { width: number; height: number } => {
    const fallback = estimateNodeSize(node);
    const provided = sizes?.[node.id];
    const measured = node.measured;
    const width =
      provided?.width ??
      measured?.width ??
      node.width ??
      fallback.width;
    const height =
      provided?.height ??
      measured?.height ??
      node.height ??
      fallback.height;
    return {
      width: Number.isFinite(width) && width > 0 ? width : fallback.width,
      height: Number.isFinite(height) && height > 0 ? height : fallback.height,
    };
  };

  /** Horizontal gap between node boxes. */
  const H_GAP = 200;
  /** Extra column gap where a guardrail label sits on a crossing edge. */
  const GUARDRAIL_GAP = 200;
  /** Vertical gap between parallel node boxes. */
  const V_GAP = 96;
  const X0 = 80;
  const Y0 = 80;

  const layerOf = new Map<string, number>();
  layers.forEach((layer, layerIndex) => {
    for (const node of layer) layerOf.set(node.id, layerIndex);
  });

  // A guarded edge needs extra room for its badge, including edges that skip
  // layers: mark every column gap the wire passes through.
  const guardedGaps = new Set<number>();
  for (const edge of edgeList) {
    if (!edge.data?.guardrail) continue;
    const sourceLayer = layerOf.get(edge.source);
    const targetLayer = layerOf.get(edge.target);
    if (sourceLayer === undefined || targetLayer === undefined) continue;

    const from = Math.min(sourceLayer, targetLayer);
    const to = Math.max(sourceLayer, targetLayer);
    for (let gap = from; gap < to; gap++) guardedGaps.add(gap);
  }

  const layerSizes = layers.map((layer) =>
    layer.map((node) => sizeOf(node))
  );
  const layerWidths = layers.map((layer, layerIndex) =>
    Math.max(1, ...layerSizes[layerIndex].map((size) => size.width))
  );
  const layerStackHeights = layers.map((layer, layerIndex) => {
    const heights = layerSizes[layerIndex].map((size) => size.height);
    if (heights.length === 0) return 0;
    return (
      heights.reduce((sum, height) => sum + height, 0) +
      (heights.length - 1) * V_GAP
    );
  });
  const maxStackHeight = Math.max(1, ...layerStackHeights);

  // Place columns left-to-right using each column's widest node.
  const columnX: number[] = [];
  let cursorX = X0;
  layers.forEach((_, layerIndex) => {
    columnX.push(cursorX);
    cursorX +=
      layerWidths[layerIndex] +
      H_GAP +
      (guardedGaps.has(layerIndex) ? GUARDRAIL_GAP : 0);
  });

  // Center each layer's stack vertically, then stack nodes using their real
  // heights so parallel nodes can never overlap.
  layers.forEach((layer, layerIndex) => {
    const stackHeight = layerStackHeights[layerIndex];
    let cursorY = Y0 + (maxStackHeight - stackHeight) / 2;
    layer.forEach((node, rowIndex) => {
      const size = layerSizes[layerIndex][rowIndex];
      node.position = {
        x: columnX[layerIndex] + (layerWidths[layerIndex] - size.width) / 2,
        y: cursorY,
      };
      cursorY += size.height + V_GAP;
    });
  });

  return { cyclic: cyclic.map((node) => node.id) };
}

// ---------------------------------------------------------------------------
// Serialization (used by "Format" and by canvas-side edits)
// ---------------------------------------------------------------------------

function formatText(value: string): string {
  if (
    /^[A-Za-z0-9_ .,/&()+'-]+$/.test(value) &&
    !value.startsWith("#") &&
    !value.startsWith("//")
  ) {
    return value;
  }
  return JSON.stringify(value);
}

function formatValue(value: unknown): string {
  return JSON.stringify(value);
}

function formatSocket(socket: SocketDefinition): string {
  const parts: string[] = [
    `${socket.id}${socket.required === false ? "?" : ""}: ${socket.kind}${
      socket.multi ? "[]" : ""
    }`,
  ];
  if (socket.label && socket.label !== socket.id) {
    parts.push(JSON.stringify(socket.label));
  }
  if (socket.defaultValue !== undefined) {
    parts.push(`= ${formatValue(socket.defaultValue)}`);
  }
  return parts.join(" ");
}

function formatEdgeLine(edge: {
  source: string;
  sourceHandle?: string | null;
  target: string;
  targetHandle?: string | null;
  data?: { guardrail?: string } | null;
}): string | null {
  if (!edge.sourceHandle || !edge.targetHandle) return null;
  const line = `@${edge.source}.output.${edge.sourceHandle} -> @${edge.target}.inputs.${edge.targetHandle}`;
  const guardrail = edge.data?.guardrail;
  return guardrail ? `${line} guardrail: ${guardrail}` : line;
}

function serializeMemoryType(
  key: string,
  type: MemoryTypeDefinition
): string[] {
  if (type.fields && type.fields.length > 0) {
    return [
      `${key}:`,
      ...type.fields.map(
        (field) =>
          `  ${field.id}${field.required === false ? "?" : ""}: ${field.kind}`
      ),
    ];
  }
  return [`${key}: ${type.kind ?? "any"}`];
}

export function serializeCollectionBlock(
  collection: CollectionMemoryDefinition
): string {
  const lines = [`### collection: ${collection.name}`];
  if (collection.label && collection.label !== humanize(collection.name)) {
    lines.push(`label: ${formatText(collection.label)}`);
  }
  if (collection.description?.trim()) {
    lines.push(
      `description: ${formatText(collection.description.trim())}`
    );
  }
  lines.push(...serializeMemoryType("item", collection.item));
  return lines.join("\n");
}

export function serializeKeyValueBlock(
  keyValue: KeyValueMemoryDefinition
): string {
  const lines = [`### key-value: ${keyValue.name}`];
  if (keyValue.label && keyValue.label !== humanize(keyValue.name)) {
    lines.push(`label: ${formatText(keyValue.label)}`);
  }
  if (keyValue.description?.trim()) {
    lines.push(`description: ${formatText(keyValue.description.trim())}`);
  }
  lines.push(...serializeMemoryType("key", keyValue.key));
  lines.push(...serializeMemoryType("value", keyValue.value));
  return lines.join("\n");
}

export function serializeGuardrailBlock(
  guardrail: GuardrailDefinition
): string {
  const lines = [`### guardrail: ${guardrail.name}`];
  if (guardrail.label && guardrail.label !== humanize(guardrail.name)) {
    lines.push(`label: ${formatText(guardrail.label)}`);
  }
  if (guardrail.description?.trim()) {
    lines.push(`description: ${formatText(guardrail.description.trim())}`);
  }
  lines.push("agent:");
  const payload = guardrail.agent.trim()
    ? guardrail.agent.replace(/\r\n?/g, "\n").split("\n")
    : [];
  for (const line of payload) {
    lines.push(`  ${line}`);
  }
  return lines.join("\n");
}

function serializeConfigEntries(
  entries: Array<[string, unknown]>,
  indent: number,
  lines: string[]
): void {
  const prefix = " ".repeat(indent);
  for (const [key, value] of entries) {
    if (isPlainObject(value) && Object.keys(value).length > 0) {
      lines.push(`${prefix}${key}:`);
      serializeConfigEntries(Object.entries(value), indent + 2, lines);
    } else {
      lines.push(`${prefix}${key}: ${formatValue(value)}`);
    }
  }
}

export function serializeConfigBlock(
  config: Record<string, unknown> | undefined
): string | null {
  const entries = Object.entries(config ?? {});
  if (entries.length === 0) return null;
  const lines = ["### config"];
  serializeConfigEntries(entries, 2, lines);
  return lines.join("\n");
}

export function serializeNodeBlock(node: GraphNode): string {
  const lines: string[] = [`### node: ${node.id}`];
  lines.push(`label: ${formatText(node.data.label)}`);
  lines.push(`slug: ${normalizeSlug(node.data.handlerType) || "manual-node"}`);

  if (node.data.inputs.length > 0) {
    lines.push("input:");
    for (const socket of node.data.inputs) {
      lines.push(`  ${formatSocket(socket)}`);
    }
  }

  if (node.data.outputs.length > 0) {
    lines.push("output:");
    for (const socket of node.data.outputs) {
      lines.push(`  ${formatSocket(socket)}`);
    }
  }

  if (node.data.text?.trim()) {
    lines.push("agent:");
    for (const line of node.data.text.split("\n")) {
      lines.push(`  ${line}`);
    }
  }

  return lines.join("\n");
}

export function serializeGraph(manifest: ReactFlowGraphManifest): string {
  const header = manifest.title ? `# ${manifest.title}\n\n` : "";
  const configBlock = serializeConfigBlock(manifest.config);
  const sections = [
    ...(configBlock ? [configBlock] : []),
    ...manifest.nodes.map((node) => serializeNodeBlock(node)),
  ];

  if (manifest.memory?.collections.length) {
    sections.push(
      `## collections\n\n${manifest.memory.collections
        .map(serializeCollectionBlock)
        .join("\n\n")}`
    );
  }

  if (manifest.memory?.keyValues.length) {
    sections.push(
      `## key-values\n\n${manifest.memory.keyValues
        .map(serializeKeyValueBlock)
        .join("\n\n")}`
    );
  }

  if (manifest.guardrails && manifest.guardrails.length > 0) {
    sections.push(
      `## guardrails\n\n${manifest.guardrails
        .map(serializeGuardrailBlock)
        .join("\n\n")}`
    );
  }

  const edgeLines = [
    ...new Set(
      manifest.edges
        .map((edge) => formatEdgeLine(edge))
        .filter((line): line is string => line !== null)
    ),
  ].sort();

  if (edgeLines.length > 0) {
    sections.push(`## edges\n${edgeLines.join("\n")}`);
  }

  return `${header}${sections.join("\n\n")}\n`;
}

// ---------------------------------------------------------------------------
// Text patching — keeps the canvas and the source in sync.
// ---------------------------------------------------------------------------

export function patchNodeLogic(
  source: string,
  nodeId: string,
  nextText: string
): string {
  const parsed = parseGraphSource(source);
  const block = parsed.blocks.get(nodeId);
  if (!block) return source;

  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const payload = nextText
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .filter((line, index, all) => {
      // Keep internal blank lines, drop trailing blank lines.
      if (line.trim() !== "") return true;
      return all.slice(index + 1).some((next) => next.trim() !== "");
    });

  const replacement =
    payload.length === 0
      ? []
      : ["agent:", ...payload.map((line) => `  ${line}`)];

  if (block.logicKeyLine !== undefined && block.logicEndLine !== undefined) {
    lines.splice(
      block.logicKeyLine,
      block.logicEndLine - block.logicKeyLine,
      ...replacement
    );
  } else if (replacement.length > 0) {
    lines.splice(block.endLine, 0, "", ...replacement);
  }

  return lines.join("\n");
}

export function appendNodeSource(source: string, node: GraphNode): string {
  const block = serializeNodeBlock(node);
  const base = source.replace(/\s+$/, "");
  return `${base}${base ? "\n\n" : ""}${block}\n`;
}

function findEdgeSection(
  lines: string[]
): { headingIndex: number; endIndex: number } | null {
  for (let index = 0; index < lines.length; index++) {
    if (!isEdgeHeading(lines[index].trim())) continue;

    let endIndex = lines.length;
    for (let next = index + 1; next < lines.length; next++) {
      if (lines[next].trim().startsWith("#")) {
        endIndex = next;
        break;
      }
    }
    return { headingIndex: index, endIndex };
  }
  return null;
}

function edgeLineMatches(
  line: string,
  edge: Pick<GraphEdge, "source" | "sourceHandle" | "target" | "targetHandle">
): boolean {
  const parsed = parseEdgeLineText(line, 0);
  if ("error" in parsed) return false;
  return (
    parsed.sourceId === edge.source &&
    parsed.targetId === edge.target &&
    (parsed.sourceHandle === undefined ||
      parsed.sourceHandle === edge.sourceHandle) &&
    (parsed.targetHandle === undefined ||
      parsed.targetHandle === edge.targetHandle)
  );
}

export function addWireToSource(
  source: string,
  connection: WireConnection
): string {
  const parsed = parseGraphSource(source);
  const exists = parsed.manifest.edges.some(
    (edge) =>
      edge.source === connection.source &&
      edge.sourceHandle === connection.sourceHandle &&
      edge.target === connection.target &&
      edge.targetHandle === connection.targetHandle
  );
  if (exists) return source;

  const edgeLine = formatEdgeLine(connection);
  if (!edgeLine) return source;

  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const section = findEdgeSection(lines);

  if (!section) {
    const base = source.replace(/\s+$/, "");
    return `${base}${base ? "\n\n" : ""}## edges\n${edgeLine}\n`;
  }

  let insertIndex = section.endIndex;
  while (
    insertIndex > section.headingIndex + 1 &&
    lines[insertIndex - 1]?.trim() === ""
  ) {
    insertIndex--;
  }

  const insertion = [edgeLine];
  const nextLine = lines[insertIndex]?.trim();
  if (nextLine && nextLine.startsWith("#")) {
    insertion.push("");
  }

  lines.splice(insertIndex, 0, ...insertion);
  return lines.join("\n");
}

export function removeWireFromSource(
  source: string,
  edge: Pick<GraphEdge, "source" | "sourceHandle" | "target" | "targetHandle">
): string {
  if (!edge.sourceHandle || !edge.targetHandle) return source;

  let next = source;
  const parsed = parseGraphSource(source);
  const block = parsed.blocks.get(edge.target);
  const span = block?.inputSockets.get(edge.targetHandle);

  // Remove the same wire if it was written inline on the input line.
  if (block && span && span.wireText !== null) {
    const fullRef = `@${edge.source}.${edge.sourceHandle}`;
    const shortRef = `@${edge.source}`;
    const tokens = span.wireText
      .split(",")
      .map((token) => token.trim())
      .filter(Boolean);

    const remaining = tokens.filter(
      (token) => token !== fullRef && token !== shortRef
    );

    if (remaining.length !== tokens.length) {
      const lines = source.replace(/\r\n?/g, "\n").split("\n");
      const line = lines[span.line];
      if (line) {
        const arrowIndex = line.indexOf("<-");
        const left = (
          arrowIndex === -1 ? line : line.slice(0, arrowIndex)
        ).replace(/\s+$/, "");
        lines[span.line] =
          remaining.length > 0 ? `${left} <- ${remaining.join(", ")}` : left;
        next = lines.join("\n");
      }
    }
  }

  // Remove explicit edge lines from any "## edges" section.
  const lines = next.split("\n");
  const filtered = lines.filter((line) => !edgeLineMatches(line, edge));
  if (filtered.length !== lines.length) {
    next = filtered.join("\n");
  }

  return next;
}
