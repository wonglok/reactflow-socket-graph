import type { RuntimeMemorySnapshot } from "../types/graph";
import { safeFetch } from "./safeFetch";

export interface RuntimeRunNode {
  id: string;
  label?: string;
  handlerType?: string;
  status?: string;
  outputs?: Record<string, unknown>;
  error?: string;
}

export interface RuntimeRunRecord {
  id: string;
  startedAt: string;
  finishedAt: string;
  status: "success" | "error";
  waves: string[][];
  nodes: RuntimeRunNode[];
  error?: string;
}

export interface StoredRuntime {
  project: string;
  directory: string;
  updatedAt?: string;
  memory: RuntimeMemorySnapshot;
  runs: RuntimeRunRecord[];
  source?: string;
  title?: string;
  description?: string;
  harnessModel?: string;
  slug?: string;
}

export interface ProjectSummary {
  project: string;
  title?: string;
  description?: string;
  harnessModel?: string;
  slug?: string;
  updatedAt?: string;
  runs: number;
}

/** Normalize a project id or title into a safe folder name. */
export function normalizeProjectSlug(
  value: string | null | undefined
): string {
  return (
    (value ?? "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "untitled-project"
  );
}

/** Project folder name: graph title slug, e.g. "Lead Scoring Flow". */
export function projectSlugForTitle(
  title: string | null | undefined
): string {
  return normalizeProjectSlug(title);
}

export function emptyRuntimeMemory(): RuntimeMemorySnapshot {
  return { collections: {}, keyValues: {} };
}

async function readJson<T>(response: Response): Promise<T> {
  const payload = (await response.json().catch(() => ({}))) as {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(
      payload.error ?? `Runtime database request failed (${response.status}).`
    );
  }
  return payload as T;
}

export async function loadProjectRuntime(
  project: string,
  signal?: AbortSignal
): Promise<StoredRuntime> {
  const response = await safeFetch(
    `/api/runtime?project=${encodeURIComponent(project)}`,
    { signal, cache: "no-store" }
  );
  const data = await readJson<StoredRuntime>(response);
  return {
    project: data.project ?? project,
    directory: data.directory ?? `data/${project}/json`,
    updatedAt: data.updatedAt,
    memory: data.memory ?? emptyRuntimeMemory(),
    runs: Array.isArray(data.runs) ? data.runs : [],
    ...(typeof data.source === "string" ? { source: data.source } : {}),
    ...(typeof data.title === "string" ? { title: data.title } : {}),
    ...(typeof data.description === "string"
      ? { description: data.description }
      : {}),
    ...(typeof data.harnessModel === "string"
      ? { harnessModel: data.harnessModel }
      : {}),
    ...(typeof data.slug === "string" ? { slug: data.slug } : {}),
  };
}

export async function updateProjectMetadata(
  project: string,
  input: {
    title: string;
    description: string;
    harnessModel?: string;
    slug?: string;
  },
  signal?: AbortSignal
): Promise<void> {
  const response = await safeFetch("/api/projects", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ project, ...input }),
    signal,
  });
  await readJson<{ ok: boolean }>(response);
}

/** Move a project folder to data/.trash; it is never unlinked. */
export async function trashProject(
  project: string,
  signal?: AbortSignal
): Promise<{ project: string; trashedTo: string }> {
  const response = await safeFetch(
    `/api/projects?project=${encodeURIComponent(project)}`,
    { method: "DELETE", signal }
  );
  return readJson<{ ok: boolean; project: string; trashedTo: string }>(
    response
  );
}

export async function saveProjectSource(
  project: string,
  source: string,
  title: string | null | undefined,
  signal?: AbortSignal
): Promise<void> {
  const response = await safeFetch("/api/projects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      project,
      source,
      ...(title ? { title } : {}),
    }),
    signal,
  });
  await readJson<{ ok: boolean }>(response);
}

export async function listProjects(
  signal?: AbortSignal
): Promise<ProjectSummary[]> {
  const response = await safeFetch("/api/projects", {
    signal,
    cache: "no-store",
  });
  const data = await readJson<{ projects: ProjectSummary[] }>(response);
  return Array.isArray(data.projects) ? data.projects : [];
}

export async function saveProjectRuntime(
  project: string,
  request: { memory: RuntimeMemorySnapshot; run?: RuntimeRunRecord }
): Promise<void> {
  const response = await safeFetch("/api/runtime", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ project, ...request }),
  });
  await readJson<{ ok: boolean }>(response);
}
