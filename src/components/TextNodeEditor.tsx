import React, { useRef, useState } from "react";
import type { SocketDefinition } from "../types/graph";

export interface NodeSuggestion {
  id: string;
  label: string;
  handlerType: string;
}

interface Suggestion {
  key: string;
  insert: string;
  label: string;
  description: string;
  kind: "input" | "output" | "config" | "node";
}

interface SuggestionMenu {
  start: number;
  end: number;
  title: string;
  items: Suggestion[];
}

interface TextNodeEditorProps {
  value: string;
  onChange: (next: string) => void;
  inputs: SocketDefinition[];
  nodes: NodeSuggestion[];
  config?: Record<string, unknown>;
  placeholder?: string;
}

const TOKEN_RE =
  /(@input\.[A-Za-z0-9_-]+|@config\.[A-Za-z0-9_.-]+|@output(?:\.[A-Za-z0-9_-]+)*|@[A-Za-z0-9_-]+)/g;
const INPUT_TRIGGER = /@input\.([A-Za-z0-9_-]*)$/;
const CONFIG_TRIGGER = /@config\.([A-Za-z0-9_.-]*)$/;
const AT_TRIGGER = /@([A-Za-z0-9_-]*)$/;

const DOT_COLORS: Record<Suggestion["kind"], string> = {
  input: "bg-sky-500",
  output: "bg-emerald-500",
  config: "bg-amber-500",
  node: "bg-violet-500",
};

const TOKEN_COLORS = (token: string) => {
  if (/^@input\./.test(token)) return "rounded-[2px] bg-sky-100 text-sky-700";
  if (/^@config\./.test(token)) return "rounded-[2px] bg-amber-100 text-amber-700";
  if (/^@output(?:\.|$)/.test(token))
    return "rounded-[2px] bg-emerald-100 text-emerald-700";
  return "rounded-[2px] bg-violet-100 text-violet-700";
};

