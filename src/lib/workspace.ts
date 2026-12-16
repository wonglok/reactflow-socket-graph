import { safeFetch } from "./safeFetch";

export interface WorkspaceFile {
  path: string;
  size: number;
  updatedAt: string;
}

export interface WorkspaceListing {
  project: string;
  directory: string;
  files: WorkspaceFile[];
  folders?: string[];
}

export interface WorkspaceUploadEntry {
  path: string;
  file: File;
}

async function readJson<T>(response: Response): Promise<T> {
  const payload = (await response.json().catch(() => ({}))) as {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(
      payload.error ?? `Workspace request failed (${response.status}).`
    );
  }
  return payload as T;
}

export async function listWorkspace(
  project: string,
  signal?: AbortSignal
): Promise<WorkspaceListing> {
  const response = await safeFetch(
    `/api/workspace?project=${encodeURIComponent(project)}`,
    { signal, cache: "no-store" }
  );
  return readJson<WorkspaceListing>(response);
}

export async function uploadWorkspaceEntries(
  project: string,
  entries: WorkspaceUploadEntry[],
  signal?: AbortSignal
): Promise<WorkspaceListing & { saved: number }> {
  const form = new FormData();
  form.set("project", project);
  form.set("paths", JSON.stringify(entries.map((entry) => entry.path)));

  for (const entry of entries) {
    form.append("files", entry.file, entry.file.name);
  }

  const response = await safeFetch("/api/workspace", {
    method: "POST",
    body: form,
    signal,
  });
  return readJson<WorkspaceListing & { saved: number }>(response);
}

export async function uploadWorkspaceZip(
  project: string,
  file: File,
  signal?: AbortSignal
): Promise<WorkspaceListing & { saved: number; skipped: number }> {
  const form = new FormData();
  form.set("project", project);
  form.append("zip", file, file.name);

  const response = await safeFetch("/api/workspace", {
    method: "POST",
    body: form,
    signal,
  });
  return readJson<WorkspaceListing & { saved: number; skipped: number }>(
    response
  );
}

export async function deleteWorkspaceFile(
  project: string,
  filePath: string,
  signal?: AbortSignal
): Promise<WorkspaceListing> {
  const response = await safeFetch(
    `/api/workspace?project=${encodeURIComponent(
      project
    )}&path=${encodeURIComponent(filePath)}`,
    { method: "DELETE", signal }
  );
  return readJson<WorkspaceListing>(response);
}

export async function openWorkspaceFolder(
  project: string,
  signal?: AbortSignal
): Promise<{ project: string; directory: string; command: string }> {
  const response = await safeFetch("/api/workspace-open", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ project }),
    signal,
  });
  return readJson<{
    ok: boolean;
    project: string;
    directory: string;
    command: string;
  }>(response);
}

async function postWorkspaceAction<T>(
  body: Record<string, unknown>,
  signal?: AbortSignal
): Promise<T> {
  const response = await safeFetch("/api/workspace", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  return readJson<T>(response);
}

export async function copyWorkspacePaths(
  project: string,
  paths: string[],
  destination: string,
  signal?: AbortSignal
): Promise<WorkspaceListing & { copied: number }> {
  return postWorkspaceAction(
    { project, action: "copy", paths, destination },
    signal
  );
}

export async function moveWorkspacePaths(
  project: string,
  paths: string[],
  destination: string,
  signal?: AbortSignal
): Promise<WorkspaceListing & { moved: number }> {
  return postWorkspaceAction(
    { project, action: "move", paths, destination },
    signal
  );
}

export async function renameWorkspacePaths(
  project: string,
  renames: Array<{ path: string; newName: string }>,
  signal?: AbortSignal
): Promise<WorkspaceListing & { renamed: number }> {
  return postWorkspaceAction(
    { project, action: "rename", renames },
    signal
  );
}

export async function deleteWorkspacePaths(
  project: string,
  paths: string[],
  signal?: AbortSignal
): Promise<WorkspaceListing & { deleted: string[] }> {
  return postWorkspaceAction(
    { project, action: "delete", paths },
    signal
  );
}

export async function createWorkspaceFolder(
  project: string,
  path: string,
  signal?: AbortSignal
): Promise<WorkspaceListing & { created: string }> {
  return postWorkspaceAction(
    { project, action: "mkdir", path },
    signal
  );
}

export function workspaceFileUrl(project: string, filePath: string): string {
  return `/api/workspace?project=${encodeURIComponent(
    project
  )}&path=${encodeURIComponent(filePath)}`;
}
