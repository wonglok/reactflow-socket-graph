import type {
  GuardrailDefinition,
  NodeHandler,
  ReactFlowGraphManifest,
  RuntimeMemorySnapshot,
  SocketNodeData,
  SocketValues,
} from "../types/graph";
import { askAgent } from "../lib/agentClient";
import { runHarnessNode } from "../lib/harnessClient";
import { DependencyResolver } from "./DependencyResolver";
import { createRuntimeMemory } from "./MemoryStore";
import { SocketTypeSystem } from "./SocketTypeSystem";

export interface RuntimeCallbacks {
  onNodeUpdate?: (nodeId: string, patch: Partial<SocketNodeData>) => void;
  onEdgeUpdate?: (edgeId: string, animated: boolean) => void;
  /** Fires while an edge's guardrail agent is checking a value. */
  onEdgeGuardrailUpdate?: (edgeId: string, running: boolean) => void;
  /** Fires once per execution with the serializable memory stores. */
  onMemorySnapshot?: (snapshot: RuntimeMemorySnapshot) => void;
}

export interface GuardrailCheckRequest {
  guardrail: GuardrailDefinition;
  value: unknown;
  sourceNodeId: string;
  sourceHandle: string;
  targetNodeId: string;
  targetHandle: string;
}

export interface GuardrailVerdict {
  allowed: boolean;
  reason?: string;
  /** Raw text returned by the guardrail agent, for debugging. */
  raw: string;
}

