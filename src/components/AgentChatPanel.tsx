import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  Eraser,
  Send,
  Sparkles,
  Square,
  User,
  X,
} from "lucide-react";
import {
  askManifestAgent,
  getAgentStatus,
  type AgentChatTurn,
  type AgentProgress,
  type AgentStatusResponse,
  type AgentToolCall,
} from "../lib/agentClient";
import { useGraphStore } from "../store/useGraphStore";
import { parseGraphSource } from "../syntax/graphSyntax";

interface AgentChatPanelProps {
  onClose: () => void;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  manifest?: string;
  applied?: boolean;
}

const PROMPTS = [
  "Add a guardrail to the last edge",
  "Add a node that summarizes the result",
  "Explain what this manifest does",
];

function nextId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function formatTokens(value: number): string {
  if (value >= 1000) {
    return `${(value / 1000).toFixed(value >= 10000 ? 0 : 1)}k`;
  }
  return String(value);
}

/** Client-side fallback when the server could not extract a manifest. */
function extractManifest(text: string): string | undefined {
  const fenced = text.match(
    /```(?:text|markdown|md)?[^\n]*\n([\s\S]*?)```/i
  );
  const fallback = /(^|\n)\s*###\s*node\s*:/i.test(text) ? text : "";
  const candidate = (fenced?.[1] ?? fallback).trim();
  if (!candidate) return undefined;

  const looksLikeManifest =
    /(^|\n)\s*###\s*node\s*:/i.test(candidate) ||
    /(^|\n)\s*##\s*(?:edges?|guard[ -]?rails?)\b/i.test(candidate);

  return looksLikeManifest ? `${candidate}\n` : undefined;
}

