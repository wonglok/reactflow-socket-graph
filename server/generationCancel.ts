import { execFile } from "node:child_process";
import { readlink } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { loadProjectRuntime, normalizeProjectSlug } from "./jsonDatabase";
import { safeFetch } from "./safeFetch";

const execFileAsync = promisify(execFile);

const DEFAULT_PORT = 8888;
const DEFAULT_KEY_ENVS = ["REMOTE_UNSLOTH_API_KEY", "UNSLOTH_API_KEY"];
// Audio needs the script's generated cancel_id, so music is stopped by
// SIGINTing the local skill process and letting its handler send the cancel.
const CANCEL_KINDS = ["image", "video"] as const;



function parseConfigValue(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('"') || trimmed.startsWith("'")) {
    if (trimmed.startsWith('"')) {
      try {
        const parsed = JSON.parse(trimmed) as unknown;
        if (typeof parsed === "string") return parsed.trim() || undefined;
      } catch {
        // Fall through to simple quote stripping.
      }
    }
    const quote = trimmed[0];
    const end = trimmed.indexOf(quote, 1);
    if (end > 0) return trimmed.slice(1, end).trim() || undefined;
  }
  const commentIndex = trimmed.indexOf(" //");
  const value = commentIndex >= 0 ? trimmed.slice(0, commentIndex) : trimmed;
  return value.trim() || undefined;
}

function configValue(source: string, keys: string[]): string | undefined {
  for (const key of keys) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = source.match(
      new RegExp(`^[ \\t]*${escaped}:[ \\t]*(.+?)[ \\t]*$`, "m")
    );
    if (!match) continue;
    const parsed = parseConfigValue(match[1]);
    if (parsed) return parsed;
  }
  return undefined;
}

function resolveEnvToken(preferredEnv?: string): string | undefined {
  const names = [preferredEnv, ...DEFAULT_KEY_ENVS].filter(
    (name): name is string => Boolean(name && name.trim())
  );
  for (const name of names) {
    const value = process.env[name.trim()];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return undefined;
}

function mcpEndpoint(server: string): string {
  const trimmed = server.trim().replace(/\/+$/, "");
  if (/^https?:\/\//i.test(trimmed)) {
    if (/\/mcp$/i.test(trimmed)) return `${trimmed}/`;
    if (/\/mcp\//i.test(trimmed)) return trimmed;
    return `${trimmed}/mcp/`;
  }
  const hasPort = /:\d+$/.test(trimmed);
  return `http://${trimmed}${hasPort ? "" : `:${DEFAULT_PORT}`}/mcp/`;
}

interface GenerationEndpoint {
  url: string;
  token?: string;
}

function generationEndpoints(source: string | undefined): GenerationEndpoint[] {
  if (!source) return [];
  const primary = configValue(source, ["server", "unslothServer"]);
  const fallback = configValue(source, ["fallbackServer", "unslothFallbackServer"]);
  const primaryKeyEnv = configValue(source, ["apiKeyEnv", "unslothApiKeyEnv"]);
  const fallbackKeyEnv = configValue(source, [
    "fallbackApiKeyEnv",
    "unslothFallbackApiKeyEnv",
  ]);

  const endpoints: GenerationEndpoint[] = [];
  const seen = new Set<string>();
  const add = (server: string | undefined, keyEnv: string | undefined) => {
    if (!server) return;
    let url: string;
    try {
      url = mcpEndpoint(server);
    } catch {
      return;
    }
    if (seen.has(url)) return;
    seen.add(url);
    endpoints.push({ url, token: resolveEnvToken(keyEnv) });
  };
  add(primary, primaryKeyEnv);
  add(fallback, fallbackKeyEnv);
  return endpoints;
}

async function parseMcpResponse(
  response: Response,
  requestId?: number
): Promise<unknown> {
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`MCP HTTP ${response.status}`);
  }
  if (!text.trim()) return null;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("text/event-stream")) {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return null;
    }
  }

  let matched: unknown = null;
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith("data:")) continue;
    const data = line.slice(5).trim();
    if (!data) continue;
    try {
      const message = JSON.parse(data) as { id?: number };
      if (requestId !== undefined && message.id === requestId) matched = message;
    } catch {
      // Ignore malformed stream lines.
    }
  }
  return matched;
}

class McpClient {
  private sessionId: string | null = null;
  private nextId = 1;

  constructor(
    private readonly url: string,
    private readonly token?: string
  ) {}

  private headers(): Record<string, string> {
    return {
      ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2025-06-18",
      ...(this.sessionId ? { "Mcp-Session-Id": this.sessionId } : {}),
    };
  }