function formatPayload(value: unknown): string {
  if (value === undefined) return "undefined";
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/** Prompt used when an edge's guardrail checks a value in flight. */
export function buildGuardrailPrompt(request: GuardrailCheckRequest): string {
  const { guardrail } = request;
  const lines = [
    'You are a guardrail in a node-graph workflow. A value is about to travel along an edge between two nodes.',
    `Guardrail: ${guardrail.name}${guardrail.label ? ` (${guardrail.label})` : ""}`,
    ...(guardrail.description
      ? [`Purpose: ${guardrail.description}`]
      : []),
    "",
    "Guardrail instructions:",
    guardrail.agent.trim(),
    "",
    `Edge: @${request.sourceNodeId}.output.${request.sourceHandle} -> @${request.targetNodeId}.inputs.${request.targetHandle}`,
    `Value: ${formatPayload(request.value)}`,
    "",
    'Decide whether this value may pass. Reply with exactly one line: "ALLOW" or "BLOCK: <short reason>".',
  ];
  return lines.join("\n");
}

/**
 * Interpret a guardrail reply. Anything that is not an explicit allow is
 * treated as a block, so an unexpected answer fails safe.
 */
export function parseGuardrailVerdict(text: string): GuardrailVerdict {
  const trimmed = text.trim();
  if (/^(?:allow(?:ed)?|pass(?:ed)?|ok|approve(?:d)?)\b/i.test(trimmed)) {
    return { allowed: true, raw: trimmed };
  }

  const blocked = trimmed.match(
    /^(?:block(?:ed)?|deny|denied|reject(?:ed)?|fail(?:ed)?)\b\s*[.:-]?\s*([\s\S]*)$/i
  );
  if (blocked) {
    const reason = blocked[1].trim();
    return {
      allowed: false,
      ...(reason ? { reason } : {}),
      raw: trimmed,
    };
  }

  return {
    allowed: false,
    reason: `Unrecognized guardrail verdict: ${
      trimmed.slice(0, 160) || "(empty reply)"
    }`,
    raw: trimmed,
  };
}

export async function checkGuardrail(
  request: GuardrailCheckRequest,
  signal?: AbortSignal
): Promise<GuardrailVerdict> {
  const response = await askAgent(buildGuardrailPrompt(request), signal);
  return parseGuardrailVerdict(response.text);
}

export class ReactFlowGraphRuntime {
  private handlers = new Map<string, NodeHandler>();
  public readonly typeSystem = new SocketTypeSystem();
  public readonly resolver = new DependencyResolver(this.typeSystem);

  register(handlerType: string, handler: NodeHandler): this {
    this.handlers.set(handlerType, handler);
    return this;
  }

  async execute(
    manifest: ReactFlowGraphManifest,
    callbacks?: RuntimeCallbacks,
    externalSignal?: AbortSignal,
    initialMemory?: RuntimeMemorySnapshot,
    projectId = ""
  ): Promise<Map<string, SocketValues>> {
    const plan = this.resolver.resolve(manifest);
    const guardrailMap = new Map(
      (manifest.guardrails ?? []).map((guardrail) => [
        guardrail.name,
        guardrail,
      ])
    );
    const memory = createRuntimeMemory(manifest.memory, initialMemory);
    const outputsMap = new Map<string, SocketValues>();
    const abortController = new AbortController();

    if (externalSignal) {
      externalSignal.addEventListener("abort", () => abortController.abort(), {
        once: true,
      });
    }

    for (const node of manifest.nodes) {
      callbacks?.onNodeUpdate?.(node.id, {
        status: "idle",
        error: undefined,
        lastOutputs: undefined,
      });
    }
    for (const edge of manifest.edges) {
      callbacks?.onEdgeUpdate?.(edge.id, false);
    }

    try {
      for (const wave of plan.waves) {
        await Promise.all(
          wave.map(async (node) => {
          const { handlerType, config, inputs: inputSockets } = node.data;
          const handler = this.handlers.get(handlerType);
          if (!handler) {
            throw new Error(`No handler registered for "${handlerType}"`);
          }

          callbacks?.onNodeUpdate?.(node.id, { status: "running" });

          const resolvedInputs: SocketValues = {};
          for (const socket of inputSockets) {
            if (socket.multi) {
              resolvedInputs[socket.id] = Array.isArray(socket.defaultValue)
                ? [...socket.defaultValue]
                : [];
            } else if (socket.defaultValue !== undefined) {
              resolvedInputs[socket.id] = socket.defaultValue;
            }
          }

          const wires = plan.wiringByNode.get(node.id) ?? [];

          try {
            for (const wire of wires) {
              callbacks?.onEdgeUpdate?.(wire.edgeId, true);
              const upstream = outputsMap.get(wire.sourceNodeId);
              if (!upstream || !(wire.sourceHandle in upstream)) {
                throw new Error(
                  `Node "${wire.sourceNodeId}" did not emit handle "${wire.sourceHandle}"`
                );
              }

              const value = this.typeSystem.coerce(
                upstream[wire.sourceHandle],
                wire.sourceKind,
                wire.targetKind
              );

              if (wire.guardrail) {
                const guardrail = guardrailMap.get(wire.guardrail);
                if (!guardrail) {
                  throw new Error(
                    `Edge "${wire.edgeId}" references unknown guardrail "${wire.guardrail}"`
                  );
                }

                // An empty guardrail body has nothing to enforce.
                if (guardrail.agent.trim()) {
                  callbacks?.onEdgeGuardrailUpdate?.(wire.edgeId, true);
                  try {
                    let verdict: GuardrailVerdict;
                    try {
                      verdict = await checkGuardrail(
                        {
                          guardrail,
                          value,
                          sourceNodeId: wire.sourceNodeId,
                          sourceHandle: wire.sourceHandle,
                          targetNodeId: node.id,
                          targetHandle: wire.targetHandle,
                        },
                        abortController.signal
                      );
                    } catch (err) {
                      if (abortController.signal.aborted) throw err;
                      throw new Error(
                        `Guardrail "${
                          guardrail.name
                        }" could not run: ${(err as Error).message}`
                      );
                    }

                    if (!verdict.allowed) {
                      throw new Error(
                        `Guardrail "${guardrail.name}" blocked @${wire.sourceNodeId}.${wire.sourceHandle} -> @${node.id}.inputs.${wire.targetHandle}${
                          verdict.reason ? `: ${verdict.reason}` : ""
                        }`
                      );
                    }
                  } finally {
                    callbacks?.onEdgeGuardrailUpdate?.(wire.edgeId, false);
                  }
                }
              }

              if (wire.isMulti) {
                (resolvedInputs[wire.targetHandle] as unknown[]).push(value);
              } else {
                resolvedInputs[wire.targetHandle] = value;
              }
            }

            const result = await handler(resolvedInputs, {
              nodeId: node.id,
              projectId,
              text: node.data.text ?? "",
              config: config ?? {},
              outputs: node.data.outputs,
              memory,
              signal: abortController.signal,
            });
            outputsMap.set(node.id, result ?? {});

            callbacks?.onNodeUpdate?.(node.id, {
              status: "success",
              lastOutputs: result ?? {},
            });
          } catch (err) {
            const message = (err as Error).message;
            callbacks?.onNodeUpdate?.(node.id, {
              status: "error",
              error: message,
            });
            abortController.abort();
            throw new Error(`Node "${node.id}" failed: ${message}`);
          } finally {
            for (const wire of wires) {
              callbacks?.onEdgeUpdate?.(wire.edgeId, false);
            }
          }
          })
        );
      }
    } finally {
      callbacks?.onMemorySnapshot?.(memory.snapshot());
    }

    return outputsMap;
  }
}

export const KNOWN_HANDLER_SLUGS = [
  "start",
  "end",
  "harness",
  "manual-node",
  "input-user",
  "score-profile",
  "score-activity",
  "math-sum",
  "text-template",
] as const;

export function createDefaultRuntime(): ReactFlowGraphRuntime {
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  return new ReactFlowGraphRuntime()
    .register("start", async () => {
      await sleep(120);
      return { trigger: true };
    })
    .register("end", async () => {
      await sleep(300);
      return {};
    })
    .register("harness", async (inputs, ctx) => {
      const inputSection =
        Object.keys(inputs).length > 0
          ? `\n\nInputs:\n${JSON.stringify(inputs, null, 2)}`
          : "";
      const prompt = `${
        ctx.text.trim() || `Complete the "${ctx.nodeId}" step.`
      }${inputSection}`;

      const result = await runHarnessNode(
        {
          project: ctx.projectId,
          prompt,
          nodeId: ctx.nodeId,
        },
        ctx.signal
      );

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
    .register("manual-node", async (inputs, ctx) => {
      await sleep(200);
      const values = Object.values(inputs);
      const passthrough = values.find(
        (value) => typeof value === "string" || typeof value === "number"
      );
      const result: SocketValues = {};
      for (const output of ctx.outputs) {
        result[output.id] =
          passthrough ?? `[manual] ${ctx.nodeId}.${output.id}`;
      }
      return result;
    })
    .register("input-user", async (_, ctx) => {
      await sleep(250);
      return { userId: String(ctx.config.userId ?? "usr_42") };
    })
    .register("score-profile", async (inputs, ctx) => {
      await sleep(450);
      const weight = Number(ctx.config.weight ?? 0.6);
      const bonus = String(inputs.userId).endsWith("42") ? 50 : 30;
      return { points: Math.round(bonus * weight) };
    })
    .register("score-activity", async (_, ctx) => {
      await sleep(600);
      const days = Number(ctx.config.windowDays ?? 30);
      return { points: days * 2 };
    })
    .register("math-sum", async (inputs) => {
      await sleep(300);
      const values = (inputs.values as number[]) ?? [];
      return { total: values.reduce((acc, n) => acc + n, 0) };
    })
    .register("text-template", async (inputs, ctx) => {
      await sleep(250);
      const template = String(ctx.config.template ?? "Score: {{score}}");
      return {
        label: template.replace("{{score}}", String(inputs.score ?? "")),
      };
    });
}
