import { spawn } from "node:child_process";
import {
  cp,
  lstat,
  mkdir,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { unzipSync } from "fflate";
import { JsonDbError, normalizeProjectSlug } from "./jsonDatabase";

/**
 * Per-project workspace: data/<project>/workspace/**
 *
 * Uploads accept individual files, folder picks (relative paths), and ZIP
 * archives. Every path is normalised and confined to the workspace directory.
 */

export const MAX_UPLOAD_BYTES = 30 * 1024 * 1024;
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const MAX_TOTAL_BYTES = 100 * 1024 * 1024;
export const MAX_FILES = 2_000;

export interface WorkspaceFile {
  path: string;
  size: number;
  updatedAt: string;
}

export interface WorkspaceListing {
  project: string;
  directory: string;
  files: WorkspaceFile[];
  folders: string[];
}

function displayPath(directory: string): string {
  return path
    .relative(process.cwd(), directory)
    .split(path.sep)
    .join("/");
}

function workspacePaths(rawProject: string): {
  project: string;
  directory: string;
} {
  const project = normalizeProjectSlug(rawProject);
  if (!project) {
    throw new JsonDbError("A non-empty project id is required.");
  }

  const root = path.resolve(process.env.GRAPH_DATA_DIR?.trim() || "data");
  const directory = path.join(root, project, "workspace");
  const relative = path.relative(root, directory);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new JsonDbError(`Invalid project id "${rawProject}".`);
  }

  return { project, directory };
}

/** Convert an uploaded/zip path to a safe workspace-relative path. */
export function safeWorkspacePath(raw: string): string {
  let value = String(raw ?? "").replace(/\\/g, "/").trim();
  value = value.replace(/^\.\/+/, "");

  if (!value) {
    throw new JsonDbError("A non-empty file path is required.");
  }
  if (value.length > 500) {
    throw new JsonDbError("File path is too long (max 500 characters).");
  }
  if (path.isAbsolute(value) || /^[A-Za-z]:/.test(value)) {
    throw new JsonDbError(`Absolute paths are not allowed: "${value}".`);
  }

  const segments = value.split("/");
  for (const segment of segments) {
    if (!segment || segment === "." || segment === "..") {
      throw new JsonDbError(`Invalid path segment in "${value}".`);
    }
    if (segment.length > 255 || segment.includes("\0")) {
      throw new JsonDbError(`Invalid file name in "${value}".`);
    }
  }

  return segments.join("/");
}

async function assertInsideWorkspace(
  workspaceRoot: string,
  directory: string
): Promise<void> {
  const realRoot = await realpath(workspaceRoot);
  const realDirectory = await realpath(directory);
  if (
    realDirectory !== realRoot &&
    !realDirectory.startsWith(`${realRoot}${path.sep}`)
  ) {
    throw new JsonDbError("That path escapes the project workspace.");
  }
}

