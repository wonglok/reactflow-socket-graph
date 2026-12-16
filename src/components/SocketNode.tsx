import React, { useEffect, useRef } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { MessageSquare, Play, Volume2, Zap } from "lucide-react";
import type { GraphNode, SocketDefinition } from "../types/graph";
import { useGraphStore } from "../store/useGraphStore";
import { useNodeChatStore } from "../store/useNodeChatStore";
import { resolveConfigForNode } from "../engine/configResolver";
import { TextNodeEditor } from "./TextNodeEditor";

const KIND_STYLES: Record<string, { dot: string; badge: string }> = {
  string: {
    dot: "!bg-emerald-500 !border-white",
    badge: "text-emerald-700 bg-emerald-50 border-emerald-200",
  },
  number: {
    dot: "!bg-sky-500 !border-white",
    badge: "text-sky-700 bg-sky-50 border-sky-200",
  },
  boolean: {
    dot: "!bg-amber-500 !border-white",
    badge: "text-amber-700 bg-amber-50 border-amber-200",
  },
  json: {
    dot: "!bg-violet-500 !border-white",
    badge: "text-violet-700 bg-violet-50 border-violet-200",
  },
  any: {
    dot: "!bg-slate-400 !border-white",
    badge: "text-slate-600 bg-slate-100 border-slate-200",
  },
};

function defaultText(inputs: SocketDefinition[]) {
  const refs = inputs.map((socket) => `@input.${socket.id}`).join(" ");
  return refs ? `${refs} -> @output` : "@output";
}

