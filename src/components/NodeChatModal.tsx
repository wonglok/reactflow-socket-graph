import { useEffect, useMemo, useRef } from "react";
import {
  AlertCircle,
  Bot,
  Eraser,
  MessageSquare,
  Send,
  Square,
  User,
  X,
} from "lucide-react";
import type { AgentProgress, AgentToolCall } from "../lib/agentClient";
import { useGraphStore } from "../store/useGraphStore";
import {
  useNodeChatStore,
  type NodeChatMessage,
} from "../store/useNodeChatStore";

const EMPTY_THREAD: NodeChatMessage[] = [];

const STATUS_STYLES: Record<string, string> = {
  idle: "border-slate-200 bg-slate-50 text-slate-500",
  running: "border-sky-200 bg-sky-50 text-sky-700",
  success: "border-emerald-200 bg-emerald-50 text-emerald-700",
  error: "border-rose-200 bg-rose-50 text-rose-700",
  cancelled: "border-amber-200 bg-amber-50 text-amber-700",
  paused: "border-amber-200 bg-amber-50 text-amber-700",
};

function formatTokens(value: number): string {
  if (value >= 1000) {
    return `${(value / 1000).toFixed(value >= 10000 ? 0 : 1)}k`;
  }
  return String(value);
}

function indentBlock(text: string): string {
  return text
    .split("\n")
    .map((line, index) => (index === 0 ? line : `     ${line}`))
    .join("\n");
}

function formatToolCalls(calls: AgentToolCall[]): string {
  return calls
    .map((call, index) => {
      const lines: string[] = [];
      const label =
        call.label && call.label !== call.name ? ` — ${call.label}` : "";
      lines.push(`${index + 1}. ${call.name} [${call.status}]${label}`);
      if (call.inputText.trim()) {
        lines.push(`   input: ${indentBlock(call.inputText.trim())}`);
      }
      if (call.outputText?.trim()) {
        lines.push(`   output: ${indentBlock(call.outputText.trim())}`);
      }
      if (call.error) {
        lines.push(`   error: ${call.error}`);
      }
      return lines.join("\n");
    })
    .join("\n");
}

function buildStreamText(progress: AgentProgress | null): string {
  const parts: string[] = [];
  if (progress?.thinkingText) {
    parts.push(`Thinking:\n${progress.thinkingText}`);
  }
  if (progress?.toolCalls?.length) {
    parts.push(`Tool calls:\n${formatToolCalls(progress.toolCalls)}`);
  }
  if (progress?.outputText) {
    parts.push(`Output:\n${progress.outputText}`);
  }
  return parts.join("\n\n");
}