async function writeSafeFile(
  workspaceRoot: string,
  relativePath: string,
  data: Uint8Array
): Promise<void> {
  const target = path.join(workspaceRoot, relativePath);
  const parent = path.dirname(target);

  await mkdir(parent, { recursive: true });
  await assertInsideWorkspace(workspaceRoot, parent);

  try {
    const info = await lstat(target);
    if (info.isSymbolicLink() || !info.isFile()) {
      throw new JsonDbError(
        `Refusing to overwrite non-file "${relativePath}".`
      );
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }

  await writeFile(target, data);
}

/** Resolve (and create) the workspace directory used by harness sessions. */
export async function ensureWorkspaceDirectory(
  rawProject: string
): Promise<{ project: string; directory: string }> {
  const paths = workspacePaths(rawProject);
  await mkdir(paths.directory, { recursive: true });
  return paths;
}

/**
 * Open the workspace folder in the host file manager:
 * Finder on macOS, Explorer on Windows, xdg-open elsewhere.
 */
export async function openWorkspaceDirectory(
  rawProject: string
): Promise<{ project: string; directory: string; command: string }> {
  const { project, directory } = await ensureWorkspaceDirectory(rawProject);

  const platform = process.platform;
  const command =
    platform === "darwin"
      ? "open"
      : platform === "win32"
      ? "explorer.exe"
      : "xdg-open";

  await new Promise<void>((resolve, reject) => {
    const child = spawn(command, [directory], {
      detached: true,
      stdio: "ignore",
    });

    child.once("error", (error) => {
      reject(
        new JsonDbError(
          `Could not open the folder (${command}): ${error.message}`
        )
      );
    });
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });

  return { project, directory: displayPath(directory), command };
}

export async function listWorkspace(
  rawProject: string
): Promise<WorkspaceListing> {
  const { project, directory } = workspacePaths(rawProject);

  try {
    await stat(directory);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return {
        project,
        directory: displayPath(directory),
        files: [],
        folders: [],
      };
    }
    throw error;
  }

  const files: WorkspaceFile[] = [];
  const folders: string[] = [];

  const walk = async (current: string, prefix: string): Promise<void> => {
    if (files.length >= MAX_FILES) return;

    const entries = await readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      if (files.length >= MAX_FILES) return;
      if (entry.isSymbolicLink()) continue;
      // Hide dotfiles and dot-directories (e.g. .DS_Store, .eve) in the GUI.
      if (entry.name.startsWith(".")) continue;

      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      const absolute = path.join(current, entry.name);

      if (entry.isDirectory()) {
        folders.push(relative);
        await walk(absolute, relative);
        continue;
      }
      if (!entry.isFile()) continue;

      const info = await stat(absolute);
      files.push({
        path: relative,
        size: info.size,
        updatedAt: info.mtime.toISOString(),
      });
    }
  };

  await walk(directory, "");

  files.sort((a, b) => a.path.localeCompare(b.path));
  folders.sort((a, b) => a.localeCompare(b));
  return { project, directory: displayPath(directory), files, folders };
}

export interface WorkspaceUpload {
  path: string;
  data: Uint8Array;
}

/** Write a batch of individual files (also used by ZIP extraction). */
export async function saveWorkspaceFiles(
  rawProject: string,
  uploads: WorkspaceUpload[]
): Promise<WorkspaceListing & { saved: number }> {
  const { project, directory } = workspacePaths(rawProject);

  if (uploads.length > MAX_FILES) {
    throw new JsonDbError(`Too many files at once (max ${MAX_FILES}).`);
  }

  let total = 0;
  const prepared = uploads.map((upload) => {
    const relativePath = safeWorkspacePath(upload.path);
    const data = upload.data;

    if (data.byteLength > MAX_FILE_BYTES) {
      throw new JsonDbError(
        `"${relativePath}" is too large (max 25 MB per file).`
      );
    }
    total += data.byteLength;
    if (total > MAX_TOTAL_BYTES) {
      throw new JsonDbError("Upload is too large (max 100 MB total).");
    }

    return { relativePath, data };
  });

  await mkdir(directory, { recursive: true });

  for (const item of prepared) {
    await writeSafeFile(directory, item.relativePath, item.data);
  }

  return {
    ...(await listWorkspace(project)),
    saved: prepared.length,
  };
}

/** Extract a ZIP archive into the workspace (path-traversal safe). */
export async function extractWorkspaceZip(
  rawProject: string,
  archive: Uint8Array
): Promise<WorkspaceListing & { saved: number; skipped: number }> {
  if (archive.byteLength > MAX_UPLOAD_BYTES) {
    throw new JsonDbError("ZIP is too large (max 30 MB).");
  }

  let entryCount = 0;
  let declaredTotal = 0;
  let tooLarge = false;
  let tooMany = false;
  let skipped = 0;

  let unzipped: Record<string, Uint8Array>;
  try {
    unzipped = unzipSync(archive, {
      filter: (file) => {
        entryCount += 1;
        if (entryCount > MAX_FILES) {
          tooMany = true;
          return false;
        }

        const name = file.name.replace(/\\/g, "/");
        if (
          name.endsWith("/") ||
          name.startsWith("__MACOSX/") ||
          name.split("/").pop() === ".DS_Store"
        ) {
          skipped += 1;
          return false;
        }

        if (file.originalSize > MAX_FILE_BYTES) {
          tooLarge = true;
          return false;
        }

        declaredTotal += file.originalSize;
        if (declaredTotal > MAX_TOTAL_BYTES) {
          tooLarge = true;
          return false;
        }

        return true;
      },
    });
  } catch {
    throw new JsonDbError("Could not unzip that archive.");
  }

  if (tooMany) {
    throw new JsonDbError(`ZIP has too many entries (max ${MAX_FILES}).`);
  }
  if (tooLarge) {
    throw new JsonDbError(
      "ZIP contents are too large (max 25 MB per file, 100 MB total)."
    );
  }

  const uploads: WorkspaceUpload[] = Object.entries(unzipped).map(
    ([name, data]) => ({ path: name, data })
  );

  const result = await saveWorkspaceFiles(rawProject, uploads);
  return { ...result, skipped };
}

