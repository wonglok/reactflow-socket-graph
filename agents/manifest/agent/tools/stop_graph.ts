import { defineTool } from "eve/tools";
import { z } from "zod";
import {
  enqueueGraphControl,
  projectFromSessionAuth,
} from "../lib/graphControl";

export default defineTool({
  description:
    "Stop the graph run currently executing in the open editor. Use when the user asks to stop, cancel, or abort the running graph. Safe to call when no run is active. Returns as soon as the stop is requested.",
  inputSchema: z.object({}),
  async execute(_input, ctx) {
    const project = projectFromSessionAuth(ctx.session);
    if (!project) {
      throw new Error(
        "Missing project id; cannot request a graph stop for this session."
      );
    }
    const command = await enqueueGraphControl(
      project,
      "stop",
      "manifest-agent"
    );
    return {
      ok: true,
      action: "stop",
      project,
      commandId: command.id,
      requestedAt: command.requestedAt,
      message: "Graph stop requested. The open editor will abort the run.",
    };
  },
});
