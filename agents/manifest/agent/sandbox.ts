import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineSandbox } from "eve/sandbox";
import { HostSandbox } from "eve/sandbox/host";

const PROJECT_PATTERN = /^[a-z0-9][a-z0-9_-]*$/i;
const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));

/**
 * Locate the Graph Idea app root. Eve runs workspace members with their own
 * directory as cwd (`agents/<name>`), so `process.cwd()` is not the app root.
 * Walk up from this module and from cwd until a directory containing both
 * `package.json` and `data/` is found.
 */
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
function projectFromAuth(session: {
  auth: {
    current: { attributes: Readonly<Record<string, string | readonly string[]>> } | null;
    initiator: { attributes: Readonly<Record<string, string | readonly string[]>> } | null;
  };
}): string | undefined {
  const attributes =
    session.auth.current?.attributes ?? session.auth.initiator?.attributes;
  const project = attributes?.project;
  if (typeof project !== "string") return undefined;
  return PROJECT_PATTERN.test(project) ? project : undefined;
}

export const environment = HostSandbox.environment();

/**
 * Open the host directory `data/<project-slug>/workspace` as the agent's
 * workspace root. HostSandbox runs commands directly on the host (no container
 * or VM isolation), which is what lets the agent edit the real project files.
 * Every node and both agents resolve the same directory for a given project.
 */
export default defineSandbox(async ({ session }) => {
  const project = projectFromAuth(session);
  if (!project) {
    throw new Error(
      "Missing or invalid x-eve-project header; refusing to open a sandbox."
    );
  }

  const workspace = path.resolve(
    findProjectRoot(),
    "data",
    project,
    "workspace"
  );
  await mkdir(workspace, { recursive: true });

  return environment.open({
    cwd: workspace,
    env: { ...process.env, GRAPH_PROJECT_ROOT: workspace },
  });
});
