import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  type EdgeProps,
} from "@xyflow/react";
import { Loader2, ShieldCheck } from "lucide-react";
import type { GraphEdge } from "../types/graph";

/**
 * Edge with a guardrail badge. While the guardrail agent is checking the value
 * in flight, the badge switches to a spinner + "checking" and the path turns
 * orange/dashed.
 */
export function GuardrailEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style,
  markerEnd,
  data,
}: EdgeProps<GraphEdge>) {
  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  const name = data?.guardrail;
  const running = Boolean(data?.guardrailRunning);

  if (!name) {
    return (
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        style={style}
      />
    );
  }

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        style={{
          ...style,
          stroke: running ? "#f97316" : style?.stroke ?? "#fb923c",
          strokeWidth: running ? 2.4 : style?.strokeWidth ?? 1.6,
          ...(running
            ? {
                strokeDasharray: "7 5",
                animation: "dashdraw 0.9s linear infinite",
              }
            : {}),
        }}
      />
      <EdgeLabelRenderer>
        <div
          style={{
            transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
          }}
          className="pointer-events-none absolute z-10"
        >
          <div
            title={`Guardrail: ${name}${running ? " (checking)" : ""}`}
            className={`flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-semibold shadow-lg ring-2 ring-white transition-colors ${
              running
                ? "border-orange-400 bg-orange-100 text-orange-800 shadow-orange-500/25"
                : "border-orange-300 bg-white text-orange-800 shadow-slate-900/10"
            }`}
          >
            {running ? (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
            ) : (
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-orange-600" />
            )}
            <span>
              <span className="font-medium text-orange-500">guardrail:</span>{" "}
              {name}
            </span>
            {running && (
              <span className="font-semibold text-orange-600">
                · checking
              </span>
            )}
          </div>
        </div>
      </EdgeLabelRenderer>
    </>
  );
}
