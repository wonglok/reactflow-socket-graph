import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { JsonDbError, normalizeProjectSlug } from "./jsonDatabase";

export type GraphControlAction = "run" | "run_node" | "stop";

export interface GraphControlCommand {
  id: string;
  action: GraphControlAction;
  requestedAt: string;
  source?: string;
  /** Target node id for `run_node` commands. */
  nodeId?: string;
}

export interface GraphControlAck {
  commandId: string;
  action?: GraphControlAction;
  status: "done" | "error";
  message?: string;
  acknowledgedAt: string;
}

export interface GraphControlDocument {
  version: 1;
  project: string;
  updatedAt: string;
  commands: GraphControlCommand[];
  lastAck?: GraphControlAck;
}

export interface GraphControlState {
  project: string;
  /** Oldest unacknowledged command, if any. */
  command: GraphControlCommand | null;
  queued: number;
  lastAck: GraphControlAck | null;
}

const MAX_COMMANDS = 20;
const MAX_MESSAGE = 2000;

function dataRoot(): string {
  return path.resolve(process.env.GRAPH_DATA_DIR?.trim() || "data");
}

function projectFor(raw: string): string {
  const project = normalizeProjectSlug(raw);
  if (!project) {
    throw new JsonDbError("A non-empty project slug is required.");
  }
  return project;
}

function controlFile(project: string): string {
  const root = dataRoot();
  const directory = path.join(root, project, "json");
  const relative = path.relative(root, directory);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new JsonDbError(`Invalid project slug "${project}".`);
  }
  return path.join(directory, "control.json");
}

function emptyDocument(project: string): GraphControlDocument {
  return {
    version: 1,
    project,
    updatedAt: new Date().toISOString(),
    commands: [],
  };
}

function sanitizeAction(value: unknown): GraphControlAction | null {
  return value === "run" || value === "run_node" || value === "stop"
    ? value
    : null;
}

function sanitizeDocument(
  value: unknown,
  project: string
): GraphControlDocument {
  const fallback = emptyDocument(project);
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return fallback;
  }
  const raw = value as Partial<GraphControlDocument>;
  const commands: GraphControlCommand[] = [];
  if (Array.isArray(raw.commands)) {
    for (const entry of raw.commands) {
      if (!entry || typeof entry !== "object") continue;
      const candidate = entry as Partial<GraphControlCommand>;
      const action = sanitizeAction(candidate.action);
      if (
        action &&
        typeof candidate.id === "string" &&
        candidate.id.trim()
      ) {
        commands.push({
          id: candidate.id,
          action,
          requestedAt:
            typeof candidate.requestedAt === "string"
              ? candidate.requestedAt
              : new Date().toISOString(),
          ...(typeof candidate.source === "string"
            ? { source: candidate.source.slice(0, 80) }
            : {}),
          ...(action === "run_node" && typeof candidate.nodeId === "string"
            ? { nodeId: candidate.nodeId.slice(0, 200) }
            : {}),
        });
      }
    }
  }
  const ack = raw.lastAck;
  const lastAck: GraphControlAck | undefined =
    ack &&
    typeof ack === "object" &&
    typeof ack.commandId === "string" &&
    (ack.status === "done" || ack.status === "error")
      ? {
          commandId: ack.commandId,
          ...(sanitizeAction(ack.action)
            ? { action: sanitizeAction(ack.action)! }
            : {}),
          status: ack.status,
          ...(typeof ack.message === "string"
            ? { message: ack.message.slice(0, MAX_MESSAGE) }
            : {}),
          acknowledgedAt:
            typeof ack.acknowledgedAt === "string"
              ? ack.acknowledgedAt
              : new Date().toISOString(),
        }
      : undefined;
  return {
    version: 1,
    project,
    updatedAt:
      typeof raw.updatedAt === "string"
        ? raw.updatedAt
        : new Date().toISOString(),
    commands: commands.slice(-MAX_COMMANDS),
    ...(lastAck ? { lastAck } : {}),
  };
}

async function readDocument(project: string): Promise<GraphControlDocument> {
  const file = controlFile(project);
  try {
    const text = await readFile(file, "utf8");
    return sanitizeDocument(JSON.parse(text) as unknown, project);
  } catch {
    return emptyDocument(project);
  }
}

async function writeDocument(document: GraphControlDocument): Promise<void> {
  const file = controlFile(document.project);
  await mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temp, `${JSON.stringify(document, null, 2)}\n`, "utf8");
  await rename(temp, file);
}

function toState(document: GraphControlDocument): GraphControlState {
  return {
    project: document.project,
    command: document.commands[0] ?? null,
    queued: document.commands.length,
    lastAck: document.lastAck ?? null,
  };
}

export async function getGraphControlState(
  rawProject: string
): Promise<GraphControlState> {
  const project = projectFor(rawProject);
  return toState(await readDocument(project));
}

export async function enqueueGraphControl(
  rawProject: string,
  rawAction: unknown,
  source = "api",
  rawNodeId?: string
): Promise<GraphControlState> {
  const project = projectFor(rawProject);
  const action = sanitizeAction(rawAction);
  if (!action) {
    throw new JsonDbError(
      'Graph control action must be "run", "run_node", or "stop".'
    );
  }
  const nodeId =
    typeof rawNodeId === "string" ? rawNodeId.trim().slice(0, 200) : "";
  if (action === "run_node" && !nodeId) {
    throw new JsonDbError('A "nodeId" is required for run_node.');
  }
  const document = await readDocument(project);
  document.commands = [
    ...document.commands,
    {
      id: `${Date.now().toString(36)}-${Math.random()
        .toString(36)
        .slice(2, 10)}`,
      action,
      requestedAt: new Date().toISOString(),
      source,
      ...(action === "run_node" ? { nodeId } : {}),
    },
  ].slice(-MAX_COMMANDS);
  document.updatedAt = new Date().toISOString();
  await writeDocument(document);
  return toState(document);
}

export async function acknowledgeGraphControl(
  rawProject: string,
  rawCommandId: string,
  rawStatus: unknown,
  rawMessage?: string
): Promise<GraphControlState> {
  const project = projectFor(rawProject);
  const commandId = rawCommandId.trim();
  if (!commandId) {
    throw new JsonDbError("A commandId is required to acknowledge a command.");
  }
  if (rawStatus !== "done" && rawStatus !== "error") {
    throw new JsonDbError('Acknowledgement status must be "done" or "error".');
  }
  const document = await readDocument(project);
  const matched = document.commands.find((item) => item.id === commandId);
  document.commands = document.commands.filter(
    (item) => item.id !== commandId
  );
  const message =
    typeof rawMessage === "string" && rawMessage.trim()
      ? rawMessage.trim().slice(0, MAX_MESSAGE)
      : undefined;
  document.lastAck = {
    commandId,
    ...(matched ? { action: matched.action } : {}),
    status: rawStatus,
    ...(message ? { message } : {}),
    acknowledgedAt: new Date().toISOString(),
  };
  document.updatedAt = document.lastAck.acknowledgedAt;
  await writeDocument(document);
  return toState(document);
}