export async function readWorkspaceFile(
  rawProject: string,
  rawPath: string
): Promise<{ path: string; data: Buffer }> {
  const { directory } = workspacePaths(rawProject);
  const relativePath = safeWorkspacePath(rawPath);
  const target = path.join(directory, relativePath);

  try {
    await stat(directory);
    await assertInsideWorkspace(directory, path.dirname(target));
    const info = await lstat(target);
    if (info.isSymbolicLink() || !info.isFile()) {
      throw new JsonDbError("That workspace path is not a file.");
    }
  } catch (error) {
    if (error instanceof JsonDbError) throw error;
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new JsonDbError("File not found in the workspace.");
    }
    throw error;
  }

  return { path: relativePath, data: await readFile(target) };
}

export async function deleteWorkspacePath(
  rawProject: string,
  rawPath: string
): Promise<WorkspaceListing & { deleted: string }> {
  const { project, directory } = workspacePaths(rawProject);
  const relativePath = safeWorkspacePath(rawPath);
  const target = path.join(directory, relativePath);

  try {
    await assertInsideWorkspace(directory, path.dirname(target));
    await rm(target, { recursive: true, force: false });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new JsonDbError("File not found in the workspace.");
    }
    throw error;
  }

  return { ...(await listWorkspace(project)), deleted: relativePath };
}

function normalizeFolderPath(raw: string | null | undefined): string {
  const value = String(raw ?? "")
    .replace(/\\/g, "/")
    .trim()
    .replace(/^\.\/+/, "")
    .replace(/^\/+|\/+$/g, "");
  if (!value) return "";
  return safeWorkspacePath(value);
}

async function pathExists(target: string): Promise<boolean> {
  try {
    await lstat(target);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

async function resolveWorkspaceEntry(
  workspaceRoot: string,
  rawPath: string
): Promise<{ relative: string; absolute: string }> {
  const relative = safeWorkspacePath(rawPath);
  const absolute = path.join(workspaceRoot, relative);
  try {
    const info = await lstat(absolute);
    if (info.isSymbolicLink()) {
      throw new JsonDbError(`Refusing to operate on symlink "${relative}".`);
    }
  } catch (error) {
    if (error instanceof JsonDbError) throw error;
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new JsonDbError(`Workspace item "${relative}" was not found.`);
    }
    throw error;
  }
  await assertInsideWorkspace(workspaceRoot, path.dirname(absolute));
  return { relative, absolute };
}

async function resolveDestinationFolder(
  workspaceRoot: string,
  rawDestination: string | null | undefined
): Promise<{ relative: string; absolute: string }> {
  const relative = normalizeFolderPath(rawDestination);
  const absolute = relative ? path.join(workspaceRoot, relative) : workspaceRoot;
  try {
    const info = await lstat(absolute);
    if (!info.isDirectory() || info.isSymbolicLink()) {
      throw new JsonDbError(
        `Destination "${relative || "/"}" is not a folder.`
      );
    }
  } catch (error) {
    if (error instanceof JsonDbError) throw error;
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new JsonDbError(
        `Destination folder "${relative || "/"}" does not exist.`
      );
    }
    throw error;
  }
  await assertInsideWorkspace(workspaceRoot, absolute);
  return { relative, absolute };
}