export function SocketNode({ id, data, selected }: NodeProps<GraphNode>) {
  const updateNodeLogic = useGraphStore((state) => state.updateNodeLogic);
  const nodes = useGraphStore((state) => state.nodes);
  const globalConfig = useGraphStore((state) => state.globalConfig);
  const runGraph = useGraphStore((state) => state.runGraph);
  const runNode = useGraphStore((state) => state.runNode);
  const runNodeCascade = useGraphStore((state) => state.runNodeCascade);
  const isRunning = useGraphStore((state) => state.isRunning);
  const openNodeChat = useNodeChatStore((state) => state.openNodeChat);

  const text = data.text ?? "";
  const isStart = data.handlerType === "start";
  const isEnd = data.handlerType === "end";
  const ended = isEnd && data.status === "success";
  const thinkingTokens = data.thinkingTokens ?? 0;
  const outputTokens = data.outputTokens ?? 0;
  const streamText = [
    data.thinkingText ? `Thinking: ${data.thinkingText}` : "",
    data.outputText ? `Output: ${data.outputText}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  // Streaming text is shown while the node is active; idle and completed
  // nodes keep the placeholder so their height stays stable for auto-layout.
  const displayedStreamText =
    data.status === "success" ? "" : streamText;
  const streamPlaceholder =
    data.status === "running"
      ? "Waiting for thinking/output..."
      : data.status === "success"
        ? isStart || isEnd
          ? "Completed."
          : "Completed — no streamed thinking/output."
        : data.status === "error"
          ? "Failed — no streamed thinking/output."
          : data.status === "paused"
            ? "Paused — no streamed thinking/output."
            : data.status === "cancelled"
              ? "Stopped — no streamed thinking/output."
              : "Not started yet.";
  const streamRef = useRef<HTMLTextAreaElement | null>(null);
  const streamScrollFrame = useRef<number | null>(null);

  useEffect(() => {
    const element = streamRef.current;
    if (!element) return;

    if (streamScrollFrame.current !== null) {
      cancelAnimationFrame(streamScrollFrame.current);
      streamScrollFrame.current = null;
    }

    if (!displayedStreamText) {
      element.scrollTop = 0;
      return;
    }

    const startTop = element.scrollTop;
    const targetTop = Math.max(0, element.scrollHeight - element.clientHeight);
    if (targetTop <= startTop + 0.5) return;

    // Native smooth scrolling finishes in roughly 350ms; slow it to 0.3x
    // speed with a custom animation.
    const duration = 1200;
    const startedAt = performance.now();

    const step = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      element.scrollTop = startTop + (targetTop - startTop) * eased;
      if (progress < 1) {
        streamScrollFrame.current = requestAnimationFrame(step);
      } else {
        streamScrollFrame.current = null;
      }
    };

    streamScrollFrame.current = requestAnimationFrame(step);

    return () => {
      if (streamScrollFrame.current !== null) {
        cancelAnimationFrame(streamScrollFrame.current);
        streamScrollFrame.current = null;
      }
    };
  }, [displayedStreamText, data.status]);

  const nodeSuggestions = nodes
    .filter((node) => node.id !== id)
    .map((node) => ({
      id: node.id,
      label: node.data.label,
      handlerType: node.data.handlerType,
    }));

  const statusRing =
    data.status === "running"
      ? "border-sky-400 shadow-[0_0_0_3px_rgba(14,165,233,0.16)]"
      : data.status === "success"
        ? "border-emerald-300"
        : data.status === "error"
          ? "border-rose-400 shadow-[0_0_0_3px_rgba(244,63,94,0.12)]"
          : data.status === "cancelled"
            ? "border-amber-300"
            : data.status === "paused"
              ? "border-amber-300"
              : selected
                ? "border-indigo-400 shadow-[0_0_0_3px_rgba(99,102,241,0.14)]"
                : "border-slate-200";

  return (
    <div
      className={`w-[320px] rounded-xl border-2 bg-white text-slate-900 shadow-[0_8px_30px_rgba(15,23,42,0.10)] transition-all ${statusRing}`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3.5 py-2">
        <div className="min-w-0">
          <div className="truncate text-xs font-semibold tracking-wide text-slate-900">
            {data.label}
          </div>
          <div className="truncate font-mono text-[10px] text-slate-400">
            {isStart
              ? "run trigger"
              : isEnd
                ? "run sink"
                : data.handlerType}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <StatusPill status={data.status} />
        </div>
      </div>

      <div className="flex justify-between pt-2">

        <div className="flex gap-1.5 px-2">
        </div>
        <div className="flex gap-1.5 px-2">
          {!isStart && !isEnd && (
            <>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  openNodeChat(id);
                }}
                title={`Chat with the "${data.label}" node`}
                className="nodrag nopan flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700 transition hover:bg-amber-100"
              >
                <MessageSquare className="h-2.5 w-2.5" />
                Chat
              </button>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  void runNode(id);
                }}
                disabled={isRunning}
                title={`Run only the "${data.label}" node using saved upstream outputs`}
                className="nodrag nopan flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700 transition hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Play className="h-2.5 w-2.5 fill-current" />
                {data.status === "running" ? "Running..." : "Run This"}
              </button>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  void runNodeCascade(id);
                }}
                disabled={isRunning}
                title={`Run the "${data.label}" node and all downstream nodes in cascade`}
                className="nodrag nopan flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Zap className="h-2.5 w-2.5 fill-current" />
                Run Cascade
              </button>
            </>
          )}
        </div>
      </div>



      {/* Editable text body, or a run control for start/end nodes */}
      {isStart || isEnd ? (
        <div className="px-3.5 py-3">
          <p className="text-[11px] leading-relaxed text-slate-500">
            {isStart
              ? "Every run begins here. Start once to execute the whole graph."
              : ended
                ? "The graph completed successfully."
                : "Every run finishes here and plays a chime."}
          </p>

          {isStart ? (
            <button
              type="button"
              onClick={runGraph}
              disabled={isRunning}
              className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white shadow-md shadow-emerald-600/20 transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              {isRunning ? "Running..." : "Start"}
            </button>
          ) : (
            <div
              className={`mt-2.5 flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${ended
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-slate-200 bg-slate-50 text-slate-500"
                }`}
            >
              <Volume2
                className={`h-3.5 w-3.5 ${ended ? "animate-pulse text-emerald-600" : ""
                  }`}
              />
              {ended
                ? "Ding ding ding — run complete"
                : isRunning
                  ? "Waiting for the run..."
                  : "Ding ding ding on finish"}
            </div>
          )}
        </div>
      ) : (
        <TextNodeEditor
          value={text}
          onChange={(next) => updateNodeLogic(id, next)}
          inputs={data.inputs}
          nodes={nodeSuggestions}
          config={resolveConfigForNode(
            globalConfig,
            nodes.map((node) => node.id),
            id
          )}
          placeholder={defaultText(data.inputs)}
        />
      )}



      {/* Socket ports */}
      <div className="flex items-start justify-between gap-4 border-t border-slate-100 py-2">
        <div className="flex flex-col gap-1.5">
          {data.inputs.map((socket) => {
            const style = KIND_STYLES[socket.kind] ?? KIND_STYLES.any;
            return (
              <div
                key={socket.id}
                className="relative flex items-center gap-1.5 pl-3.5 text-[11px]"
              >
                <Handle
                  type="target"
                  position={Position.Left}
                  id={socket.id}
                  className={`!h-2.5 !w-2.5 !border-2 ${style.dot}`}
                />
                <span className="text-slate-600">
                  {socket.label ?? socket.id}
                </span>
                <span
                  className={`rounded border px-1 py-px font-mono text-[9px] ${style.badge}`}
                >
                  {socket.kind}
                  {socket.multi ? "[]" : ""}
                </span>
              </div>
            );
          })}
        </div>

        <div className="ml-auto flex flex-col items-end gap-1.5">
          {data.outputs.map((socket) => {
            const style = KIND_STYLES[socket.kind] ?? KIND_STYLES.any;
            return (
              <div
                key={socket.id}
                className="relative flex items-center justify-end gap-1.5 pr-3.5 text-[11px]"
              >
                <span
                  className={`rounded border px-1 py-px font-mono text-[9px] ${style.badge}`}
                >
                  {socket.kind}
                </span>
                <span className="text-slate-600">
                  {socket.label ?? socket.id}
                </span>
                <Handle
                  type="source"
                  position={Position.Right}
                  id={socket.id}
                  className={`!h-2.5 !w-2.5 !border-2 ${style.dot}`}
                />
              </div>
            );
          })}
        </div>
      </div>


      <div className="border-b border-slate-200 bg-gradient-to-b from-slate-50 via-slate-100 to-slate-200/80 px-3.5 py-1.5">

        <textarea
          ref={streamRef}
          readOnly
          rows={2}
          value={`${displayedStreamText}`.trim() === "" ? "" : displayedStreamText}
          placeholder={streamPlaceholder}
          aria-label={`${data.label} thinking and output stream`}
          spellCheck={false}
          className="block h-[42px] w-full resize-none overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-slate-300 bg-gradient-to-b from-slate-100 via-slate-50 to-slate-200 px-1.5 font-mono text-[10px] leading-5 text-slate-700 shadow-[inset_0_1px_2px_rgba(100,116,139,0.18)] outline-none placeholder:text-slate-400 focus:border-slate-400 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        />
        <div className="mt-1 flex items-center gap-1.5 font-mono text-[10px] tabular-nums text-slate-600">
          <span
            className={`h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400 ${data.status === "running" ? "animate-pulse" : ""
              }`}
          />
          <span>thinking {thinkingTokens.toLocaleString()}</span>
          <span className="text-slate-400">·</span>
          <span>output {outputTokens.toLocaleString()}</span>
          <span className="ml-auto text-[9px] text-slate-400">tokens</span>
        </div>
      </div>

      {/* wrap it in wrapper */}
      <div className="relative rounded-b-[10px] border-t border-slate-100 bg-slate-50 ">
        {/* Runtime Output / Error Footer */}
        {data.error && (
          <div className="rounded-b-[10px] border-t border-rose-200 bg-rose-50 font-mono text-[11px] text-rose-600">
            {data.error}
          </div>
        )}
        {data.lastOutputs && !data.error && !isStart && !isEnd && (
          <div className="rounded-b-[10px] border-t border-green-100 bg-green-50 px-3 py-1.5 font-mono whitespace-pre-wrap text-[11px] text-emerald-700">
            <div className="mb-1 text-[10px] bg-gradient-to-b from-slate-100 via-slate-50 to-slate-200  border border-slate-300 rounded-lg p-2 rounded-md text-slate-700 overflow-auto">
              {JSON.stringify(data.lastOutputs, null, '  ')}
            </div>
          </div>
        )}
      </div>

    </div>
  );
}

function StatusPill({ status }: { status?: string }) {
  if (!status || status === "idle") {
    return (
      <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
        idle
      </span>
    );
  }
  if (status === "running") {
    return (
      <span className="shrink-0 animate-pulse rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-medium text-sky-700">
        running
      </span>
    );
  }
  if (status === "success") {
    return (
      <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
        done
      </span>
    );
  }
  if (status === "cancelled") {
    return (
      <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-700">
        stopped
      </span>
    );
  }
  if (status === "paused") {
    return (
      <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-700">
        paused
      </span>
    );
  }
  return (
    <span className="shrink-0 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-medium text-rose-700">
      error
    </span>
  );
}