function previewValue(value: unknown): string {
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function includesQuery(query: string, ...fields: string[]) {
  const q = query.toLowerCase();
  return fields.some((field) => field.toLowerCase().includes(q));
}

function buildMenu(
  value: string,
  caret: number,
  inputs: SocketDefinition[],
  nodes: NodeSuggestion[],
  config: Record<string, unknown>
): SuggestionMenu | null {
  const before = value.slice(0, caret);

  // @config.partial  ->  config keys
  const configMatch = before.match(CONFIG_TRIGGER);
  if (configMatch) {
    const query = configMatch[1];
    const items = Object.entries(config)
      .filter(([key, value]) =>
        includesQuery(query, key, previewValue(value))
      )
      .map<Suggestion>(([key, value]) => ({
        key: `config:${key}`,
        insert: `@config.${key}`,
        label: `@config.${key}`,
        description: previewValue(value),
        kind: "config",
      }));
    if (items.length === 0) return null;
    return {
      start: caret - configMatch[0].length,
      end: caret,
      title: "Config values",
      items,
    };
  }

  // @input.partial  ->  input socket names
  const inputMatch = before.match(INPUT_TRIGGER);
  if (inputMatch) {
    const query = inputMatch[1];
    const items = inputs
      .filter((socket) => includesQuery(query, socket.id, socket.label ?? ""))
      .map<Suggestion>((socket) => ({
        key: `input:${socket.id}`,
        insert: `@input.${socket.id}`,
        label: `@input.${socket.id}`,
        description: `${socket.label ?? socket.id} · ${socket.kind}`,
        kind: "input",
      }));
    if (items.length === 0) return null;
    return {
      start: caret - inputMatch[0].length,
      end: caret,
      title: "Input sockets",
      items,
    };
  }

  // @partial  ->  @input.socket, @output and node references
  const atMatch = before.match(AT_TRIGGER);
  if (atMatch) {
    const query = atMatch[1];
    const items: Suggestion[] = inputs
      .filter(
        (socket) =>
          query === "" ||
          includesQuery(query, socket.id, socket.label ?? "", "input")
      )
      .map((socket) => ({
        key: `input:${socket.id}`,
        insert: `@input.${socket.id}`,
        label: `@input.${socket.id}`,
        description: `${socket.label ?? socket.id} · ${socket.kind}`,
        kind: "input",
      }));

    if (query === "" || includesQuery(query, "output")) {
      items.push({
        key: "output",
        insert: "@output",
        label: "@output",
        description: "This node's result",
        kind: "output",
      });
    }

    for (const node of nodes) {
      if (query === "" || includesQuery(query, node.id, node.label)) {
        items.push({
          key: `node:${node.id}`,
          insert: `@${node.id}`,
          label: `@${node.id}`,
          description: `${node.label} · ${node.handlerType}`,
          kind: "node",
        });
      }
    }

    if (items.length === 0) return null;
    return {
      start: caret - atMatch[0].length,
      end: caret,
      title: "References",
      items,
    };
  }

  return null;
}

function highlight(value: string) {
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;

  for (const match of value.matchAll(TOKEN_RE)) {
    const index = match.index ?? 0;
    if (index > lastIndex) parts.push(value.slice(lastIndex, index));
    const token = match[0];
    parts.push(
      <span key={`${index}:${token}`} className={TOKEN_COLORS(token)}>
        {token}
      </span>
    );
    lastIndex = index + token.length;
  }

  if (lastIndex < value.length) parts.push(value.slice(lastIndex));
  return parts;
}

export function TextNodeEditor({
  value,
  onChange,
  inputs,
  nodes,
  config = {},
  placeholder = "Type @ for inputs, config, output and nodes…",
}: TextNodeEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [menu, setMenu] = useState<SuggestionMenu | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const refreshMenu = (nextValue: string, caret: number) => {
    setMenu(buildMenu(nextValue, caret, inputs, nodes, config));
    setActiveIndex(0);
  };

  const handleChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    const nextValue = event.target.value;
    onChange(nextValue);
    refreshMenu(nextValue, event.target.selectionStart);
  };

  const applySuggestion = (suggestion: Suggestion | undefined) => {
    if (!menu || !suggestion) return;

    const nextValue =
      value.slice(0, menu.start) + suggestion.insert + value.slice(menu.end);
    onChange(nextValue);
    setMenu(null);

    const caret = menu.start + suggestion.insert.length;
    requestAnimationFrame(() => {
      const textarea = textareaRef.current;
      if (!textarea) return;
      textarea.focus();
      textarea.setSelectionRange(caret, caret);
    });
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
        applySuggestion(menu.items[activeIndex] ?? menu.items[0]);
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

  return (
    <div className="relative mx-2.5 my-2 rounded-lg border border-slate-200 bg-slate-50/80 transition focus-within:border-sky-300 focus-within:bg-white focus-within:ring-2 focus-within:ring-sky-100">
      {/* Fixed at 3 rows of text; both layers share this scroll container. */}
      <div className="nodrag nowheel grid max-h-[76px] overflow-y-auto overscroll-contain">
        {/* Painted highlight layer. Styling here must not change text metrics. */}
        <div
          aria-hidden="true"
          className="pointer-events-none col-start-1 row-start-1 min-h-[76px] whitespace-pre-wrap break-words px-2.5 py-2 font-mono text-[11px] leading-5 text-slate-700"
        >
          {value ? (
            highlight(value)
          ) : (
            <span className="text-slate-400">{placeholder}</span>
          )}
          {"​"}
        </div>

        <textarea
          ref={textareaRef}
          value={value}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onBlur={() => setMenu(null)}
          onClick={() => setMenu(null)}
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          rows={3}
          className="nodrag nowheel col-start-1 row-start-1 block h-full w-full resize-none overflow-hidden break-words rounded-lg bg-transparent px-2.5 py-2 font-mono text-[11px] leading-5 text-transparent caret-slate-900 outline-none selection:bg-sky-200/70 selection:text-slate-900"
        />
      </div>

      {menu && (
        <div className="nodrag nopan nowheel absolute left-2 right-2 top-full z-50 mt-1 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl shadow-slate-900/10">
          <div className="border-b border-slate-100 px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            {menu.title}
          </div>
          <ul className="max-h-44 overflow-auto py-1">
            {menu.items.map((item, index) => (
              <li key={item.key}>
                <button
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => applySuggestion(item)}
                  onMouseEnter={() => setActiveIndex(index)}
                  className={`flex w-full items-center gap-2 px-2.5 py-1.5 text-left transition ${index === activeIndex ? "bg-sky-50" : ""
                    }`}
                >
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT_COLORS[item.kind]}`}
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
        </div>
      )}
    </div>
  );
}
