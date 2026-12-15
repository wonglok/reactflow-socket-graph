import {
  ReactFlowGraphRuntime,
  buildGuardrailPrompt,
  parseGuardrailVerdict,
} from "../src/engine/GraphRuntime";
import { resolveConfigTokens } from "../src/engine/configResolver";
import {
  buildNodeAgentPrompt,
  parseNodeAgentOutput,
} from "../src/engine/NodeAgent";
import type { SocketValues } from "../src/types/graph";
import { runGraphAgent } from "./agent";

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true }
    );
  });
}

/** Runtime registered with server-side Eve executors (no browser fetch). */
export function createServerGraphRuntime(baseUrl?: string): ReactFlowGraphRuntime {
  return new ReactFlowGraphRuntime({
    checkGuardrail: async (request, signal, projectId) => {
      const response = await runGraphAgent(buildGuardrailPrompt(request), {
        mode: "assistant",
        signal,
        ...(projectId ? { projectId } : {}),
        ...(baseUrl ? { baseUrl } : {}),
      });
      return parseGuardrailVerdict(response.text);
    },
  })
    .register("start", async (_inputs, ctx) => {
      await sleep(120, ctx.signal);
      return { trigger: true };
    })
    .register("end", async (_inputs, ctx) => {
      await sleep(300, ctx.signal);
      return {};
    })
    .register("harness", async (inputs, ctx) => {
      const configSection =
        Object.keys(ctx.config).length > 0
          ? `\n\nConfig:\n${JSON.stringify(ctx.config, null, 2)}`
          : "";
      const inputSection =
        Object.keys(inputs).length > 0
          ? `\n\nInputs:\n${JSON.stringify(inputs, null, 2)}`
          : "";
      const instructions = resolveConfigTokens(
        ctx.text.trim() || `Complete the "${ctx.nodeId}" step.`,
        ctx.config
      );
      const prompt = `${instructions}${configSection}${inputSection}`;

      const result = await runGraphAgent(prompt, {
        mode: "harness",
        projectId: ctx.projectId,
        signal: ctx.signal,
        ...(baseUrl ? { baseUrl } : {}),
        ...(ctx.onProgress
          ? { onProgress: (progress) => ctx.onProgress?.(progress) }
          : {}),
      });

      const values: SocketValues = {};
      if (ctx.outputs.length === 0) {
        values.result = result.text;
      } else {
        for (const output of ctx.outputs) {
          values[output.id] = result.text;
        }
      }
      return values;
    })
    .register("agent", async (inputs, ctx) => {
      const prompt = buildNodeAgentPrompt({
        nodeId: ctx.nodeId,
        label: ctx.label,
        instructions: ctx.text,
        config: ctx.config,
        inputs,
        outputs: ctx.outputs,
      });
      const response = await runGraphAgent(prompt, {
        mode: "node",
        projectId: ctx.projectId,
        signal: ctx.signal,
        ...(baseUrl ? { baseUrl } : {}),
        ...(ctx.onProgress
          ? { onProgress: (progress) => ctx.onProgress?.(progress) }
          : {}),
      });
      return parseNodeAgentOutput(response.text, ctx.outputs);
    });
}
