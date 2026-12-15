import { defineTool } from "eve/tools";
import { z } from "zod";
import {
  enqueueGraphControl,
  projectFromSessionAuth,
} from "../lib/graphControl";

export default defineTool({
  description:
    "Start executing the current project's graph in the open editor. Use when the user asks to run, start, execute, or retry the graph. The editor runs the manifest currently applied in its source; if you are proposing manifest changes in the same turn, tell the user to Apply the manifest first. Returns as soon as the run is requested, not when it finishes.",
  inputSchema: z.object({}),
  async execute(_input, ctx) {
    const project = projectFromSessionAuth(ctx.session);
    if (!project) {
      throw new Error(
        "Missing project id; cannot request a graph run for this session."
      );
    }
    const command = await enqueueGraphControl(project, "run", "manifest-agent");
    return {
      ok: true,
      action: "run",
      project,
      commandId: command.id,
      requestedAt: command.requestedAt,
      message:
        "Graph run requested. The open editor will start executing the applied manifest.",
    };
  },
});