  private async request(
    method: string,
    params?: Record<string, unknown>,
    timeoutMs = 6000
  ): Promise<unknown> {
    const id = method.startsWith("notifications/") ? undefined : this.nextId++;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await safeFetch(this.url, {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify({
          jsonrpc: "2.0",
          method,
          ...(id !== undefined ? { id } : {}),
          ...(params !== undefined ? { params } : {}),
        }),
        signal: controller.signal,
      });
      const session = response.headers.get("mcp-session-id");
      if (session) this.sessionId = session;
      return await parseMcpResponse(response, id);
    } catch (error) {
      const message =
        error instanceof Error && error.message
          ? error.message
          : String(error ?? "MCP request failed");
      throw new Error(`MCP request "${method}" failed: ${message}`, {
        cause: error,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  async initialize(): Promise<void> {
    await this.request("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "graph-idea-cancel", version: "1.0.0" },
    });
    await this.request("notifications/initialized");
  }

  async callTool(
    name: string,
    args: Record<string, unknown>
  ): Promise<unknown> {
    return this.request("tools/call", { name, arguments: args });
  }
}

export interface GenerationCancelReport {
  endpoints: number;
  cancelled: string[];
  errors: string[];
}

/** Ask each configured Unsloth Studio to stop active image/video/audio work. */
export async function cancelProjectGenerations(
  rawProject: string
): Promise<GenerationCancelReport> {
  const project = normalizeProjectSlug(rawProject);
  if (!project) return { endpoints: 0, cancelled: [], errors: [] };

  let source: string | undefined;
  try {
    source = (await loadProjectRuntime(project)).source;
  } catch {
    source = undefined;
  }
  const endpoints = generationEndpoints(source);
  const report: GenerationCancelReport = {
    endpoints: endpoints.length,
    cancelled: [],
    errors: [],
  };

  await Promise.allSettled(
    endpoints.map(async (endpoint) => {
      try {
        const client = new McpClient(endpoint.url, endpoint.token);
        await client.initialize();
        for (const kind of CANCEL_KINDS) {
          try {
            await client.callTool("cancel", { kind });
            report.cancelled.push(`${kind}@${endpoint.url}`);
          } catch (error) {
            report.errors.push(
              `${kind}: ${(error as Error).message || "cancel failed"}`
            );
          }
        }
      } catch (error) {
        report.errors.push(
          `${endpoint.url}: ${(error as Error).message || "unreachable"}`
        );
      }
    })
  );

  return report;
}

interface RunningProcess {
  pid: number;
  ppid: number;
  command: string;
}

function isPathInside(child: string, parent: string): boolean {
  const relative = path.relative(parent, child);
  return (
    relative === "" ||
    (!relative.startsWith("..") && !path.isAbsolute(relative))
  );
}

async function listProcesses(): Promise<RunningProcess[]> {
  let psOutput: string;
  try {
    const { stdout } = await execFileAsync(
      "ps",
      ["-axo", "pid=,ppid=,command="],
      { maxBuffer: 4 * 1024 * 1024 }
    );
    psOutput = stdout;
  } catch {
    return [];
  }

  const processes: RunningProcess[] = [];
  for (const line of psOutput.split(/\r?\n/)) {
    const match = line.match(/^\s*(\d+)\s+(\d+)\s+(.+)$/);
    if (!match) continue;
    const pid = Number(match[1]);
    const ppid = Number(match[2]);
    const command = match[3];
    if (!Number.isInteger(pid) || pid <= 0) continue;
    processes.push({ pid, ppid: Number.isInteger(ppid) ? ppid : 0, command });
  }
  return processes;
}

/** Resolve working directories in one pass on macOS and per-pid on Linux. */
async function workingDirectories(pids: number[]): Promise<Map<number, string>> {
  const cwds = new Map<number, string>();
  if (pids.length === 0) return cwds;
  const pidSet = new Set(pids);

  if (process.platform === "linux") {
    await Promise.all(
      pids.map(async (pid) => {
        try {
          cwds.set(pid, await readlink(`/proc/${pid}/cwd`));
        } catch {
          // Process exited or is not readable.
        }
      })
    );
    return cwds;
  }

  try {
    const { stdout } = await execFileAsync(
      "lsof",
      ["-a", "-d", "cwd", "-Fn"],
      { maxBuffer: 8 * 1024 * 1024 }
    );
    let currentPid: number | null = null;
    for (const line of stdout.split(/\r?\n/)) {
      if (line.startsWith("p")) {
        const pid = Number(line.slice(1));
        currentPid =
          Number.isInteger(pid) && pidSet.has(pid) ? pid : null;
      } else if (line.startsWith("n") && currentPid !== null) {
        cwds.set(currentPid, line.slice(1));
      }
    }
  } catch {
    // Fall back to per-pid lsof below for any missing entries.
  }

  const missing = pids.filter((pid) => !cwds.has(pid));
  await Promise.all(
    missing.slice(0, 40).map(async (pid) => {
      try {
        const { stdout } = await execFileAsync(
          "lsof",
          ["-a", "-p", String(pid), "-d", "cwd", "-Fn"],
          { maxBuffer: 256 * 1024 }
        );
        const line = stdout
          .split(/\r?\n/)
          .find((candidate) => candidate.startsWith("n"));
        if (line) cwds.set(pid, line.slice(1));
      } catch {
        // Process exited or lsof could not inspect it.
      }
    })
  );
  return cwds;
}

function projectWorkspaceRoot(project: string): string {
  return path.resolve(
    process.env.GRAPH_DATA_DIR?.trim() || "data",
    project,
    "workspace"
  );
}

function protectedProcessIds(processes: RunningProcess[]): Set<number> {
  const byPid = new Map(processes.map((entry) => [entry.pid, entry]));
  const protectedIds = new Set<number>([1]);
  let pid = process.pid;
  for (let depth = 0; depth < 64 && pid > 1; depth++) {
    protectedIds.add(pid);
    const parent = byPid.get(pid)?.ppid;
    if (!parent || parent === pid) break;
    pid = parent;
  }
  return protectedIds;
}

function commandRunsWorkspaceScript(command: string, workspace: string): boolean {
  if (!command.includes(workspace)) return false;
  // Absolute script/executable inside the workspace, e.g.
  //   node /.../data/<project>/workspace/skills/image-flux-ai/execution-code.ts
  const escapedWorkspace = workspace.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const absoluteScript = new RegExp(
    `${escapedWorkspace}[^\\s"'\\\\]+\\.(?:ts|tsx|js|mjs|cjs|py|sh)\\b`
  );
  if (absoluteScript.test(command)) return true;
  // Shell wrappers that cd/use a skill directory and run a skill script.
  return (
    /(?:image-flux-ai|video-ltx2\.5|music-minimax-music)/.test(command) &&
    /skills[\\/]/.test(command) &&
    /\.(?:ts|tsx|js|mjs|cjs|py|sh)\b/.test(command)
  );
}

/**
 * Every live process running inside the project workspace (or running a script
 * from it). This includes image/video/music skill CLIs, tools spawned by node
 * agents, and orphaned generators from an interrupted Eve session.
 */
async function projectProcessIds(project: string): Promise<number[]> {
  const workspace = projectWorkspaceRoot(project);
  const processes = await listProcesses();
  if (processes.length === 0) return [];
  const protectedIds = protectedProcessIds(processes);

  const candidates = processes.filter((entry) => {
    if (entry.pid <= 1 || protectedIds.has(entry.pid)) return false;
    return true;
  });
  const cwds = await workingDirectories(candidates.map((entry) => entry.pid));
  const targets: number[] = [];

  for (const entry of candidates) {
    const cwd = cwds.get(entry.pid);
    const inWorkspaceCwd = cwd
      ? isPathInside(path.resolve(cwd), workspace)
      : false;
    if (
      inWorkspaceCwd ||
      commandRunsWorkspaceScript(entry.command, workspace)
    ) {
      targets.push(entry.pid);
    }
  }
  return targets;
}

export function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

export function signalProcesses(
  pids: number[],
  signal: NodeJS.Signals
): number[] {
  const signaled: number[] = [];
  for (const pid of pids) {
    try {
      process.kill(pid, signal);
      signaled.push(pid);
    } catch {
      // The process already exited.
    }
  }
  return signaled;
}

/**
 * Send SIGINT to every process working in the project workspace so skill
 * cancel handlers (music/video) can send job-specific cancels before exit.
 */
export async function interruptProjectGenerationProcesses(
  rawProject: string
): Promise<{ interrupted: number; pids: number[] }> {
  const project = normalizeProjectSlug(rawProject);
  if (!project) return { interrupted: 0, pids: [] };
  const targets = await projectProcessIds(project);
  const pids = signalProcesses(targets, "SIGINT");
  return { interrupted: pids.length, pids };
}

/**
 * Re-scan the workspace and force-stop anything still running there. Used
 * after SIGINT/session cancellation as a final guarantee that generation
 * processes do not survive Pause or Stop.
 */
export async function terminateProjectGenerationProcesses(
  rawProject: string,
  signal: NodeJS.Signals = "SIGTERM"
): Promise<{ terminated: number; pids: number[] }> {
  const project = normalizeProjectSlug(rawProject);
  if (!project) return { terminated: 0, pids: [] };
  const targets = await projectProcessIds(project);
  const pids = signalProcesses(targets, signal);
  return { terminated: pids.length, pids };
}
