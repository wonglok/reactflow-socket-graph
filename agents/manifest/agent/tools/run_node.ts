import { defineTool } from "eve/tools";
import { z } from "zod";
import {
  enqueueGraphControl,
  projectFromSessionAuth,
} from "../lib/graphControl";

export default defineTool({
  description:
    "Run one specific node in the current project's applied graph in the open editor. Use when the user asks to run, start, execute, or retry a particular node (by node id). The node runs alone using saved outputs from its upstream nodes; those upstream nodes must have run before, otherwise the node fails. Do not use for running the whole graph (use run_graph). If you are proposing manifest changes in the same turn, tell the user to Apply the manifest first. Returns as soon as the run is requested, not when it finishes.",
  inputSchema: z.object({
    nodeId: z
      .string()
      .trim()
      .min(1)
      .describe(
        "The node id exactly as declared in the manifest, e.g. 'start' or 'promotion_sheet'."
      ),
  }),
  async execute(input, ctx) {
    const project = projectFromSessionAuth(ctx.session);
    if (!project) {
      throw new Error(
        "Missing project id; cannot request a node run for this session."
      );
    }
    const command = await enqueueGraphControl(
      project,
      "run_node",
      "manifest-agent",
      input.nodeId
    );
    return {
      ok: true,
      action: "run_node",
      project,
      nodeId: input.nodeId,
      commandId: command.id,
      requestedAt: command.requestedAt,
      message: `Node "${input.nodeId}" run requested. The open editor will execute that node using saved upstream outputs.`,
    };
  },
});
