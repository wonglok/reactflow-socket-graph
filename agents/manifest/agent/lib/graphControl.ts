import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PROJECT_PATTERN = /^[a-z0-9][a-z0-9_-]*$/i;
const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const MAX_COMMANDS = 20;

export type GraphControlAction = "run" | "run_node" | "stop";

interface GraphControlCommand {
  id: string;
  action: GraphControlAction;
  requestedAt: string;
  source?: string;
  /** Target node id for `run_node` commands. */
  nodeId?: string;
}

interface GraphControlDocument {
  version: 1;
  project: string;
  updatedAt: string;
  commands: GraphControlCommand[];
  lastAck?: {
    commandId: string;
    action?: GraphControlAction;
    status: "done" | "error";
    message?: string;
    acknowledgedAt: string;
  };
}

/** Locate the Graph Idea app root (same walk-up logic as sandbox.ts). */
function findProjectRoot(): string {
  const configured = process.env.GRAPH_PROJECT_ROOT?.trim();
  if (configured) return path.resolve(configured);

  for (const start of [MODULE_DIR, process.cwd()]) {
    let directory = path.resolve(start);
    while (true) {
      if (
        existsSync(path.join(directory, "package.json")) &&
        existsSync(path.join(directory, "data"))
      ) {
        return directory;
      }
      const parent = path.dirname(directory);
      if (parent === directory) break;
      directory = parent;
    }
  }

  return process.cwd();
}

/**
 * The project slug arrives on the `x-eve-project` header and is exposed as an
 * auth attribute by `agent/channels/eve.ts`.
 */
export function projectFromSessionAuth(session: {
  auth: {
    current: {
      attributes: Readonly<Record<string, string | readonly string[]>>;
    } | null;
    initiator: {
      attributes: Readonly<Record<string, string | readonly string[]>>;
    } | null;
  };
}): string | undefined {
  const attributes =
    session.auth.current?.attributes ?? session.auth.initiator?.attributes;
  const project = attributes?.project;
  if (typeof project !== "string") return undefined;
  return PROJECT_PATTERN.test(project) ? project : undefined;
}

function normalizeProjectSlug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function controlFile(project: string): string {
  return path.join(findProjectRoot(), "data", project, "json", "control.json");
}

async function readDocument(project: string): Promise<GraphControlDocument> {
  const file = controlFile(project);
  try {
    const parsed = JSON.parse(
      await readFile(file, "utf8")
    ) as Partial<GraphControlDocument>;
    return {
      version: 1,
      project,
      updatedAt:
        typeof parsed.updatedAt === "string"
          ? parsed.updatedAt
          : new Date().toISOString(),
      commands: Array.isArray(parsed.commands)
        ? parsed.commands
            .filter(
              (item): item is GraphControlCommand =>
                Boolean(
                  item &&
                    typeof item === "object" &&
                    typeof item.id === "string" &&
                    (item.action === "run" ||
                      item.action === "run_node" ||
                      item.action === "stop")
                )
            )
            .map((item) => ({
              ...item,
              ...(item.action === "run_node" && typeof item.nodeId === "string"
                ? { nodeId: item.nodeId.slice(0, 200) }
                : {}),
            }))
        : [],
      ...(parsed.lastAck && typeof parsed.lastAck === "object"
        ? { lastAck: parsed.lastAck }
        : {}),
    };
  } catch {
    return {
      version: 1,
      project,
      updatedAt: new Date().toISOString(),
      commands: [],
    };
  }
}

async function writeDocument(document: GraphControlDocument): Promise<void> {
  const file = controlFile(document.project);
  await mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temp, `${JSON.stringify(document, null, 2)}\n`, "utf8");
  await rename(temp, file);
}

/** Queue a run/run_node/stop command that the open editor polls and executes. */
export async function enqueueGraphControl(
  rawProject: string,
  action: GraphControlAction,
  source = "manifest-agent",
  rawNodeId?: string
): Promise<GraphControlCommand> {
  const project = normalizeProjectSlug(rawProject);
  if (!project) {
    throw new Error("A valid project id is required.");
  }
  const nodeId =
    typeof rawNodeId === "string" ? rawNodeId.trim().slice(0, 200) : "";
  if (action === "run_node" && !nodeId) {
    throw new Error("A nodeId is required to run a specific node.");
  }
  const document = await readDocument(project);
  const command: GraphControlCommand = {
    id: `${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 10)}`,
    action,
    requestedAt: new Date().toISOString(),
    source,
    ...(action === "run_node" ? { nodeId } : {}),
  };
  document.commands = [...document.commands, command].slice(-MAX_COMMANDS);
  document.updatedAt = command.requestedAt;
  await writeDocument(document);
  return command;
}
