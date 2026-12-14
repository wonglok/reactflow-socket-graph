import { mkdir } from "node:fs/promises";
import path from "node:path";
import { defineSandbox } from "eve/sandbox";
import { HostSandbox } from "eve/sandbox/host";

const PROJECT_PATTERN = /^[a-z0-9][a-z0-9_-]*$/i;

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
 */
export default defineSandbox(async ({ session }) => {
  const project = projectFromAuth(session);
  if (!project) {
    throw new Error(
      "Missing or invalid x-eve-project header; refusing to open a sandbox."
    );
  }

  const root = process.env.GRAPH_PROJECT_ROOT?.trim() || process.cwd();
  const workspace = path.resolve(root, "data", project, "workspace");
  await mkdir(workspace, { recursive: true });

  return environment.open({ cwd: workspace });
});
