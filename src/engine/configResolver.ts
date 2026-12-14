import type { GraphNode, ReactFlowGraphManifest } from "../types/graph";

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Resolve a single node's effective config.
 *
 * Top-level config is inherited by every node, including nested sub-config
 * objects (e.g. `segment_plan.buildDir`). A nested group named after a node
 * is also flattened into that node's top-level keys so `config.buildDir`
 * works, while `config.segment_plan.buildDir` remains available. Legacy flat
 * `<nodeId>.<key>` entries are still accepted. The node's own `localConfig`
 * overrides everything.
 */
export function resolveConfigForNode(
  manifestConfig: Record<string, unknown> | undefined,
  nodeIds: Iterable<string>,
  nodeId: string,
  localConfig?: Record<string, unknown>
): Record<string, unknown> {
  const ids = new Set(nodeIds);
  const effective: Record<string, unknown> = {};
  const groups = new Map<string, Record<string, unknown>>();

  const registerGroupKey = (owner: string, key: string, value: unknown) => {
    const group = groups.get(owner) ?? {};
    group[key] = value;
    groups.set(owner, group);
  };

  for (const [key, value] of Object.entries(manifestConfig ?? {})) {
    const dot = key.indexOf(".");
    if (dot !== -1 && ids.has(key.slice(0, dot))) {
      // Legacy flat node-scoped key: "<nodeId>.<key>".
      registerGroupKey(key.slice(0, dot), key.slice(dot + 1), value);
      continue;
    }
    if (ids.has(key) && isPlainRecord(value)) {
      // Nested sub-config named after a node: keep the nested path and flatten
      // its entries for that node below.
      for (const [childKey, childValue] of Object.entries(value)) {
        registerGroupKey(key, childKey, childValue);
      }
      effective[key] = value;
      continue;
    }
    effective[key] = value;
  }

  // Make legacy dotted groups available as nested paths for every node too.
  for (const [owner, group] of groups) {
    effective[owner] = group;
  }

  if (groups.has(nodeId)) {
    Object.assign(effective, groups.get(nodeId));
  }

  return { ...effective, ...(localConfig ?? {}) };
}

/** Resolve a node's effective config from the manifest. */
export function resolveNodeConfig(
  manifest: ReactFlowGraphManifest,
  node: GraphNode
): Record<string, unknown> {
  return resolveConfigForNode(
    manifest.config,
    manifest.nodes.map((candidate) => candidate.id),
    node.id,
    node.data.config
  );
}

const CONFIG_TOKEN =
  /@config\.([A-Za-z_][A-Za-z0-9_-]*(?:\.[A-Za-z_][A-Za-z0-9_-]*)*)/g;

function lookupConfig(
  config: Record<string, unknown>,
  path: string
): { found: boolean; value?: unknown } {
  // Exact key first: top-level config keys may themselves contain dots.
  if (Object.prototype.hasOwnProperty.call(config, path)) {
    return { found: true, value: config[path] };
  }

  let current: unknown = config;
  for (const segment of path.split(".")) {
    if (
      current === null ||
      typeof current !== "object" ||
      Array.isArray(current) ||
      !Object.prototype.hasOwnProperty.call(current, segment)
    ) {
      return { found: false };
    }
    current = (current as Record<string, unknown>)[segment];
  }
  return { found: true, value: current };
}

function formatInlineValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (value === undefined) return "undefined";
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/**
 * Replace `@config.<key>` tokens in agent instructions with the resolved
 * config value. Unknown keys are left untouched so the agent can still see
 * the reference.
 */
export function resolveConfigTokens(
  text: string,
  config: Record<string, unknown>
): string {
  if (!text.includes("@config.")) return text;
  return text.replace(CONFIG_TOKEN, (token, path: string) => {
    const resolved = lookupConfig(config, path);
    return resolved.found ? formatInlineValue(resolved.value) : token;
  });
}