/** Copy files/folders into a destination folder inside the workspace. */
export async function copyWorkspacePaths(
  rawProject: string,
  rawPaths: string[],
  rawDestination: string
): Promise<WorkspaceListing & { copied: number }> {
  const { project, directory } = workspacePaths(rawProject);
  if (!Array.isArray(rawPaths) || rawPaths.length === 0) {
    throw new JsonDbError("Select at least one item to copy.");
  }

  const destination = await resolveDestinationFolder(
    directory,
    rawDestination
  );
  const targets = new Set<string>();
  const prepared: Array<{
    source: string;
    target: string;
    relative: string;
  }> = [];

  for (const rawPath of rawPaths) {
    const entry = await resolveWorkspaceEntry(directory, String(rawPath));
    const name = path.basename(entry.absolute);
    const targetRelative = destination.relative
      ? `${destination.relative}/${name}`
      : name;
    const targetAbsolute = path.join(directory, targetRelative);

    if (targetRelative === entry.relative) {
      throw new JsonDbError(
        `"${entry.relative}" is already in that folder.`
      );
    }
    if (targetRelative.startsWith(`${entry.relative}/`)) {
      throw new JsonDbError(
        `Cannot copy "${entry.relative}" into itself.`
      );
    }
    if (targets.has(targetRelative)) {
      throw new JsonDbError(
        `Duplicate destination "${targetRelative}".`
      );
    }
    targets.add(targetRelative);
    if (await pathExists(targetAbsolute)) {
      throw new JsonDbError(`"${targetRelative}" already exists.`);
    }

    prepared.push({
      source: entry.absolute,
      target: targetAbsolute,
      relative: targetRelative,
    });
  }

  for (const item of prepared) {
    await cp(item.source, item.target, {
      recursive: true,
      force: false,
      errorOnExist: true,
    });
  }

  return { ...(await listWorkspace(project)), copied: prepared.length };
}

/** Move files/folders into a destination folder inside the workspace. */
export async function moveWorkspacePaths(
  rawProject: string,
  rawPaths: string[],
  rawDestination: string
): Promise<WorkspaceListing & { moved: number }> {
  const { project, directory } = workspacePaths(rawProject);
  if (!Array.isArray(rawPaths) || rawPaths.length === 0) {
    throw new JsonDbError("Select at least one item to move.");
  }

  const destination = await resolveDestinationFolder(
    directory,
    rawDestination
  );
  const targets = new Set<string>();
  const prepared: Array<{
    source: string;
    target: string;
    relative: string;
  }> = [];

  for (const rawPath of rawPaths) {
    const entry = await resolveWorkspaceEntry(directory, String(rawPath));
    const name = path.basename(entry.absolute);
    const targetRelative = destination.relative
      ? `${destination.relative}/${name}`
      : name;
    const targetAbsolute = path.join(directory, targetRelative);

    if (targetRelative === entry.relative) {
      throw new JsonDbError(
        `"${entry.relative}" is already in that folder.`
      );
    }
    if (targetRelative.startsWith(`${entry.relative}/`)) {
      throw new JsonDbError(
        `Cannot move "${entry.relative}" into itself.`
      );
    }
    if (targets.has(targetRelative)) {
      throw new JsonDbError(
        `Duplicate destination "${targetRelative}".`
      );
    }
    targets.add(targetRelative);
    if (await pathExists(targetAbsolute)) {
      throw new JsonDbError(`"${targetRelative}" already exists.`);
    }

    prepared.push({
      source: entry.absolute,
      target: targetAbsolute,
      relative: targetRelative,
    });
  }

  for (const item of prepared) {
    await rename(item.source, item.target);
  }

  return { ...(await listWorkspace(project)), moved: prepared.length };
}

export interface WorkspaceRenameItem {
  path: string;
  newName: string;
}

