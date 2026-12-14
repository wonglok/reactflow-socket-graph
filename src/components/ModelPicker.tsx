import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  Cpu,
  Loader2,
  RefreshCw,
  Search,
} from "lucide-react";
import {
  getModelCatalog,
  type ModelCatalogResponse,
} from "../lib/agentClient";
import {
  AGENT_MODEL_CHANGED_EVENT,
  DEFAULT_AGENT_MODEL,
  OPTIONAL_AGENT_MODEL,
  getSelectedModel,
  setSelectedModel,
} from "../lib/modelSelection";

/** Toolbar dropdown for choosing the model used by every agent call. */
export function ModelPicker() {
  const [open, setOpen] = useState(false);
  const [catalog, setCatalog] = useState<ModelCatalogResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(getSelectedModel());
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      setCatalog(await getModelCatalog());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  useEffect(() => {
    const sync = () => setSelected(getSelectedModel());
    window.addEventListener(AGENT_MODEL_CHANGED_EVENT, sync);
    return () => window.removeEventListener(AGENT_MODEL_CHANGED_EVENT, sync);
  }, []);

  useEffect(() => {
    if (!open) return;

    const closeOnOutside = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", closeOnOutside);
    return () => document.removeEventListener("pointerdown", closeOnOutside);
  }, [open]);

  const defaultModel = catalog?.defaultModel ?? DEFAULT_AGENT_MODEL;
  const displayed = selected ?? defaultModel;
  const models = catalog?.models ?? [];
  const selectedIsListed = models.some((model) => model.id === displayed);
  const optionalListed = models.some(
    (model) => model.id === OPTIONAL_AGENT_MODEL
  );
  const needle = query.trim().toLowerCase();
  const filtered = needle
    ? models.filter(
        (model) =>
          model.id.toLowerCase().includes(needle) ||
          model.name?.toLowerCase().includes(needle)
      )
    : models;
  const showOptional = optionalListed && !needle;
  const listed = showOptional
    ? filtered.filter((model) => model.id !== OPTIONAL_AGENT_MODEL)
    : filtered;

  const choose = (model: string | null) => {
    setSelectedModel(model);
    setSelected(model);
    setOpen(false);
    setQuery("");
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        title={`Agent model: ${displayed}`}
        className="flex max-w-[230px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
      >
        <Cpu className="h-3.5 w-3.5 shrink-0 text-slate-500" />
        <span className="truncate font-mono text-[11px]">{displayed}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div className="absolute top-full right-0 z-[100] mt-1 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10">
          <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
            <span className="text-[11px] font-semibold text-slate-700">
              Agent model
            </span>
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={loading}
              className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3 w-3 ${loading ? "animate-spin" : ""}`}
              />
              Refresh
            </button>
          </div>

          <div className="border-b border-slate-100 p-2">
            <label className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 focus-within:border-sky-300 focus-within:bg-white">
              <Search className="h-3 w-3 shrink-0 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={`Search ${models.length} OpenRouter models`}
                className="w-full bg-transparent text-[11px] text-slate-700 outline-none placeholder:text-slate-400"
              />
            </label>
          </div>

          <div className="max-h-72 overflow-auto p-1">
            <button
              type="button"
              onClick={() => choose(null)}
              className="flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left transition hover:bg-slate-50"
            >
              <Check
                className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                  selected === null ? "text-sky-600" : "text-transparent"
                }`}
              />
              <span className="min-w-0">
                <span className="block text-[11px] font-medium text-slate-700">
                  Server default
                </span>
                <span className="block truncate font-mono text-[10px] text-slate-400">
                  {defaultModel}
                </span>
              </span>
            </button>

            {showOptional && (
              <button
                type="button"
                onClick={() => choose(OPTIONAL_AGENT_MODEL)}
                className="flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left transition hover:bg-slate-50"
              >
                <Check
                  className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                    selected === OPTIONAL_AGENT_MODEL
                      ? "text-sky-600"
                      : "text-transparent"
                  }`}
                />
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-700">
                    Optional alternative
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-1.5 py-px text-[9px] font-normal text-slate-500">
                      optional
                    </span>
                  </span>
                  <span className="block truncate font-mono text-[10px] text-slate-400">
                    {OPTIONAL_AGENT_MODEL}
                  </span>
                </span>
              </button>
            )}

            {loading && models.length === 0 && (
              <div className="flex items-center gap-2 px-2.5 py-3 text-[11px] text-slate-500">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Loading models...
              </div>
            )}

            {error && (
              <div className="mx-1 mt-1 flex items-start gap-1.5 rounded-lg border border-rose-100 bg-rose-50 px-2 py-1.5 text-[10px] text-rose-700">
                <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {selected && !selectedIsListed && (
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="flex w-full items-start gap-2 rounded-lg bg-sky-50 px-2.5 py-2 text-left"
              >
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600" />
                <span className="min-w-0">
                  <span className="block truncate font-mono text-[11px] text-slate-700">
                    {selected}
                  </span>
                  <span className="block text-[10px] text-slate-400">
                    selected
                  </span>
                </span>
              </button>
            )}

            {listed.map((model) => {
              const active = model.id === displayed;
              return (
                <button
                  key={model.id}
                  type="button"
                  onClick={() => choose(model.id)}
                  title={model.id}
                  className={`flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left transition hover:bg-slate-50 ${
                    active ? "bg-sky-50/60" : ""
                  }`}
                >
                  <Check
                    className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                      active ? "text-sky-600" : "text-transparent"
                    }`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-mono text-[11px] text-slate-700">
                      {model.id}
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-1">
                      {model.name && (
                        <span className="truncate text-[10px] text-slate-400">
                          {model.name}
                        </span>
                      )}
                      {model.contextLength !== undefined && (
                        <span className="rounded-full border border-slate-200 bg-white px-1.5 py-px font-mono text-[9px] text-slate-500">
                          {Math.round(model.contextLength / 1024)}k ctx
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              );
            })}

            {!loading && !error && listed.length === 0 && (
              <div className="px-2.5 py-3 text-[11px] text-slate-500">
                {models.length === 0
                  ? "No text models reported by OpenRouter."
                  : "No models match your search."}
              </div>
            )}
          </div>

          <div className="border-t border-slate-100 px-3 py-1.5 text-[9px] text-slate-400">
            Used by Run Graph, guardrails, and node execution via OpenRouter.
            The Manifest Agent uses the Claude Code CLI.
          </div>
        </div>
      )}
    </div>
  );
}
