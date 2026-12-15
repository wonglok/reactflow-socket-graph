import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  FolderOpen,
  Loader2,
  Network,
  RefreshCw,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import type { TrashItem } from "../lib/trash";
import { useTrashStore } from "../store/useTrashStore";

function humanize(value: string): string {
  return value
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function formatWhen(value: string | undefined): string {
  if (!value) return "Unknown date";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function itemTitle(item: TrashItem): string {
  return item.title?.trim() || humanize(item.project);
}

export default function TrashBucketPage() {
  const items = useTrashStore((state) => state.items);
  const loading = useTrashStore((state) => state.loading);
  const busy = useTrashStore((state) => state.busy);
  const error = useTrashStore((state) => state.error);
  const notice = useTrashStore((state) => state.notice);
  const selectedIds = useTrashStore((state) => state.selectedIds);
  const load = useTrashStore((state) => state.load);
  const toggle = useTrashStore((state) => state.toggle);
  const toggleAll = useTrashStore((state) => state.toggleAll);
  const restoreSelected = useTrashStore((state) => state.restoreSelected);
  const deleteSelected = useTrashStore((state) => state.deleteSelected);
  const clearMessages = useTrashStore((state) => state.clearMessages);

  const [confirmDelete, setConfirmDelete] = useState<{
    ids: string[];
    label?: string;
  } | null>(null);

  const selectAllRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedCount = useMemo(
    () =>
      items.reduce(
        (count, item) => count + (selectedSet.has(item.id) ? 1 : 0),
        0
      ),
    [items, selectedSet]
  );
  const allSelected = items.length > 0 && selectedCount === items.length;
  const someSelected = selectedCount > 0 && !allSelected;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someSelected;
    }
  }, [someSelected]);

  const openBulkDelete = () => {
    const ids = items
      .filter((item) => selectedSet.has(item.id))
      .map((item) => item.id);
    if (ids.length === 0 || busy) return;
    setConfirmDelete({ ids });
  };

  const confirmPermanentDelete = async () => {
    if (!confirmDelete || busy) return;
    const ids = confirmDelete.ids;
    await deleteSelected(ids);
    setConfirmDelete(null);
  };

  const confirmCount = confirmDelete?.ids.length ?? 0;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-3">
          <Link
            to="/"
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Home
          </Link>
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-600 text-white shadow-md shadow-sky-600/20">
              <Network className="h-4 w-4" />
            </div>
            <span className="text-sm font-semibold">Graph Idea</span>
          </div>
        </div>

        <Link
          to="/projects"
          className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-700"
        >
          <FolderOpen className="h-3.5 w-3.5" />
          Projects
        </Link>
      </header>

      <main className="mx-auto max-w-6xl px-6 pb-20">
        <div className="py-8">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Trash bucket
          </h1>
          <p className="mt-1.5 max-w-xl text-sm leading-6 text-slate-500">
            Deleted projects are kept in <code>data/.trash</code> until you
            restore them or permanently delete them. Restoring puts the project
            folder back into the project list.
          </p>
        </div>

        <section className="mb-5 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  ref={selectAllRef}
                  type="checkbox"
                  checked={allSelected}
                  onChange={() => toggleAll()}
                  disabled={items.length === 0 || loading || busy}
                  className="h-4 w-4 cursor-pointer accent-sky-600 disabled:cursor-not-allowed disabled:opacity-40"
                />
                Select all
              </label>
              <span className="text-[11px] text-slate-500">
                {selectedCount} selected
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void load()}
                disabled={loading || busy}
                className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                />
                Refresh
              </button>

              <button
                type="button"
                onClick={() => void restoreSelected()}
                disabled={selectedCount === 0 || busy}
                className="flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm shadow-sky-600/20 transition hover:bg-sky-500 disabled:opacity-40"
              >
                {busy && confirmDelete === null && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                {!busy || confirmDelete !== null ? (
                  <RotateCcw className="h-3.5 w-3.5" />
                ) : null}
                Restore selected
              </button>

              <button
                type="button"
                onClick={openBulkDelete}
                disabled={selectedCount === 0 || busy}
                className="flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm shadow-rose-600/20 transition hover:bg-rose-500 disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete permanently
              </button>
            </div>
          </div>
        </section>

        {error && (
          <div className="mb-4 flex items-start justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            <div className="flex min-w-0 items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={clearMessages}
              title="Dismiss"
              className="shrink-0 rounded p-0.5 text-rose-400 transition hover:bg-rose-100 hover:text-rose-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {notice && (
          <div className="mb-4 flex items-start justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
            <div className="flex min-w-0 items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{notice}</span>
            </div>
            <button
              type="button"
              onClick={clearMessages}
              title="Dismiss"
              className="shrink-0 rounded p-0.5 text-emerald-500 transition hover:bg-emerald-100 hover:text-emerald-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {loading && items.length === 0 ? (
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-8 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading trash...
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <Trash2 className="mx-auto h-8 w-8 text-slate-300" />
            <h2 className="mt-3 text-sm font-semibold text-slate-800">
              Trash bucket is empty
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-[12px] leading-6 text-slate-500">
              Projects you move to trash from the Projects page will appear
              here so you can restore or permanently delete them.
            </p>
            <Link
              to="/projects"
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Back to Projects
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {items.map((item) => {
              const title = itemTitle(item);
              const isSelected = selectedSet.has(item.id);

              return (
                <article
                  key={item.id}
                  className={`flex items-start gap-3 rounded-xl border bg-white p-4 shadow-sm transition ${
                    isSelected
                      ? "border-sky-300 ring-1 ring-sky-100"
                      : "border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggle(item.id)}
                    disabled={busy}
                    aria-label={`Select ${title}`}
                    className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-sky-600 disabled:cursor-not-allowed disabled:opacity-40"
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h2 className="truncate text-sm font-semibold text-slate-900">
                          {title}
                        </h2>
                        <p className="mt-0.5 truncate font-mono text-[10px] text-slate-400">
                          {item.project}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          title="Restore project"
                          aria-label={`Restore ${title}`}
                          onClick={() => void restoreSelected([item.id])}
                          disabled={busy}
                          className="rounded-md p-1.5 text-slate-400 transition hover:bg-emerald-50 hover:text-emerald-600 disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-slate-400"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Delete permanently"
                          aria-label={`Delete ${title} permanently`}
                          onClick={() => {
                            if (busy) return;
                            setConfirmDelete({ ids: [item.id], label: title });
                          }}
                          disabled={busy}
                          className="rounded-md p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-slate-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {item.description && (
                      <p className="mt-2 text-[11px] leading-5 text-slate-500">
                        {item.description}
                      </p>
                    )}

                    {item.conflict && (
                      <div className="mt-2.5 flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] leading-5 text-amber-800">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>
                          A project with this name already exists — restore may
                          fail until renamed/deleted.
                        </span>
                      </div>
                    )}

                    <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-600">
                        <Clock className="h-2.5 w-2.5" />
                        Deleted {formatWhen(item.deletedAt)}
                      </span>
                      <span className="inline-flex max-w-full items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-slate-500">
                        <FolderOpen className="h-2.5 w-2.5 shrink-0" />
                        <span className="truncate">{item.directory}</span>
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/25 p-4"
          onMouseDown={() => {
            if (!busy) setConfirmDelete(null);
          }}
        >
          <div
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-2xl"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-rose-50 text-rose-600">
                <Trash2 className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-900">
                  Delete permanently?
                </h2>
                <p className="mt-1 text-[12px] leading-5 text-slate-500">
                  You are about to permanently delete{" "}
                  <span className="font-medium text-slate-700">
                    {confirmCount} item{confirmCount === 1 ? "" : "s"}
                  </span>
                  {confirmDelete.label ? (
                    <>
                      {" "}
                      (
                      <span className="font-medium text-slate-700">
                        {confirmDelete.label}
                      </span>
                      )
                    </>
                  ) : null}{" "}
                  from the trash bucket.
                </p>
              </div>
            </div>

            <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] leading-5 text-rose-800">
              This action is irreversible. The{" "}
              <code>data/.trash</code> folder
              {confirmCount === 1 ? "" : "s"} and all of their files will be
              removed from disk and cannot be recovered.
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                disabled={busy}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmPermanentDelete()}
                disabled={busy}
                className="flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-500 disabled:opacity-50"
              >
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Delete permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
