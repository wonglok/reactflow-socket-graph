import React, { useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Clipboard,
  Code2,
  Info,
  LayoutGrid,
  Wand2,
  X,
} from "lucide-react";
import { KNOWN_HANDLER_SLUGS } from "../engine/GraphRuntime";
import { useGraphStore } from "../store/useGraphStore";
import { serializeGraph } from "../syntax/graphSyntax";
import {
  buildSourceSuggestions,
  type SourceSuggestion,
  type SourceSuggestionKind,
  type SourceSuggestionMenu,
} from "../syntax/sourceSuggestions";
import { renderHighlightedSource } from "./ManifestHighlight";

interface SourcePanelProps {
  onClose: () => void;
}

const LINE_HEIGHT = 20;
const MENU_WIDTH = 320;

const DOT_COLORS: Record<SourceSuggestionKind, string> = {
  input: "bg-sky-500",
  output: "bg-emerald-500",
  node: "bg-violet-500",
  slug: "bg-teal-500",
  field: "bg-slate-400",
  guardrail: "bg-orange-500",
};

function computeMenuPosition(
  textarea: HTMLTextAreaElement,
  value: string,
  caret: number
): { left: number; top: number } {
  const style = window.getComputedStyle(textarea);
  const padLeft = Number.parseFloat(style.paddingLeft) || 0;
  const padTop = Number.parseFloat(style.paddingTop) || 0;
  const lineHeight = Number.parseFloat(style.lineHeight) || LINE_HEIGHT;
  const rect = textarea.getBoundingClientRect();
  const before = value.slice(0, caret);
  const lineStart = before.lastIndexOf("\n") + 1;
  const line = before.slice(lineStart);
  const lineIndex = before.split("\n").length - 1;

  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  let charWidth = 6.6;
  if (context) {
    context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    charWidth = context.measureText("M").width;
  }

  const rawLeft =
    rect.left + padLeft + line.length * charWidth - textarea.scrollLeft;
  const rawTop =
    rect.top + padTop + (lineIndex + 1) * lineHeight - textarea.scrollTop;

  let top = rawTop;
  if (top + 300 > window.innerHeight) {
    top = rawTop - 300 - lineHeight;
  }

  return {
    left: Math.max(8, Math.min(rawLeft, window.innerWidth - MENU_WIDTH - 8)),
    top: Math.max(8, Math.min(top, window.innerHeight - 300)),
  };
}

