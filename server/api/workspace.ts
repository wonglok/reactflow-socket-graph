import { defineHandler } from "nitro";
import {
  JsonDbError,
} from "../jsonDatabase";
import {
  MAX_UPLOAD_BYTES,
  copyWorkspacePaths,
  createWorkspaceFolder,
  deleteWorkspacePath,
  deleteWorkspacePaths,
  extractWorkspaceZip,
  listWorkspace,
  moveWorkspacePaths,
  readWorkspaceFile,
  renameWorkspacePaths,
  saveWorkspaceFiles,
  workspaceMimeType,
  type WorkspaceRenameItem,
  type WorkspaceUpload,
} from "../workspace";
import path from "node:path";

function json(
  payload: unknown,
  status = 200,
  headers: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...headers,
    },
  });
}

function isFile(value: unknown): value is File {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as File).arrayBuffer === "function" &&
    typeof (value as File).size === "number"
  );
}

function errorStatus(error: unknown): number {
  return error instanceof JsonDbError ? 400 : 500;
}

/**
 * Workspace storage for one project.
 * GET    /api/workspace?project=id            -> list files/folders
 * GET    /api/workspace?project=id&path=...   -> download a file
 * POST   /api/workspace                       -> upload files/folder/zip (multipart)
 *        /api/workspace (JSON)                -> copy/move/rename/delete/mkdir
 * DELETE /api/workspace?project=id&path=...   -> delete a file or folder
 */
export default defineHandler(async (event) => {
  const method = event.req.method.toUpperCase();
  const url = new URL(event.req.url);

  if (method === "GET") {
    const project = url.searchParams.get("project") ?? "";
    const filePath = url.searchParams.get("path");

    try {
      if (filePath) {
        const file = await readWorkspaceFile(project, filePath);
        const filename = path.basename(file.path);
        return new Response(file.data, {
          headers: {
            "Content-Type": workspaceMimeType(file.path),
            "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(
              filename
            )}`,
            "Cache-Control": "no-store",
          },
        });
      }

      return json(await listWorkspace(project));
    } catch (error) {
      return json({ error: (error as Error).message }, errorStatus(error));
    }
  }

  if (method === "DELETE") {
    const project = url.searchParams.get("project") ?? "";
    const filePath = url.searchParams.get("path") ?? "";

    try {
      return json(await deleteWorkspacePath(project, filePath));
    } catch (error) {
      return json({ error: (error as Error).message }, errorStatus(error));
    }
  }

  if (method !== "POST") {
    return json(
      {
        error:
          "Use GET to list/download, POST to upload or run file actions, or DELETE to remove.",
      },
      405,
      { Allow: "GET, POST, DELETE" }
    );
  }

  const contentType = event.req.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    let body: Record<string, unknown>;
    try {
      body = (await event.req.json()) as Record<string, unknown>;
    } catch {
      return json({ error: "Request body must be valid JSON." }, 400);
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return json({ error: "Request body must be a JSON object." }, 400);
    }

    const project =
      typeof body.project === "string" ? body.project.trim() : "";
    const action = typeof body.action === "string" ? body.action : "";
    const paths = Array.isArray(body.paths)
      ? body.paths.filter((item): item is string => typeof item === "string")
      : [];
    const destination =
      typeof body.destination === "string" ? body.destination : "";
    const pathValue = typeof body.path === "string" ? body.path : "";
    const renames: WorkspaceRenameItem[] = Array.isArray(body.renames)
      ? body.renames
          .filter(
            (item): item is Record<string, unknown> =>
              typeof item === "object" && item !== null
          )
          .map((item) => ({
            path: typeof item.path === "string" ? item.path : "",
            newName: typeof item.newName === "string" ? item.newName : "",
          }))
      : [];

    try {
      if (action === "copy") {
        return json(await copyWorkspacePaths(project, paths, destination));
      }
      if (action === "move") {
        return json(await moveWorkspacePaths(project, paths, destination));
      }
      if (action === "rename") {
        return json(await renameWorkspacePaths(project, renames));
      }
      if (action === "delete") {
        return json(await deleteWorkspacePaths(project, paths));
      }
      if (action === "mkdir") {
        return json(await createWorkspaceFolder(project, pathValue));
      }
      return json({ error: `Unknown workspace action "${action}".` }, 400);
    } catch (error) {
      return json({ error: (error as Error).message }, errorStatus(error));
    }
  }

  const contentLength = Number(
    event.req.headers.get("content-length") ?? "0"
  );
  if (
    Number.isFinite(contentLength) &&
    contentLength > MAX_UPLOAD_BYTES + 1_000_000
  ) {
    return json({ error: "Upload is too large (max 30 MB)." }, 413);
  }

  let form: FormData;
  try {
    form = await event.req.formData();
  } catch {
    return json({ error: "Expected a multipart/form-data upload." }, 400);
  }

  const projectValue = form.get("project");
  const project = typeof projectValue === "string" ? projectValue : "";

  try {
    const zip = form.get("zip");
    if (isFile(zip) && zip.size > 0) {
      const result = await extractWorkspaceZip(
        project,
        new Uint8Array(await zip.arrayBuffer())
      );
      return json({ ok: true, ...result });
    }

    let relativePaths: unknown = [];
    const rawPaths = form.get("paths");
    if (typeof rawPaths === "string") {
      try {
        relativePaths = JSON.parse(rawPaths);
      } catch {
        return json({ error: '"paths" must be a JSON array.' }, 400);
      }
    }
    if (!Array.isArray(relativePaths)) {
      return json({ error: '"paths" must be a JSON array.' }, 400);
    }

    const fileValues = form.getAll("files");
    const uploads: WorkspaceUpload[] = [];

    for (const [index, value] of fileValues.entries()) {
      if (!isFile(value)) continue;
      const relative = relativePaths[index];
      uploads.push({
        path:
          typeof relative === "string" && relative.trim()
            ? relative
            : value.name,
        data: new Uint8Array(await value.arrayBuffer()),
      });
    }

    if (uploads.length === 0) {
      return json({ error: "No files were included in the upload." }, 400);
    }

    const result = await saveWorkspaceFiles(project, uploads);
    return json({ ok: true, ...result });
  } catch (error) {
    return json({ error: (error as Error).message }, errorStatus(error));
  }
});
