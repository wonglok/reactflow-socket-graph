import { safeFetch } from "./safeFetch";

export interface TrashItem {
  /** Trash folder name, e.g. "lead-scoring-flow-2026-12-15T23-36-22-184Z". */
  id: string;
  /** Original project slug. */
  project: string;
  title?: string;
  description?: string;
  /** ISO date string. */
  deletedAt: string;
  /** Display path, e.g. "data/.trash/lead-scoring-flow-...". */
  directory: string;
  /** True if an active project with the same slug already exists. */
  conflict: boolean;
}

export interface TrashActionFailure {
  id: string;
  error: string;
}

export interface TrashActionResult {
  ok: boolean;
  restored?: string[];
  deleted?: string[];
  failed: TrashActionFailure[];
}

async function readJson<T>(response: Response): Promise<T> {
  const payload = (await response.json().catch(() => ({}))) as {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(payload.error ?? `Trash request failed (${response.status}).`);
  }
  return payload as T;
}

function asNonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0
    ? value
    : undefined;
}

function normalizeTrashItem(value: unknown): TrashItem | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const id = asNonEmptyString(record.id);
  if (!id) return null;

  const project = asNonEmptyString(record.project) ?? id;
  const title = asNonEmptyString(record.title);
  const description = asNonEmptyString(record.description);

  return {
    id,
    project,
    ...(title ? { title } : {}),
    ...(description ? { description } : {}),
    deletedAt: asNonEmptyString(record.deletedAt) ?? "",
    directory: asNonEmptyString(record.directory) ?? `data/.trash/${id}`,
    conflict: Boolean(record.conflict),
  };
}

function normalizeStringList(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.filter(
    (entry): entry is string =>
      typeof entry === "string" && entry.length > 0
  );
}

function normalizeFailures(value: unknown): TrashActionFailure[] {
  if (!Array.isArray(value)) return [];
  const failures: TrashActionFailure[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    const id = asNonEmptyString(record.id);
    if (!id) continue;
    failures.push({
      id,
      error: asNonEmptyString(record.error) ?? "Unknown error",
    });
  }
  return failures;
}

export async function listTrash(signal?: AbortSignal): Promise<TrashItem[]> {
  const response = await safeFetch("/api/trash", {
    signal,
    cache: "no-store",
  });
  const data = await readJson<{ items?: unknown }>(response);
  if (!Array.isArray(data.items)) return [];
  return data.items
    .map(normalizeTrashItem)
    .filter((item): item is TrashItem => item !== null);
}

async function postTrashAction(
  action: "restore" | "delete",
  ids: string[],
  signal?: AbortSignal
): Promise<TrashActionResult> {
  const response = await safeFetch("/api/trash", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ids }),
    signal,
  });
  const data = await readJson<{
    ok?: unknown;
    restored?: unknown;
    deleted?: unknown;
    failed?: unknown;
  }>(response);
  const restored = normalizeStringList(data.restored);
  const deleted = normalizeStringList(data.deleted);
  return {
    ok: Boolean(data.ok),
    ...(restored ? { restored } : {}),
    ...(deleted ? { deleted } : {}),
    failed: normalizeFailures(data.failed),
  };
}

export function restoreTrashItems(
  ids: string[],
  signal?: AbortSignal
): Promise<TrashActionResult> {
  return postTrashAction("restore", ids, signal);
}

export function deleteTrashPermanently(
  ids: string[],
  signal?: AbortSignal
): Promise<TrashActionResult> {
  return postTrashAction("delete", ids, signal);
}
