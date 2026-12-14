import type { GraphNode } from "../types/graph";
import { resolveConfigForNode } from "../engine/configResolver";

export type SourceSuggestionKind =
  | "input"
  | "output"
  | "node"
  | "slug"
  | "field"
  | "guardrail";

export interface SourceSuggestion {
  key: string;
  label: string;
  insert: string;
  description: string;
  kind: SourceSuggestionKind;
}

export interface SourceSuggestionMenu {
  /** Source index where the replaced fragment starts. */
  start: number;
  /** Caret position when the menu was built. */
  end: number;
  items: SourceSuggestion[];
}

interface SuggestionContext {
  nodes: GraphNode[];
  knownSlugs: readonly string[];
  guardrails?: readonly string[];
  /** Raw top-level config from the manifest, including node-scoped keys. */
  config?: Record<string, unknown>;
}

const FIELD_ITEMS: Array<Omit<SourceSuggestion, "key">> = [
  {
    label: "label: ",
    insert: "label: ",
    description: "Human-readable node label",
    kind: "field",
  },
  {
    label: "slug: ",
    insert: "slug: ",
    description: "Node slug (kebab-case; start/end/harness are special)",
    kind: "field",
  },
  {
    label: "config:",
    insert: "config:",
    description: "Configuration passed to the node agent",
    kind: "field",
  },
  {
    label: "input:",
    insert: "input:",
    description: "Input sockets and wires",
    kind: "field",
  },
  {
    label: "output:",
    insert: "output:",
    description: "Output sockets",
    kind: "field",
  },
  {
    label: "agent:",
    insert: "agent:\n  ",
    description: "Instructions executed at runtime for this node",
    kind: "field",
  },
];

function matches(query: string, ...values: string[]): boolean {
  const q = query.toLowerCase();
  return values.some((value) => value.toLowerCase().includes(q));
}

function findCurrentNode(
  prefix: string,
  nodes: GraphNode[]
): GraphNode | undefined {
  const header = /^#{2,3}\s*node\s*:?\s*([A-Za-z_][A-Za-z0-9_-]*)/gm;
  let lastId: string | undefined;
  for (const match of prefix.matchAll(header)) {
    lastId = match[1];
  }
  return lastId ? nodes.find((node) => node.id === lastId) : undefined;
}

function isInEdgeSection(prefix: string): boolean {
  let inEdges = false;
  for (const raw of prefix.split("\n")) {
    const line = raw.trim();
    if (/^#{1,3}\s*edges?\s*:?\s*$/i.test(line) || /^edges\s*:\s*$/i.test(line)) {
      inEdges = true;
      continue;
    }
    if (
      /^#{1,3}\s*config\s*:?\s*$/i.test(line) ||
      /^#{1,3}\s*guard[ -]?rails?\s*:?\s*$/i.test(line) ||
      /^guard[ -]?rails?\s*:\s*$/i.test(line) ||
      /^#{1,3}\s*collections?\s*:?\s*$/i.test(line) ||
      /^#{1,3}\s*(?:key[ -]?values?|kv)\s*:?\s*$/i.test(line) ||
      /^#{2,3}\s*node\s*:/i.test(line)
    ) {
      inEdges = false;
    }
  }
  return inEdges;
}

function isInGuardrailSection(prefix: string): boolean {
  let inGuardrails = false;
  for (const raw of prefix.split("\n")) {
    const line = raw.trim();
    if (
      /^#{1,3}\s*guard[ -]?rails?\s*:?\s*$/i.test(line) ||
      /^guard[ -]?rails?\s*:\s*$/i.test(line)
    ) {
      inGuardrails = true;
      continue;
    }
    if (/^#{2,4}\s*guard[ -]?rails?\s*:/i.test(line)) {
      // "### guardrail: name" stays inside the section.
      continue;
    }
    if (
      /^#{1,3}\s*config\s*:?\s*$/i.test(line) ||
      /^#{1,3}\s*edges?\s*:?\s*$/i.test(line) ||
      /^#{1,3}\s*collections?\s*:?\s*$/i.test(line) ||
      /^#{1,3}\s*(?:key[ -]?values?|kv)\s*:?\s*$/i.test(line) ||
      /^#{2,3}\s*node\s*:/i.test(line)
    ) {
      inGuardrails = false;
    }
  }
  return inGuardrails;
}

