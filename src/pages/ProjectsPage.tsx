import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Database,
  FolderOpen,
  Loader2,
  Network,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  listProjects,
  normalizeProjectSlug,
  trashProject,
  updateProjectMetadata,
  type ProjectSummary,
} from "../lib/runtimeDb";

function humanize(value: string): string {
  return value
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function formatWhen(value: string | undefined): string {
  if (!value) return "No runs yet";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export default function ProjectsPage() {
  const navigate = useNavigate();
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<ProjectSummary | null>(null);
  const [deleteTarget, setDeleteTarget] =
    useState<ProjectSummary | null>(null);
  const [trashing, setTrashing] = useState(false);
  const [trashError, setTrashError] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editHarnessModel, setEditHarnessModel] = useState("");
  const [savingMetadata, setSavingMetadata] = useState(false);
  const [metadataError, setMetadataError] = useState<string | null>(null);

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      setProjects(await listProjects());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const uniqueSlug = (title: string): string => {
    const base = normalizeProjectSlug(title);
    if (!title.trim()) return "";

    let candidate = base;
    let suffix = 2;
    while (projects.some((project) => project.project === candidate)) {
      candidate = `${base}-${suffix++}`;
    }
    return candidate;
  };

  const newSlug = uniqueSlug(newTitle);

  const createProject = async () => {
    if (!newTitle.trim() || creating) return;
    const slug = uniqueSlug(newTitle);
    if (!slug) return;

    setCreating(true);
    setError(null);
    try {
      await updateProjectMetadata(slug, {
        title: newTitle.trim(),
        description: newDescription.trim(),
        slug,
      });
      navigate(`/editor/${slug}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCreating(false);
    }
  };

  const openDelete = (project: ProjectSummary) => {
    setDeleteTarget(project);
    setTrashError(null);
  };

  const confirmTrash = async () => {
    if (!deleteTarget || trashing) return;
    setTrashing(true);
    setTrashError(null);
    try {
      await trashProject(deleteTarget.project);
      setDeleteTarget(null);
      await refresh();
    } catch (err) {
      setTrashError((err as Error).message);
    } finally {
      setTrashing(false);
    }
  };

  const openMetadata = (project: ProjectSummary) => {
    setEditing(project);
    setEditTitle(project.title ?? humanize(project.project));
    setEditDescription(project.description ?? "");
    setEditHarnessModel(project.harnessModel ?? "");
    setMetadataError(null);
  };

  const saveMetadata = async () => {
    if (!editing || savingMetadata) return;
    setSavingMetadata(true);
    setMetadataError(null);
    try {
      await updateProjectMetadata(editing.project, {
        title: editTitle,
        description: editDescription,
        harnessModel: editHarnessModel,
      });
      setEditing(null);
      await refresh();
    } catch (err) {
      setMetadataError((err as Error).message);
    } finally {
      setSavingMetadata(false);
    }
  };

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
          to="/editor/lead-scoring-flow"
          className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-700"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Open sample
        </Link>
      </header>

      <main className="mx-auto max-w-6xl px-6 pb-20">
        <div className="flex flex-wrap items-end justify-between gap-4 py-8">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Projects
            </h1>
            <p className="mt-1.5 max-w-xl text-sm leading-6 text-slate-500">
              Each project keeps its manifest, typed memory, and run history in
              its own <code>data/&lt;project-id&gt;/json</code> folder.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void refresh()}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />
            Refresh
          </button>
        </div>

        <section className="mb-5 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <Plus className="h-3.5 w-3.5 text-slate-400" />
            New project
          </div>

          <div className="mt-3 grid gap-2 md:grid-cols-2">
            <label className="block">
              <span className="text-[10px] font-medium text-slate-500">
                Title
              </span>
              <input
                value={newTitle}
                onChange={(event) => setNewTitle(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void createProject();
                }}
                placeholder="Support Triage"
                maxLength={200}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
              />
            </label>

            <label className="block">
              <span className="text-[10px] font-medium text-slate-500">
                Description
              </span>
              <input
                value={newDescription}
                onChange={(event) => setNewDescription(event.target.value)}
                placeholder="What does this project do?"
                maxLength={2000}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
              />
            </label>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-[10px] text-slate-400">
              slug:{" "}
              <span className="text-slate-700">
                {newSlug || "your-project"}
              </span>{" "}
              · data/{newSlug || "your-project"}/json
            </p>

            <button
              type="button"
              onClick={() => void createProject()}
              disabled={!newTitle.trim() || creating}
              className="flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-sky-600/20 transition hover:bg-sky-500 disabled:opacity-40"
            >
              {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Create project
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </section>

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading && projects.length === 0 ? (
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-8 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading projects...
          </div>
        ) : projects.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <FolderOpen className="mx-auto h-8 w-8 text-slate-300" />
            <h2 className="mt-3 text-sm font-semibold text-slate-800">
              No projects yet
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-[12px] leading-6 text-slate-500">
              Create a project above, or open the sample to start with a
              working lead-scoring flow.
            </p>
            <Link
              to="/editor/lead-scoring-flow"
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Open the sample
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((project) => (
              <div
                key={project.project}
                className="group flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-sky-200 hover:shadow-md"
              >
                <div className="flex items-start justify-between gap-2">
                  <Link
                    to={`/editor/${project.project}`}
                    className="min-w-0 flex-1"
                  >
                    <h2 className="truncate text-sm font-semibold text-slate-900">
                      {project.title ?? humanize(project.project)}
                    </h2>
                    <p className="mt-0.5 truncate font-mono text-[10px] text-slate-400">
                      {project.slug ?? project.project}
                    </p>
                  </Link>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      title="Edit project metadata"
                      onClick={() => openMetadata(project)}
                      className="rounded-md p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Move project to trash"
                      onClick={() => openDelete(project)}
                      className="rounded-md p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {project.description && (
                  <p className="mt-2 line-clamp-2 text-[11px] leading-5 text-slate-500">
                    {project.description}
                  </p>
                )}

                <div className="mt-4 flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-600">
                    {project.runs} run{project.runs === 1 ? "" : "s"}
                  </span>
                  <span className="truncate rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-emerald-700">
                    <Database className="mr-1 inline h-2.5 w-2.5" />
                    data/{project.project}/json
                  </span>
                </div>

                <div className="mt-3 flex items-center justify-between gap-2">
                  <p className="text-[10px] text-slate-400">
                    Updated {formatWhen(project.updatedAt)}
                  </p>
                  <Link
                    to={`/editor/${project.project}`}
                    className="flex shrink-0 items-center gap-1 text-[11px] font-medium text-sky-700 transition hover:text-sky-600"
                  >
                    Open
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/25 p-4"
          onMouseDown={() => {
            if (!savingMetadata) setEditing(null);
          }}
        >
          <div
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-2xl"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Edit project metadata
                </h2>
                <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                  {editing.project}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                disabled={savingMetadata}
                className="rounded p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <label className="mt-4 block">
              <span className="text-[11px] font-medium text-slate-600">
                Project name
              </span>
              <input
                value={editTitle}
                onChange={(event) => setEditTitle(event.target.value)}
                maxLength={200}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
                placeholder="Project name"
              />
            </label>

            <label className="mt-3 block">
              <span className="text-[11px] font-medium text-slate-600">
                Description
              </span>
              <textarea
                value={editDescription}
                onChange={(event) =>
                  setEditDescription(event.target.value)
                }
                maxLength={2000}
                rows={4}
                className="mt-1 w-full resize-none rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
                placeholder="What is this project for?"
              />
            </label>

            <label className="mt-3 block">
              <span className="text-[11px] font-medium text-slate-600">
                Harness model
              </span>
              <input
                value={editHarnessModel}
                onChange={(event) =>
                  setEditHarnessModel(event.target.value)
                }
                maxLength={200}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-[12px] text-slate-800 outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
                placeholder="unsloth/Qwen4-35B-A3B-MLX-4bit"
              />
              <span className="mt-1 block text-[10px] text-slate-400">
                Used by `slug: harness` nodes. Leave blank to use the server
                default.
              </span>
            </label>

            {metadataError && (
              <div className="mt-3 flex items-start gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{metadataError}</span>
              </div>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                disabled={savingMetadata}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void saveMetadata()}
                disabled={savingMetadata}
                className="flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-sky-500 disabled:opacity-50"
              >
                {savingMetadata && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                Save metadata
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/25 p-4"
          onMouseDown={() => {
            if (!trashing) setDeleteTarget(null);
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
                  Move project to trash?
                </h2>
                <p className="mt-1 text-[12px] leading-5 text-slate-500">
                  <span className="font-medium text-slate-700">
                    {deleteTarget.title ?? humanize(deleteTarget.project)}
                  </span>{" "}
                  will be moved out of the project list.
                </p>
              </div>
            </div>

            <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-5 text-amber-800">
              Nothing is removed from disk. The whole{" "}
              <code>data/{deleteTarget.project}</code> folder — manifest,
              metadata, memory, runs, and workspace files — is moved to{" "}
              <code>data/.trash</code>, so it can be recovered manually.
            </div>

            {trashError && (
              <div className="mt-3 flex items-start gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{trashError}</span>
              </div>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={trashing}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmTrash()}
                disabled={trashing}
                className="flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-500 disabled:opacity-50"
              >
                {trashing && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                Move to trash
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