/** Rename files/folders in batch; supports name swaps via a temp phase. */
export async function renameWorkspacePaths(
  rawProject: string,
  items: WorkspaceRenameItem[]
): Promise<WorkspaceListing & { renamed: number }> {
  const { project, directory } = workspacePaths(rawProject);
  if (!Array.isArray(items) || items.length === 0) {
    throw new JsonDbError("Select at least one item to rename.");
  }

  const sourcePaths = new Set<string>();
  const targetPaths = new Set<string>();
  const prepared: Array<{
    source: string;
    sourceRelative: string;
    target: string;
    targetRelative: string;
  }> = [];

  for (const item of items) {
    const newName = String(item?.newName ?? "").trim();
    if (
      !newName ||
      newName === "." ||
      newName === ".." ||
      newName.includes("/") ||
      newName.includes("\\") ||
      newName.includes("\0")
    ) {
      throw new JsonDbError(`Invalid new name "${newName}".`);
    }

    const entry = await resolveWorkspaceEntry(directory, String(item.path));
    if (sourcePaths.has(entry.relative)) {
      throw new JsonDbError(`Duplicate selection "${entry.relative}".`);
    }
    sourcePaths.add(entry.relative);

    const parent = path.dirname(entry.relative);
    const targetRelative =
      parent === "." ? newName : `${parent}/${newName}`;
    if (targetPaths.has(targetRelative)) {
      throw new JsonDbError(`Duplicate new name "${targetRelative}".`);
    }
    targetPaths.add(targetRelative);

    prepared.push({
      source: entry.absolute,
      sourceRelative: entry.relative,
      target: path.join(directory, targetRelative),
      targetRelative,
    });
  }

  for (const item of prepared) {
    if (item.targetRelative === item.sourceRelative) continue;
    const exists = await pathExists(item.target);
    if (exists && !sourcePaths.has(item.targetRelative)) {
      throw new JsonDbError(`"${item.targetRelative}" already exists.`);
    }
  }

  const tempRenames: Array<{
    from: string;
    temp: string;
    target: string;
  }> = [];
  for (const [index, item] of prepared.entries()) {
    if (item.targetRelative === item.sourceRelative) continue;
    const parent = path.dirname(item.source);
    const temp = path.join(
      parent,
      `.rename-${process.pid}-${Date.now()}-${index}-${Math.random()
        .toString(36)
        .slice(2, 8)}`
    );
    await rename(item.source, temp);
    tempRenames.push({ from: item.source, temp, target: item.target });
  }

  for (const item of tempRenames) {
    await rename(item.temp, item.target);
  }

  return { ...(await listWorkspace(project)), renamed: tempRenames.length };
}

/** Delete multiple files/folders from the workspace. */
export async function deleteWorkspacePaths(
  rawProject: string,
  rawPaths: string[]
): Promise<WorkspaceListing & { deleted: string[] }> {
  const { project, directory } = workspacePaths(rawProject);
  if (!Array.isArray(rawPaths) || rawPaths.length === 0) {
    throw new JsonDbError("Select at least one item to delete.");
  }

  const entries: Array<{ relative: string; absolute: string }> = [];
  const seen = new Set<string>();
  for (const rawPath of rawPaths) {
    const entry = await resolveWorkspaceEntry(directory, String(rawPath));
    if (seen.has(entry.relative)) continue;
    seen.add(entry.relative);
    entries.push(entry);
  }

  // Delete deepest paths first so nested selections do not fail.
  entries.sort((a, b) => b.relative.length - a.relative.length);
  for (const entry of entries) {
    await rm(entry.absolute, { recursive: true, force: false });
  }

  return {
    ...(await listWorkspace(project)),
    deleted: entries.map((entry) => entry.relative),
  };
}

/** Create a folder inside the workspace (used by the explorer). */
export async function createWorkspaceFolder(
  rawProject: string,
  rawPath: string
): Promise<WorkspaceListing & { created: string }> {
  const { project, directory } = workspacePaths(rawProject);
  const relative = normalizeFolderPath(rawPath);
  if (!relative) {
    throw new JsonDbError("A folder name is required.");
  }

  const absolute = path.join(directory, relative);
  if (await pathExists(absolute)) {
    throw new JsonDbError(`Folder "${relative}" already exists.`);
  }
  const parent = path.dirname(absolute);
  try {
    const info = await lstat(parent);
    if (!info.isDirectory() || info.isSymbolicLink()) {
      throw new JsonDbError("Parent path is not a folder.");
    }
  } catch (error) {
    if (error instanceof JsonDbError) throw error;
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new JsonDbError("Parent folder does not exist.");
    }
    throw error;
  }
  await assertInsideWorkspace(directory, parent);
  await mkdir(absolute);

  return { ...(await listWorkspace(project)), created: relative };
}

const MIME_TYPES: Record<string, string> = {
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
};

export function workspaceMimeType(filePath: string): string {
  return (
    MIME_TYPES[path.extname(filePath).toLowerCase()] ??
    "application/octet-stream"
  );
}