const MEMORY_KINDS = ["string", "number", "boolean", "json", "any"];

function isInCollectionSection(prefix: string): boolean {
  let inCollections = false;
  for (const raw of prefix.split("\n")) {
    const line = raw.trim();
    if (/^#{1,3}\s*collections?\s*:?\s*$/i.test(line)) {
      inCollections = true;
      continue;
    }
    if (/^#{2,4}\s*collection\s*:/i.test(line)) {
      continue;
    }
    if (
      /^#{1,3}\s*config\s*:?\s*$/i.test(line) ||
      /^#{1,3}\s*edges?\s*:?\s*$/i.test(line) ||
      /^#{1,3}\s*guard[ -]?rails?\s*:?\s*$/i.test(line) ||
      /^#{1,3}\s*(?:key[ -]?values?|kv)\s*:?\s*$/i.test(line) ||
      /^#{2,3}\s*node\s*:/i.test(line)
    ) {
      inCollections = false;
    }
  }
  return inCollections;
}

function isInKeyValueSection(prefix: string): boolean {
  let inKeyValues = false;
  for (const raw of prefix.split("\n")) {
    const line = raw.trim();
    if (/^#{1,3}\s*(?:key[ -]?values?|kv)\s*:?\s*$/i.test(line)) {
      inKeyValues = true;
      continue;
    }
    if (/^#{2,4}\s*(?:key[ -]?values?|kv)\s*:/i.test(line)) {
      continue;
    }
    if (
      /^#{1,3}\s*config\s*:?\s*$/i.test(line) ||
      /^#{1,3}\s*edges?\s*:?\s*$/i.test(line) ||
      /^#{1,3}\s*guard[ -]?rails?\s*:?\s*$/i.test(line) ||
      /^#{1,3}\s*collections?\s*:?\s*$/i.test(line) ||
      /^#{2,3}\s*node\s*:/i.test(line)
    ) {
      inKeyValues = false;
    }
  }
  return inKeyValues;
}

function buildMemoryKindSuggestions(
  prefix: string,
  caret: number
): SourceSuggestionMenu | null {
  const lineStart = prefix.lastIndexOf("\n") + 1;
  const line = prefix.slice(lineStart);
  const kind = line.match(
    /^\s*(?:item|key|value)\s*:\s*([A-Za-z0-9_\[\]]*)$/i
  );
  if (!kind) return null;

  const query = kind[1];
  const items = MEMORY_KINDS.filter((name) =>
    name.toLowerCase().includes(query.toLowerCase())
  ).map<SourceSuggestion>((name) => ({
    key: `memory-kind:${name}`,
    label: name,
    insert: name,
    description: "Memory value kind",
    kind: "field",
  }));

  return items.length
    ? { start: caret - query.length, end: caret, items }
    : null;
}