export function SourcePanel({ onClose }: SourcePanelProps) {
  const source = useGraphStore((state) => state.source);
  const setSource = useGraphStore((state) => state.setSource);
  const diagnostics = useGraphStore((state) => state.sourceDiagnostics);
  const nodes = useGraphStore((state) => state.nodes);
  const edges = useGraphStore((state) => state.edges);
  const guardrails = useGraphStore((state) => state.guardrails);
  const memory = useGraphStore((state) => state.memory);
  const exportManifest = useGraphStore((state) => state.exportManifest);
  const relayout = useGraphStore((state) => state.relayout);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const highlightRef = useRef<HTMLPreElement>(null);
  const [copied, setCopied] = useState(false);
  const [menu, setMenu] = useState<SourceSuggestionMenu | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [menuPos, setMenuPos] = useState<{
    left: number;
    top: number;
  } | null>(null);

  const highlighted = useMemo(
    () => renderHighlightedSource(source),
    [source]
  );

  const lineNumbers = useMemo(
    () => Array.from({ length: source.split("\n").length }, (_, i) => i + 1),
    [source]
  );

  const errors = diagnostics.filter((item) => item.severity === "error").length;
  const warnings = diagnostics.filter(
    (item) => item.severity === "warning"
  ).length;

  const syncScroll = (event: React.UIEvent<HTMLTextAreaElement>) => {
    const { scrollTop, scrollLeft } = event.currentTarget;
    if (gutterRef.current) {
      gutterRef.current.scrollTop = scrollTop;
    }
    if (highlightRef.current) {
      highlightRef.current.scrollTop = scrollTop;
      highlightRef.current.scrollLeft = scrollLeft;
    }
  };

  const refreshSuggestions = (
    value: string,
    caret: number,
    latestNodes: typeof nodes = nodes
  ) => {
    const next = buildSourceSuggestions(value, caret, {
      nodes: latestNodes,
      knownSlugs: KNOWN_HANDLER_SLUGS,
      guardrails: useGraphStore
        .getState()
        .guardrails.map((guardrail) => guardrail.name),
      config: useGraphStore.getState().globalConfig,
    });
    setMenu(next);
    setActiveIndex(0);
    const textarea = textareaRef.current;
    setMenuPos(
      next && textarea ? computeMenuPosition(textarea, value, caret) : null
    );
  };

  const acceptSuggestion = (suggestion: SourceSuggestion | undefined) => {
    if (!menu || !suggestion) return;

    const next =
      source.slice(0, menu.start) +
      suggestion.insert +
      source.slice(menu.end);
    setSource(next);
    setMenu(null);

    const caret = menu.start + suggestion.insert.length;
    requestAnimationFrame(() => {
      const textarea = textareaRef.current;
      if (!textarea) return;
      textarea.focus();
      textarea.setSelectionRange(caret, caret);
    });
  };

  const handleSourceChange = (
    event: React.ChangeEvent<HTMLTextAreaElement>
  ) => {
    const value = event.target.value;
    setSource(value);
    refreshSuggestions(
      value,
      event.target.selectionStart,
      useGraphStore.getState().nodes
    );
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (menu && menu.items.length > 0) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveIndex((index) => (index + 1) % menu.items.length);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveIndex(
          (index) => (index - 1 + menu.items.length) % menu.items.length
        );
        return;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        acceptSuggestion(menu.items[activeIndex] ?? menu.items[0]);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setMenu(null);
        return;
      }
    }

    if (
      event.key === "ArrowLeft" ||
      event.key === "ArrowRight" ||
      event.key === "Home" ||
      event.key === "End"
    ) {
      setMenu(null);
    }
  };

  const handleScroll = (event: React.UIEvent<HTMLTextAreaElement>) => {
    syncScroll(event);
    if (menu) {
      const textarea = event.currentTarget;
      setMenuPos(
        computeMenuPosition(textarea, source, textarea.selectionStart)
      );
    }
  };

  const goToLine = (line: number) => {
    const lines = source.split("\n");
    const offset = lines
      .slice(0, line - 1)
      .reduce((sum, value) => sum + value.length + 1, 0);
    const textarea = textareaRef.current;
    if (!textarea) return;

    textarea.focus();
    textarea.setSelectionRange(
      offset,
      offset + (lines[line - 1]?.length ?? 0)
    );
    textarea.scrollTop = Math.max(0, (line - 3) * LINE_HEIGHT);
    if (gutterRef.current) gutterRef.current.scrollTop = textarea.scrollTop;
  };

  const handleFormat = () => {
    setSource(serializeGraph(exportManifest()));
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(source);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard access can be denied; leave the UI unchanged.
    }
  };

  return (
    <aside className="flex h-full w-full min-w-0 flex-col rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2">
        <Code2 className="h-4 w-4 shrink-0 text-sky-600" />
        <div className="min-w-0">
          <div className="text-xs font-semibold text-slate-800">
            Manifest Source
          </div>
          <div className="text-[10px] text-slate-400">
            {nodes.length} nodes · {edges.length} edges
            {guardrails.length > 0
              ? ` · ${guardrails.length} guardrail${
                  guardrails.length === 1 ? "" : "s"
                }`
              : ""}
            {memory.collections.length > 0
              ? ` · ${memory.collections.length} collection${
                  memory.collections.length === 1 ? "" : "s"
                }`
              : ""}
            {memory.keyValues.length > 0
              ? ` · ${memory.keyValues.length} key-value${
                  memory.keyValues.length === 1 ? "" : "s"
                }`
              : ""}
          </div>
        </div>

        <span
          className={`ml-auto shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
            errors > 0
              ? "border-rose-200 bg-rose-50 text-rose-700"
              : warnings > 0
              ? "border-amber-200 bg-amber-50 text-amber-700"
              : "border-emerald-200 bg-emerald-50 text-emerald-700"
          }`}
        >
          {errors > 0
            ? `${errors} error${errors === 1 ? "" : "s"}`
            : warnings > 0
            ? `${warnings} warning${warnings === 1 ? "" : "s"}`
            : "parsed"}
        </span>

        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            title="Re-layout graph"
            onClick={() => relayout()}
            className="rounded p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <LayoutGrid className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Format source"
            onClick={handleFormat}
            className="rounded p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <Wand2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={copied ? "Copied" : "Copy source"}
            onClick={handleCopy}
            className="rounded p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Clipboard className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            title="Close source panel"
            onClick={onClose}
            className="rounded p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden bg-slate-50">
        <div
          ref={gutterRef}
          className="w-10 shrink-0 overflow-hidden border-r border-slate-200 bg-slate-100/70 py-2 text-right font-mono text-[11px] leading-5 text-slate-400"
        >
          {lineNumbers.map((line) => (
            <div key={line} className="pr-2">
              {line}
            </div>
          ))}
        </div>

        <div className="relative min-w-0 flex-1">
          <pre
            ref={highlightRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 m-0 overflow-hidden whitespace-pre-wrap break-words [scrollbar-gutter:stable] px-3 py-2 font-mono text-[11px] leading-5 text-slate-700"
          >
            {highlighted}
          </pre>
          <textarea
            ref={textareaRef}
            value={source}
            onChange={handleSourceChange}
            onScroll={handleScroll}
            onKeyDown={handleKeyDown}
            onBlur={() => setMenu(null)}
            onClick={() => setMenu(null)}
            wrap="soft"
            spellCheck={false}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            aria-label="Graph manifest source"
            className="absolute inset-0 h-full w-full resize-none overflow-auto whitespace-pre-wrap break-words [scrollbar-gutter:stable] bg-transparent px-3 py-2 font-mono text-[11px] leading-5 text-transparent caret-sky-600 outline-none selection:bg-sky-200/70 selection:text-slate-900"
          />
        </div>
      </div>

      <div className="max-h-44 shrink-0 overflow-auto border-t border-slate-200 bg-white">
        {diagnostics.length === 0 ? (
          <div className="flex items-center gap-1.5 px-3 py-2 text-[11px] text-slate-400">
            <Check className="h-3.5 w-3.5 text-emerald-500" />
            Source parsed cleanly.
          </div>
        ) : (
          diagnostics.map((diagnostic, index) => {
            const Icon =
              diagnostic.severity === "error"
                ? AlertCircle
                : diagnostic.severity === "warning"
                ? AlertTriangle
                : Info;
            const color =
              diagnostic.severity === "error"
                ? "text-rose-600"
                : diagnostic.severity === "warning"
                ? "text-amber-600"
                : "text-sky-600";

            return (
              <button
                key={`${diagnostic.line}:${index}`}
                type="button"
                onClick={() => goToLine(diagnostic.line)}
                className="flex w-full items-start gap-2 border-b border-slate-50 px-3 py-1.5 text-left transition last:border-0 hover:bg-slate-50"
              >
                <Icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${color}`} />
                <span className="min-w-0 text-[11px] text-slate-600">
                  <span className="font-mono text-slate-400">
                    L{diagnostic.line}
                  </span>{" "}
                  {diagnostic.message}
                </span>
              </button>
            );
          })
        )}
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-x-1.5 border-t border-slate-100 px-3 py-2 text-[10px] leading-4 text-slate-400">
        <span className="font-mono text-slate-600">### node:id</span>
        <span>·</span>
        <span className="font-mono text-slate-600">slug:</span>
        <span>·</span>
        <span className="font-mono text-slate-600">@node.socket</span>
        <span className="ml-auto">
          type <span className="font-mono text-violet-600">@</span> for
          references ·{" "}
          <span className="font-mono text-rose-600">{"->"}</span> for edge
          suggestions
        </span>
      </div>

      {menu &&
        menuPos &&
        createPortal(
          <div
            style={{
              position: "fixed",
              left: menuPos.left,
              top: menuPos.top,
              width: MENU_WIDTH,
              zIndex: 1000,
            }}
            className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl shadow-slate-900/10"
          >
            <ul className="max-h-60 overflow-auto py-1">
              {menu.items.map((item, index) => (
                <li key={item.key}>
                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => acceptSuggestion(item)}
                    onMouseEnter={() => setActiveIndex(index)}
                    className={`flex w-full items-center gap-2 px-2.5 py-1.5 text-left transition ${
                      index === activeIndex ? "bg-sky-50" : ""
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        DOT_COLORS[item.kind]
                      }`}
                    />
                    <span className="shrink-0 font-mono text-[11px] text-slate-800">
                      {item.label}
                    </span>
                    <span className="ml-auto truncate text-[10px] text-slate-400">
                      {item.description}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="border-t border-slate-100 px-2.5 py-1 text-[10px] text-slate-400">
              ↑↓ navigate · Enter insert · Esc close
            </div>
          </div>,
          document.body
        )}
    </aside>
  );
}