function visibleText(content: string): string {
  return content.replace(/```[^\n]*\n[\s\S]*?```/g, "").trim();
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

function ManifestResult({
  message,
  onApply,
}: {
  message: ChatMessage;
  onApply: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const manifest = message.manifest ?? "";

  const summary = useMemo(() => {
    const parsed = parseGraphSource(manifest);
    return {
      nodes: parsed.manifest.nodes.length,
      edges: parsed.manifest.edges.length,
      guardrails: parsed.manifest.guardrails?.length ?? 0,
      collections: parsed.manifest.memory?.collections.length ?? 0,
      keyValues: parsed.manifest.memory?.keyValues.length ?? 0,
      errors: parsed.diagnostics.filter((item) => item.severity === "error")
        .length,
      warnings: parsed.diagnostics.filter((item) => item.severity === "warning")
        .length,
    };
  }, [manifest]);

  return (
    <div className="mt-2 overflow-hidden rounded-lg border border-orange-200 bg-orange-50/60">
      <div className="flex items-center gap-2 px-2.5 py-2">
        <Sparkles className="h-3.5 w-3.5 shrink-0 text-orange-600" />
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-slate-800">
            Proposed manifest
          </div>
          <div className="text-[10px] text-slate-500">
            {summary.nodes} nodes · {summary.edges} edges
            {summary.guardrails > 0
              ? ` · ${summary.guardrails} guardrail${
                  summary.guardrails === 1 ? "" : "s"
                }`
              : ""}
            {summary.collections > 0
              ? ` · ${summary.collections} collection${
                  summary.collections === 1 ? "" : "s"
                }`
              : ""}
            {summary.keyValues > 0
              ? ` · ${summary.keyValues} key-value${
                  summary.keyValues === 1 ? "" : "s"
                }`
              : ""}
            {summary.errors > 0
              ? ` · ${summary.errors} error${summary.errors === 1 ? "" : "s"}`
              : summary.warnings > 0
              ? ` · ${summary.warnings} warning${
                  summary.warnings === 1 ? "" : "s"
                }`
              : " · parses cleanly"}
          </div>
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setExpanded((value) => !value)}
            className="flex items-center gap-0.5 rounded px-1.5 py-1 text-[10px] font-medium text-slate-500 transition hover:bg-white hover:text-slate-800"
          >
            {expanded ? (
              <ChevronDown className="h-3 w-3" />
            ) : (
              <ChevronRight className="h-3 w-3" />
            )}
            View
          </button>
          <button
            type="button"
            onClick={onApply}
            disabled={message.applied}
            className={`flex items-center gap-1 rounded px-2 py-1 text-[10px] font-semibold transition ${
              message.applied
                ? "bg-emerald-100 text-emerald-700"
                : "bg-orange-600 text-white hover:bg-orange-500"
            }`}
          >
            {message.applied ? (
              <Check className="h-3 w-3" />
            ) : (
              <Sparkles className="h-3 w-3" />
            )}
            {message.applied ? "Applied" : "Apply"}
          </button>
        </div>
      </div>

      {expanded && (
        <pre className="max-h-64 overflow-auto border-t border-orange-200 bg-white px-2.5 py-2 font-mono text-[10px] leading-4 text-slate-700">
          {manifest}
        </pre>
      )}
    </div>
  );
}

export function AgentChatPanel({ onClose }: AgentChatPanelProps) {
  const source = useGraphStore((state) => state.source);
  const setSource = useGraphStore((state) => state.setSource);
  const projectId = useGraphStore((state) => state.projectId);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<AgentStatusResponse | null>(null);
  const [progress, setProgress] = useState<AgentProgress | null>(null);

  const listRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    getAgentStatus()
      .then((next) => {
        if (active) setStatus(next);
      })
      .catch((err: unknown) => {
        if (active) {
          setStatus({ configured: false, error: (err as Error).message });
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages, isSending]);

  const streamText = useMemo(() => {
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
  }, [progress]);

  useEffect(() => {
    const stream = streamRef.current;
    if (stream) stream.scrollTop = stream.scrollHeight;
  }, [streamText]);

  useEffect(
    () => () => {
      abortRef.current?.abort();
    },
    []
  );

  const send = async (raw: string) => {
    const message = raw.trim();
    if (!message || isSending) return;

    const history: AgentChatTurn[] = messages
      .filter((item) => item.role !== "system")
      .slice(-8)
      .map((item) => ({
        role: item.role === "user" ? "user" : "assistant",
        content: item.content,
      }));

    setMessages((items) => [
      ...items,
      { id: nextId(), role: "user", content: message },
    ]);
    setInput("");
    setError(null);
    setProgress(null);
    setIsSending(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await askManifestAgent(
        {
          message,
          source: useGraphStore.getState().source,
          history,
          ...(projectId ? { project: projectId } : {}),
        },
        controller.signal,
        setProgress
      );
      const manifest =
        response.manifest ?? extractManifest(response.text);

      setMessages((items) => [
        ...items,
        {
          id: nextId(),
          role: "assistant",
          content: response.text,
          ...(manifest ? { manifest } : {}),
        },
      ]);
    } catch (err) {
      if ((err as Error).name === "AbortError") {
        setMessages((items) => [
          ...items,
          {
            id: nextId(),
            role: "system",
            content: "Request stopped.",
          },
        ]);
      } else {
        setError((err as Error).message);
      }
    } finally {
      setIsSending(false);
      setProgress(null);
      abortRef.current = null;
    }
  };

  const applyManifest = (id: string, manifest: string) => {
    setSource(manifest);
    setMessages((items) =>
      items.map((item) =>
        item.id === id ? { ...item, applied: true } : item
      )
    );
  };

  return (
    <aside className="flex h-full w-full min-w-0 flex-col rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2">
        <Bot className="h-4 w-4 shrink-0 text-orange-600" />
        <div className="min-w-0">
          <div className="text-xs font-semibold text-slate-800">
            Manifest Agent
          </div>
          <div className="text-[10px] text-slate-400">
            chat edits · applies to source
          </div>
        </div>

        <span
          className={`ml-auto shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
            status?.configured
              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
              : "border-amber-200 bg-amber-50 text-amber-700"
          }`}
          title={status?.error ?? "Eve agent"}
        >
          {status?.configured ? "ready" : "offline"}
        </span>

        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            title="Clear chat"
            onClick={() => {
              abortRef.current?.abort();
              setMessages([]);
              setError(null);
            }}
            disabled={messages.length === 0 && !isSending}
            className="rounded p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
          >
            <Eraser className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Close agent panel"
            onClick={onClose}
            className="rounded p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div
        ref={listRef}
        className="min-h-0 flex-1 space-y-3 overflow-auto bg-slate-50 px-3 py-3"
      >
        {messages.length === 0 && (
          <div className="rounded-lg border border-slate-200 bg-white p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
              <Sparkles className="h-3.5 w-3.5 text-orange-500" />
              Edit the graph by chatting
            </div>
            <p className="mt-1.5 text-[11px] leading-5 text-slate-500">
              The agent sees the current manifest. Ask for a change and it
              returns a complete manifest you can apply with one click.
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => setInput(prompt)}
                  className="rounded-full border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] text-slate-600 transition hover:border-orange-200 hover:bg-orange-50 hover:text-orange-700"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((message) => {
          const isUser = message.role === "user";
          const isSystem = message.role === "system";
          const text =
            visibleText(message.content) ||
            (!isUser && !isSystem && message.manifest
              ? "Done — review the proposed manifest below."
              : "");

          return (
            <div
              key={message.id}
              className={`flex gap-2 ${isUser ? "flex-row-reverse" : ""}`}
            >
              <div
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                  isUser
                    ? "bg-sky-100 text-sky-700"
                    : isSystem
                    ? "bg-rose-100 text-rose-600"
                    : "bg-orange-100 text-orange-700"
                }`}
              >
                {isUser ? (
                  <User className="h-3 w-3" />
                ) : isSystem ? (
                  <X className="h-3 w-3" />
                ) : (
                  <Bot className="h-3 w-3" />
                )}
              </div>

              <div
                className={`min-w-0 flex-1 ${
                  isUser ? "text-right" : ""
                }`}
              >
                <div
                  className={`inline-block max-w-full rounded-lg px-2.5 py-1.5 text-left text-[11px] leading-5 ${
                    isUser
                      ? "bg-sky-600 text-white"
                      : isSystem
                      ? "border border-rose-200 bg-rose-50 text-rose-700"
                      : "border border-slate-200 bg-white text-slate-700"
                  }`}
                >
                  {text ? (
                    <span className="whitespace-pre-wrap break-words">
                      {text}
                    </span>
                  ) : message.manifest ? null : (
                    <span className="italic text-slate-400">
                      (empty reply)
                    </span>
                  )}
                </div>

                {message.manifest && (
                  <ManifestResult
                    message={message}
                    onApply={() =>
                      applyManifest(message.id, message.manifest!)
                    }
                  />
                )}
              </div>
            </div>
          );
        })}

        {isSending && (
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-[11px] text-slate-400">
              <Bot className="h-3.5 w-3.5 animate-pulse text-orange-500" />
              <span>Editing the manifest…</span>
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
              rows={5}
              value={streamText}
              placeholder="Waiting for the agent stream…"
              aria-label="Manifest agent live stream"
              spellCheck={false}
              className="w-full resize-none overflow-y-auto rounded-lg border border-slate-200 bg-slate-950/95 px-2.5 py-2 font-mono text-[10px] leading-4 text-emerald-100 placeholder:text-slate-500 focus:outline-none"
            />
          </div>
        )}

        {error && (
          <div className="flex items-start gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 text-[11px] text-rose-700">
            <X className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0 break-words">{error}</span>
          </div>
        )}
      </div>

      <div className="shrink-0 border-t border-slate-200 p-2.5">
        <div className="rounded-lg border border-slate-200 bg-white focus-within:border-orange-300 focus-within:ring-2 focus-within:ring-orange-100">
          <textarea
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void send(input);
              }
            }}
            rows={2}
            placeholder="Ask the agent to change the manifest…"
            className="max-h-32 w-full resize-none bg-transparent px-2.5 py-2 text-[11px] leading-5 text-slate-800 placeholder:text-slate-400 focus:outline-none"
            aria-label="Message the manifest agent"
          />
          <div className="flex items-center justify-between gap-2 px-2 pb-1.5">
            <span className="text-[9px] text-slate-400">
              Enter to send · Shift+Enter for a new line
            </span>
            {isSending ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="flex items-center gap-1 rounded-md bg-slate-800 px-2.5 py-1 text-[10px] font-semibold text-white transition hover:bg-slate-700"
              >
                <Square className="h-3 w-3 fill-current" />
                Stop
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void send(input)}
                disabled={!input.trim()}
                className="flex items-center gap-1 rounded-md bg-orange-600 px-2.5 py-1 text-[10px] font-semibold text-white transition hover:bg-orange-500 disabled:opacity-40"
              >
                <Send className="h-3 w-3" />
                Send
              </button>
            )}
          </div>
        </div>
        <div className="mt-1 truncate text-[9px] text-slate-400">
          {source.split("\n").length} lines in source · Eve agent
        </div>
      </div>
    </aside>
  );
}