function buildMemorySectionSuggestions(
  prefix: string,
  caret: number,
  section: "collection" | "key-value"
): SourceSuggestionMenu | null {
  const lineStart = prefix.lastIndexOf("\n") + 1;
  const line = prefix.slice(lineStart);

  const header = line.match(/^#{1,4}\s*([A-Za-z]*)$/);
  if (header) {
    const query = header[1].toLowerCase();
    const keyword = section === "collection" ? "collection" : "key-value";
    if (query === "" || keyword.startsWith(query)) {
      return {
        start: lineStart,
        end: caret,
        items: [
          {
            key: `memory-header:${section}`,
            label: `### ${keyword}: `,
            insert: `### ${keyword}: `,
            description:
              section === "collection"
                ? "Start a typed collection"
                : "Start a typed key-value store",
            kind: "field",
          },
        ],
      };
    }
    return null;
  }

  const kindMenu = buildMemoryKindSuggestions(prefix, caret);
  if (kindMenu) return kindMenu;

  const indent = line.length - line.trimStart().length;
  const field = line.match(/^([A-Za-z]*)$/);
  if (indent === 0 && field && field[1].length > 0) {
    const query = field[1].toLowerCase();
    const fields: Array<Omit<SourceSuggestion, "key">> =
      section === "collection"
        ? [
            {
              label: "label: ",
              insert: "label: ",
              description: "Display name",
              kind: "field",
            },
            {
              label: "description: ",
              insert: "description: ",
              description: "What the memory stores",
              kind: "field",
            },
            {
              label: "item:",
              insert: "item:\n  ",
              description: "Typed item schema",
              kind: "field",
            },
          ]
        : [
            {
              label: "label: ",
              insert: "label: ",
              description: "Display name",
              kind: "field",
            },
            {
              label: "description: ",
              insert: "description: ",
              description: "What the store holds",
              kind: "field",
            },
            {
              label: "key:",
              insert: "key: ",
              description: "Typed key",
              kind: "field",
            },
            {
              label: "value:",
              insert: "value:\n  ",
              description: "Typed value schema",
              kind: "field",
            },
          ];

    const items = fields
      .filter(
        (item) =>
          item.label.toLowerCase().startsWith(query) ||
          item.insert.toLowerCase().startsWith(query)
      )
      .map<SourceSuggestion>((item) => ({
        ...item,
        key: `memory-field:${item.label}`,
      }));
    return items.length ? { start: lineStart, end: caret, items } : null;
  }

  return null;
}

function buildGuardrailSectionSuggestions(
  prefix: string,
  caret: number
): SourceSuggestionMenu | null {
  const lineStart = prefix.lastIndexOf("\n") + 1;
  const line = prefix.slice(lineStart);

  const header = line.match(/^#{1,4}\s*([A-Za-z]*)$/);
  if (header) {
    const query = header[1].toLowerCase();
    if (
      query === "" ||
      "guardrail".startsWith(query) ||
      "guardrails".startsWith(query)
    ) {
      return {
        start: lineStart,
        end: caret,
        items: [
          {
            key: "guardrail-header",
            label: "### guardrail: ",
            insert: "### guardrail: ",
            description: "Start a guardrail block",
            kind: "guardrail",
          },
        ],
      };
    }
    return null;
  }

  const indent = line.length - line.trimStart().length;
  const field = line.match(/^([A-Za-z]*)$/);
  if (indent === 0 && field && field[1].length > 0) {
    const query = field[1].toLowerCase();
    const fields: Array<Omit<SourceSuggestion, "key">> = [
      {
        label: "label: ",
        insert: "label: ",
        description: "Guardrail display name",
        kind: "field",
      },
      {
        label: "description: ",
        insert: "description: ",
        description: "What the guardrail enforces",
        kind: "field",
      },
      {
        label: "agent:",
        insert: "agent:\n  ",
        description: "Checker instructions (ALLOW / BLOCK)",
        kind: "field",
      },
    ];
    const items = fields
      .filter(
        (item) =>
          item.label.toLowerCase().startsWith(query) ||
          item.insert.toLowerCase().startsWith(query)
      )
      .map<SourceSuggestion>((item) => ({
        ...item,
        key: `guardrail-field:${item.label}`,
      }));
    return items.length ? { start: lineStart, end: caret, items } : null;
  }

  return null;
}

function edgeSocketRef(
  node: GraphNode,
  side: "output" | "inputs",
  socketId: string
): string {
  return `@${node.id}.${side}.${socketId}`;
}

function buildEdgeSuggestions(
  prefix: string,
  caret: number,
  context: SuggestionContext
): SourceSuggestionMenu | null {
  const lineStart = prefix.lastIndexOf("\n") + 1;
  const line = prefix.slice(lineStart);
  const arrowIndex = line.lastIndexOf("->");
  const isTarget = arrowIndex !== -1;
  const segmentStart = isTarget ? arrowIndex + 2 : 0;
  const segment = line.slice(segmentStart);
  const side: "output" | "inputs" = isTarget ? "inputs" : "output";

  // guardrail: partial -> named guardrails for this edge
  const guardrailAttr = segment.match(
    /\bguard[ -]?rails?\s*:\s*([A-Za-z0-9_-]*)$/i
  );
  if (guardrailAttr) {
    const query = guardrailAttr[1];
    const items = (context.guardrails ?? [])
      .filter((name) => matches(query, name))
      .map<SourceSuggestion>((name) => ({
        key: `guardrail:${name}`,
        label: name,
        insert: name,
        description: "Edge guardrail",
        kind: "guardrail",
      }));
    return items.length
      ? { start: caret - guardrailAttr[1].length, end: caret, items }
      : null;
  }

  // A complete target ref followed by whitespace: offer to attach a guardrail.
  const completeTarget = segment.match(
    /@[A-Za-z_][A-Za-z0-9_-]*\.inputs?\.[A-Za-z_][A-Za-z0-9_-]*\s+$/
  );
  if (completeTarget && !/guard[ -]?rails?\s*:/i.test(segment)) {
    const names = context.guardrails ?? [];
    const items: SourceSuggestion[] = [
      {
        key: "guardrail-attr",
        label: "guardrail: ",
        insert: "guardrail: ",
        description: "Attach a checker to this edge",
        kind: "field",
      },
      ...names.map<SourceSuggestion>((name) => ({
        key: `guardrail:${name}`,
        label: `guardrail: ${name}`,
        insert: `guardrail: ${name}`,
        description: "Edge guardrail",
        kind: "guardrail",
      })),
    ];
    return { start: caret, end: caret, items };
  }

  // Full reference typed far enough to know the endpoint side:
  // @node.output.handle or @node.inputs.handle
  const full = segment.match(
    /@([A-Za-z_][A-Za-z0-9_-]*)\.(outputs?|inputs?)\.([A-Za-z0-9_-]*)$/
  );
  if (full) {
    const node = context.nodes.find((candidate) => candidate.id === full[1]);
    if (!node) return null;
    const wantsOutputs = full[2].toLowerCase().startsWith("output");
    const socketSide: "output" | "inputs" = wantsOutputs ? "output" : "inputs";
    const sockets = wantsOutputs ? node.data.outputs : node.data.inputs;
    const query = full[3];
    const items = sockets
      .filter((socket) =>
        matches(query, socket.id, socket.label ?? "", socket.kind)
      )
      .map<SourceSuggestion>((socket) => ({
        key: `edge:${node.id}.${socketSide}.${socket.id}`,
        label: edgeSocketRef(node, socketSide, socket.id),
        insert: edgeSocketRef(node, socketSide, socket.id),
        description: `${node.data.label} · ${socket.kind}`,
        kind: wantsOutputs ? "output" : "input",
      }));
    return items.length
      ? { start: caret - full[0].length, end: caret, items }
      : null;
  }

  // Partial node reference with a single dot: @node. -> offer both endpoint
  // sides for that node (source uses outputs, target uses inputs).
  const dotted = segment.match(/@([A-Za-z_][A-Za-z0-9_-]*)\.$/);
  if (dotted) {
    const node = context.nodes.find((candidate) => candidate.id === dotted[1]);
    if (!node) return null;
    const socketSide: "output" | "inputs" =
      side === "inputs" ? "output" : "inputs";
    const sockets =
      socketSide === "output" ? node.data.outputs : node.data.inputs;
    const items = sockets
      .map<SourceSuggestion>((socket) => ({
        key: `edge:${node.id}.${socketSide}.${socket.id}`,
        label: edgeSocketRef(node, socketSide, socket.id),
        insert: edgeSocketRef(node, socketSide, socket.id),
        description: `${node.data.label} · ${socket.kind}`,
        kind: socketSide === "output" ? "output" : "input",
      }));
    return items.length
      ? { start: caret - dotted[0].length, end: caret, items }
      : null;
  }

  // Bare @partial: suggest complete refs of the side this endpoint needs.
  const bare = segment.match(/@([A-Za-z0-9_-]*)$/);
  const emptyAfterArrow = isTarget && segment.trim() === "";
  if (!bare && !emptyAfterArrow) return null;

  const query = bare?.[1] ?? "";
  const items: SourceSuggestion[] = [];
  const socketsForSide = (node: GraphNode) =>
    side === "output" ? node.data.outputs : node.data.inputs;
  for (const node of context.nodes) {
    for (const socket of socketsForSide(node)) {
      if (
        matches(query, node.id, node.data.label, socket.id, socket.kind)
      ) {
        items.push({
          key: `edge:${node.id}.${side}.${socket.id}`,
          label: edgeSocketRef(node, side, socket.id),
          insert: edgeSocketRef(node, side, socket.id),
          description: `${node.data.label} · ${socket.kind}`,
          kind: side === "output" ? "output" : "input",
        });
      }
    }
  }

  if (!items.length) return null;
  const start = bare ? caret - bare[0].length : caret;
  if (emptyAfterArrow && segment.length === 0) {
    for (const item of items) item.insert = ` ${item.insert}`;
  }
  return { start, end: caret, items };
}

export function buildSourceSuggestions(
  value: string,
  caret: number,
  context: SuggestionContext
): SourceSuggestionMenu | null {
  const prefix = value.slice(0, caret);

  if (isInEdgeSection(prefix)) {
    return buildEdgeSuggestions(prefix, caret, context);
  }

  if (isInCollectionSection(prefix)) {
    return buildMemorySectionSuggestions(prefix, caret, "collection");
  }

  if (isInKeyValueSection(prefix)) {
    return buildMemorySectionSuggestions(prefix, caret, "key-value");
  }

  if (isInGuardrailSection(prefix)) {
    return buildGuardrailSectionSuggestions(prefix, caret);
  }

  const currentNode = findCurrentNode(prefix, context.nodes);
  const inputs = currentNode?.data.inputs ?? [];

  // @config.partial -> resolved config keys for this node
  const configTrigger = prefix.match(/@config\.([A-Za-z0-9_.-]*)$/);
  if (configTrigger) {
    const query = configTrigger[1];
    const effectiveConfig = currentNode
      ? resolveConfigForNode(
          context.config,
          context.nodes.map((node) => node.id),
          currentNode.id,
          currentNode.data.config
        )
      : {};
    const items = Object.entries(effectiveConfig)
      .filter(([key, value]) => {
        let preview: string;
        try {
          preview = typeof value === "string" ? value : JSON.stringify(value);
        } catch {
          preview = String(value);
        }
        return matches(query, key, preview ?? "");
      })
      .map<SourceSuggestion>(([key, value]) => {
        let preview: string;
        try {
          preview = typeof value === "string" ? value : JSON.stringify(value);
        } catch {
          preview = String(value);
        }
        return {
          key: `config:${key}`,
          label: `@config.${key}`,
          insert: `@config.${key}`,
          description: preview ?? "",
          kind: "field",
        };
      });
    return items.length
      ? { start: caret - configTrigger[0].length, end: caret, items }
      : null;
  }

  // @input.socket -> input socket names
  const inputTrigger = prefix.match(/@input\.([A-Za-z0-9_-]*)$/);
  if (inputTrigger) {
    const query = inputTrigger[1];
    const items = inputs
      .filter((socket) =>
        matches(query, socket.id, socket.label ?? "", socket.kind)
      )
      .map<SourceSuggestion>((socket) => ({
        key: `input:${socket.id}`,
        label: `@input.${socket.id}`,
        insert: `@input.${socket.id}`,
        description: `${socket.label ?? socket.id} · ${socket.kind}`,
        kind: "input",
      }));
    return items.length
      ? { start: caret - inputTrigger[0].length, end: caret, items }
      : null;
  }

  // @node.partial -> output handles for that node
  const dotRef = prefix.match(
    /@([A-Za-z_][A-Za-z0-9_-]*)\.([A-Za-z_][A-Za-z0-9_-]*)?$/
  );
  if (dotRef) {
    const node = context.nodes.find((candidate) => candidate.id === dotRef[1]);
    if (!node) return null;
    const query = dotRef[2] ?? "";
    const items = node.data.outputs
      .filter((socket) =>
        matches(query, socket.id, socket.label ?? "", socket.kind)
      )
      .map<SourceSuggestion>((socket) => ({
        key: `handle:${node.id}.${socket.id}`,
        label: `@${node.id}.${socket.id}`,
        insert: `@${node.id}.${socket.id}`,
        description: `${node.data.label} · ${socket.kind}`,
        kind: "node",
      }));
    return items.length
      ? { start: caret - dotRef[0].length, end: caret, items }
      : null;
  }

  // @partial -> input refs, @output, node references, or full handles in a wire
  const atTrigger = prefix.match(/@([A-Za-z_][A-Za-z0-9_-]*)?$/);
  if (atTrigger) {
    const query = atTrigger[1] ?? "";
    const line = prefix.slice(prefix.lastIndexOf("\n") + 1);
    const inWire = line.includes("<-");
    const items: SourceSuggestion[] = [];

    if (!inWire) {
      for (const socket of inputs) {
        if (
          query === "" ||
          matches(query, socket.id, socket.label ?? "", socket.kind, "input")
        ) {
          items.push({
            key: `input:${socket.id}`,
            label: `@input.${socket.id}`,
            insert: `@input.${socket.id}`,
            description: `${socket.label ?? socket.id} · ${socket.kind}`,
            kind: "input",
          });
        }
      }

      if (query === "" || matches(query, "output")) {
        items.push({
          key: "output",
          label: "@output",
          insert: "@output",
          description: "This node's result",
          kind: "output",
        });
      }
    }

    for (const node of context.nodes) {
      if (inWire) {
        for (const socket of node.data.outputs) {
          if (matches(query, node.id, node.data.label, socket.id, socket.kind)) {
            items.push({
              key: `wire:${node.id}.${socket.id}`,
              label: `@${node.id}.${socket.id}`,
              insert: `@${node.id}.${socket.id}`,
              description: `${node.data.label} · ${socket.kind}`,
              kind: "node",
            });
          }
        }
      } else if (
        matches(query, node.id, node.data.label, node.data.handlerType)
      ) {
        items.push({
          key: `node:${node.id}`,
          label: `@${node.id}`,
          insert: `@${node.id}`,
          description: `${node.data.label} · ${node.data.handlerType}`,
          kind: "node",
        });
      }
    }

    return items.length
      ? { start: caret - atTrigger[0].length, end: caret, items }
      : null;
  }

  const lineStart = prefix.lastIndexOf("\n") + 1;
  const line = prefix.slice(lineStart);

  // slug: partial -> registered + in-document slugs
  const slugTrigger = line.match(/^(\s*slug\s*:\s*)([A-Za-z0-9_.-]*)$/);
  if (slugTrigger) {
    const query = slugTrigger[2];
    const descriptions = new Map<string, string>();
    for (const node of context.nodes) {
      descriptions.set(node.data.handlerType, node.data.label);
    }
    for (const slug of context.knownSlugs) {
      if (!descriptions.has(slug)) descriptions.set(slug, "known node slug");
    }

    const items = [...descriptions.entries()]
      .filter(([slug]) => matches(query, slug))
      .map<SourceSuggestion>(([slug, description]) => ({
        key: `slug:${slug}`,
        label: slug,
        insert: slug,
        description,
        kind: "slug",
      }));

    return items.length
      ? { start: lineStart + slugTrigger[1].length, end: caret, items }
      : null;
  }

  const indent = line.length - line.trimStart().length;

  if (indent === 0) {
    // ### -> node header
    const headerTrigger = line.match(/^#{1,3}\s*([A-Za-z]*)$/);
    if (headerTrigger) {
      const query = headerTrigger[1].toLowerCase();
      if (query === "" || "node".includes(query)) {
        return {
          start: lineStart,
          end: caret,
          items: [
            {
              key: "header",
              label: "### node: ",
              insert: "### node: ",
              description: "Start a node block",
              kind: "field",
            },
          ],
        };
      }
      return null;
    }

    // Node field names
    const fieldTrigger = line.match(/^([A-Za-z]*)$/);
    if (fieldTrigger && fieldTrigger[1].length > 0) {
      const query = fieldTrigger[1].toLowerCase();
      const items = FIELD_ITEMS.filter(
        (item) =>
          item.label.toLowerCase().startsWith(query) ||
          item.insert.toLowerCase().startsWith(query)
      ).map<SourceSuggestion>((item) => ({
        ...item,
        key: `field:${item.label}`,
      }));
      return items.length ? { start: lineStart, end: caret, items } : null;
    }
  }

  // After "<-": suggest complete @node.socket references.
  const arrowIndex = line.lastIndexOf("<-");
  if (arrowIndex !== -1) {
    const tail = line.slice(arrowIndex + 2);
    if (/^[\s,@A-Za-z0-9_.,-]*$/.test(tail)) {
      const query = tail.match(/[A-Za-z0-9_-]*$/)?.[0] ?? "";
      const items: SourceSuggestion[] = [];

      for (const node of context.nodes) {
        for (const socket of node.data.outputs) {
          if (matches(query, node.id, node.data.label, socket.id, socket.kind)) {
            items.push({
              key: `ref:${node.id}.${socket.id}`,
              label: `@${node.id}.${socket.id}`,
              insert: `@${node.id}.${socket.id}`,
              description: `${node.data.label} · ${socket.kind}`,
              kind: "node",
            });
          }
        }
      }

      return items.length
        ? { start: caret - query.length, end: caret, items }
        : null;
    }
  }

  return null;
}