export function NodeChatModal() {
  const openNodeId = useNodeChatStore((state) => state.openNodeId);
  const threads = useNodeChatStore((state) => state.threads);
  const sendingByNode = useNodeChatStore((state) => state.sending);
  const progressByNode = useNodeChatStore((state) => state.progress);
  const errorsByNode = useNodeChatStore((state) => state.errors);
  const drafts = useNodeChatStore((state) => state.drafts);
  const closeNodeChat = useNodeChatStore((state) => state.closeNodeChat);
  const setDraft = useNodeChatStore((state) => state.setDraft);
  const clearThread = useNodeChatStore((state) => state.clearThread);
  const sendNodeChat = useNodeChatStore((state) => state.sendNodeChat);
  const stopNodeChat = useNodeChatStore((state) => state.stopNodeChat);

  const nodes = useGraphStore((state) => state.nodes);
  const projectId = useGraphStore((state) => state.projectId);

  const input = openNodeId ? drafts[openNodeId] ?? "" : "";

  const listRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<HTMLTextAreaElement>(null);

  const messages = openNodeId
    ? threads[openNodeId] ?? EMPTY_THREAD
    : EMPTY_THREAD;
  const isSending = openNodeId ? Boolean(sendingByNode[openNodeId]) : false;
  const progress = openNodeId ? progressByNode[openNodeId] ?? null : null;
  const error = openNodeId ? errorsByNode[openNodeId] ?? null : null;

  const node = openNodeId
    ? nodes.find((candidate) => candidate.id === openNodeId)
    : undefined;

  const streamText = useMemo(() => buildStreamText(progress), [progress]);

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages, isSending, progress]);

  useEffect(() => {
    const stream = streamRef.current;
    if (stream) stream.scrollTop = stream.scrollHeight;
  }, [streamText]);

  useEffect(() => {
    if (!openNodeId) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeNodeChat();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [openNodeId, closeNodeChat]);

  if (!openNodeId) return null;

  if (!node) {
    return (
      <div
        className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-sm"
        onClick={closeNodeChat}
      >
        <div
          className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
          onClick={(event) => event.stopPropagation()}
          onMouseDown={(event) => event.stopPropagation()}
        >
          <div className="text-sm font-semibold text-slate-800">
            Node not found
          </div>
          <p className="mt-1 text-[12px] leading-5 text-slate-500">
            This node is no longer in the manifest.
          </p>
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={closeNodeChat}
              className="rounded-md bg-slate-800 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-slate-700"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    );
  }

  const send = () => {
    const message = input.trim();
    if (!message || isSending) return;
    void sendNodeChat(openNodeId, message);
  };

  const status = node.data.status;
  const hasLastOutputs =
    node.data.lastOutputs !== undefined &&
    node.data.lastOutputs !== null &&
    Object.keys(node.data.lastOutputs).length > 0;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-sm"
      onClick={closeNodeChat}
    >
      <div
        className="flex h-[min(680px,80vh)] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex shrink-0 items-center gap-2.5 border-b border-slate-200 bg-white px-4 py-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-100 text-orange-600">
            <MessageSquare className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <div className="truncate text-sm font-semibold text-slate-800">
                Chat with {node.data.label}
              </div>
              {status && (
                <span
                  className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${STATUS_STYLES[status] ??
                    "border-slate-200 bg-slate-50 text-slate-500"
                    }`}
                >
                  {status}
                </span>
              )}
            </div>
            <div className="truncate font-mono text-[10px] text-slate-400">
              {node.id} · {node.data.handlerType} · data/{projectId}/workspace
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              title="Clear chat"
              onClick={() => clearThread(openNodeId)}
              disabled={messages.length === 0 || isSending}
              className="rounded p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
            >
              <Eraser className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Close node chat"
              onClick={closeNodeChat}
              className="rounded p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div
          ref={listRef}
          className="min-h-0 flex-1 space-y-3 overflow-auto bg-slate-50 px-4 py-4"
        >
          {messages.length === 0 && !isSending && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-start gap-2.5">
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-orange-100 text-orange-600">
                  <MessageSquare className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-800">
                    Talk to this node
                  </div>
                  <p className="mt-1 text-[11px] leading-5 text-slate-500">
                    Talk to this node. It runs with this node&apos;s
                    instructions, config, and the project workspace — so you
                    can ask it to inspect files, redo one item&apos;s generation
                    (for example a specific segment or image), or fix
                    something.
                  </p>
                  {node.data.error && (
                    <div className="mt-2 break-words rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[10px] text-rose-700">
                      Last run error: {node.data.error}
                    </div>
                  )}
                  {hasLastOutputs && (
                    <div className="mt-2 truncate rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[10px] text-slate-500">
                      Last output: {JSON.stringify(node.data.lastOutputs)}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {messages.map((message) => {
            const isUser = message.role === "user";
            const isSystem = message.role === "system";

            if (isSystem) {
              return (
                <div key={message.id} className="flex justify-center">
                  <div className="max-w-full rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-center text-[11px] leading-5 text-rose-700">
                    <span className="whitespace-pre-wrap break-words">
                      {message.content || "(empty reply)"}
                    </span>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={message.id}
                className={`flex gap-2 ${isUser ? "flex-row-reverse" : ""}`}
              >
                <div
                  className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${isUser
                    ? "bg-sky-100 text-sky-700"
                    : "bg-orange-100 text-orange-700"
                    }`}
                >
                  {isUser ? (
                    <User className="h-3 w-3" />
                  ) : (
                    <Bot className="h-3 w-3" />
                  )}
                </div>

                <div
                  className={`min-w-0 flex-1 ${isUser ? "text-right" : ""
                    }`}
                >
                  <div
                    className={`inline-block max-w-full rounded-lg px-2.5 py-1.5 text-left text-[12px] leading-5 ${isUser
                      ? "bg-sky-600 text-white"
                      : "border border-slate-200 bg-white text-slate-700"
                      }`}
                  >
                    {message.content ? (
                      <span className="whitespace-pre-wrap break-words">
                        {message.content}
                      </span>
                    ) : (
                      <span className="italic text-slate-400">
                        (empty reply)
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {isSending && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-[11px] text-slate-400">
                <Bot className="h-3.5 w-3.5 animate-pulse text-orange-500" />
                <span>Working with this node...</span>
                {progress && (
                  <span className="ml-auto font-mono text-[10px] text-sky-600">
                    thinking {formatTokens(progress.thinkingTokens)} · out{" "}
                    {formatTokens(progress.outputTokens)}
                    {progress.estimated ? " est." : ""}
                  </span>
                )}
              </div>
              <textarea
                ref={streamRef}
                readOnly
                rows={15}
                value={`${streamText}`.trim()}
                placeholder="Waiting for the node agent stream…"
                aria-label="Node chat live stream"
                spellCheck={false}
                className="w-full resize-none overflow-y-auto rounded-lg border border-slate-200 bg-slate-950/95 px-2.5 py-2 font-mono text-[10px] leading-4 text-emerald-100 placeholder:text-slate-500 focus:outline-none"
              />
            </div>
          )}

          {error && (
            <div className="flex items-start gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 text-[11px] text-rose-700">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span className="min-w-0 break-words">{error}</span>
            </div>
          )}
        </div>

        <div className="shrink-0 border-t border-slate-200 bg-white p-3">
          <div className="rounded-lg border border-slate-200 bg-white focus-within:border-orange-300 focus-within:ring-2 focus-within:ring-orange-100">
            <textarea
              value={input}
              onChange={(event) => setDraft(openNodeId, event.target.value)}
              onKeyDown={(event) => {
                if (
                  event.key === "Enter" &&
                  !event.shiftKey &&
                  !event.nativeEvent.isComposing
                ) {
                  event.preventDefault();
                  send();
                }
              }}
              rows={2}
              placeholder="Ask this node to redo an item or inspect its work…"
              aria-label="Message this node"
              className="max-h-32 w-full resize-none bg-transparent px-2.5 py-2 text-[12px] leading-5 text-slate-800 placeholder:text-slate-400 focus:outline-none"
            />
            <div className="flex items-center justify-between gap-2 px-2 pb-1.5">
              <span className="text-[9px] text-slate-400">
                Enter to send · Shift+Enter for new line
              </span>
              {isSending ? (
                <button
                  type="button"
                  onClick={() => stopNodeChat(openNodeId)}
                  className="flex items-center gap-1 rounded-md bg-slate-800 px-2.5 py-1 text-[10px] font-semibold text-white transition hover:bg-slate-700"
                >
                  <Square className="h-3 w-3 fill-current" />
                  Stop
                </button>
              ) : (
                <button
                  type="button"
                  onClick={send}
                  disabled={!input.trim() || isSending}
                  className="flex items-center gap-1 rounded-md bg-orange-600 px-2.5 py-1 text-[10px] font-semibold text-white transition hover:bg-orange-500 disabled:opacity-40"
                >
                  <Send className="h-3 w-3" />
                  Send
                </button>
              )}
            </div>
          </div>
          <div className="mt-1.5 truncate text-[9px] text-slate-400">
            Node chat uses this project&apos;s workspace tools via the Eve
            agent.
          </div>
        </div>
      </div>
    </div>
  );
}

export default NodeChatModal;
