export interface WorkspaceFile {
  path: string;
  size: number;
  updatedAt: string;
}

export interface WorkspaceListing {
  project: string;
  directory: string;
  files: WorkspaceFile[];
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
  const response = await fetch(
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

  const response = await fetch("/api/workspace", {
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

  const response = await fetch("/api/workspace", {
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
  const response = await fetch(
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
  const response = await fetch("/api/workspace-open", {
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

export function workspaceFileUrl(project: string, filePath: string): string {
  return `/api/workspace?project=${encodeURIComponent(
    project
  )}&path=${encodeURIComponent(filePath)}`;
}
