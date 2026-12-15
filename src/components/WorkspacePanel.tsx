import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Download,
  FileArchive,
  FileText,
  Folder,
  FolderOpen,
  FolderSearch,
  FolderUp,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  deleteWorkspaceFile,
  listWorkspace,
  openWorkspaceFolder,
  uploadWorkspaceEntries,
  uploadWorkspaceZip,
  workspaceFileUrl,
  type WorkspaceFile,
  type WorkspaceUploadEntry,
} from "../lib/workspace";

interface WorkspacePanelProps {
  projectId: string;
  onClose: () => void;
}

interface FolderNode {
  name: string;
  path: string;
  folders: FolderNode[];
  files: WorkspaceFile[];
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function folderButtonLabel(): string {
  if (typeof navigator === "undefined") return "Open folder";
  if (/Mac/i.test(navigator.userAgent)) return "Open in Finder";
  if (/Windows/i.test(navigator.userAgent)) return "Open in Explorer";
  return "Open folder";
}

function parentFolder(path: string): string {
  const index = path.lastIndexOf("/");
  return index === -1 ? "" : path.slice(0, index);
}

function baseName(path: string): string {
  const index = path.lastIndexOf("/");
  return index === -1 ? path : path.slice(index + 1);
}

function joinPath(folder: string, name: string): string {
  return folder ? `${folder}/${name}` : name;
}

function buildTree(files: WorkspaceFile[]): FolderNode {
  const root: FolderNode = { name: "Workspace", path: "", folders: [], files: [] };
  const folders = new Map<string, FolderNode>([["", root]]);

  const ensureFolder = (path: string): FolderNode => {
    const existing = folders.get(path);
    if (existing) return existing;
    const parent = ensureFolder(parentFolder(path));
    const node: FolderNode = {
      name: baseName(path),
      path,
      folders: [],
      files: [],
    };
    parent.folders.push(node);
    folders.set(path, node);
    return node;
  };

  for (const file of files) {
    const folder = ensureFolder(parentFolder(file.path));
    folder.files.push(file);
  }

  const sortFolder = (folder: FolderNode) => {
    folder.folders.sort((a, b) => a.name.localeCompare(b.name));
    folder.files.sort((a, b) => a.path.localeCompare(b.path));
    folder.folders.forEach(sortFolder);
  };
  sortFolder(root);
  return root;
}

function getFolder(root: FolderNode, path: string): FolderNode | null {
  if (!path) return root;
  let current = root;
  for (const segment of path.split("/")) {
    const next = current.folders.find((folder) => folder.name === segment);
    if (!next) return null;
    current = next;
  }
  return current;
}

function existingFolder(files: WorkspaceFile[], folder: string): string {
  let candidate = folder;
  while (candidate) {
    if (files.some((file) => file.path.startsWith(`${candidate}/`))) {
      return candidate;
    }
    candidate = parentFolder(candidate);
  }
  return "";
}

interface TreeNodeProps {
  node: FolderNode;
  depth: number;
  currentFolder: string;
  expanded: Record<string, boolean>;
  onToggle: (path: string) => void;
  onSelect: (path: string) => void;
}

function FolderTreeBranch({
  node,
  depth,
  currentFolder,
  expanded,
  onToggle,
  onSelect,
}: TreeNodeProps) {
  const isExpanded = Boolean(expanded[node.path]);
  const isSelected = currentFolder === node.path;

  return (
    <div>
      <div
        className={`flex items-center rounded-md pr-1 text-[10px] transition ${
          isSelected
            ? "bg-teal-50 text-teal-800"
            : "text-slate-600 hover:bg-slate-100"
        }`}
        style={{ paddingLeft: `${depth * 10 + 2}px` }}
      >
        <button
          type="button"
          title={isExpanded ? "Collapse folder" : "Expand folder"}
          aria-label={isExpanded ? "Collapse folder" : "Expand folder"}
          onClick={() => onToggle(node.path)}
          className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-200 hover:text-slate-600"
        >
          {isExpanded ? (
            <ChevronDown className="h-3 w-3" />
          ) : (
            <ChevronRight className="h-3 w-3" />
          )}
        </button>
        <button
          type="button"
          onClick={() => onSelect(node.path)}
          title={node.path || "Workspace root"}
          className="flex min-w-0 flex-1 items-center gap-1 py-1 text-left"
        >
          {isExpanded ? (
            <FolderOpen className="h-3 w-3 shrink-0 text-amber-500" />
          ) : (
            <Folder className="h-3 w-3 shrink-0 text-amber-500" />
          )}
          <span className="truncate font-mono">{node.name}</span>
        </button>
      </div>

      {isExpanded && (
        <div>
          {node.folders.map((child) => (
            <FolderTreeBranch
              key={child.path}
              node={child}
              depth={depth + 1}
              currentFolder={currentFolder}
              expanded={expanded}
              onToggle={onToggle}
              onSelect={onSelect}
            />
          ))}
          {node.files.map((file) => (
            <button
              key={file.path}
              type="button"
              title={file.path}
              onClick={() => onSelect(parentFolder(file.path))}
              style={{ paddingLeft: `${(depth + 1) * 10 + 22}px` }}
              className={`flex w-full items-center gap-1 rounded-md py-1 pr-1 text-left font-mono text-[10px] transition ${
                currentFolder === parentFolder(file.path)
                  ? "text-slate-700"
                  : "text-slate-500 hover:bg-slate-100"
              }`}
            >
              <FileText className="h-3 w-3 shrink-0 text-slate-400" />
              <span className="truncate">{baseName(file.path)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function WorkspacePanel({ projectId, onClose }: WorkspacePanelProps) {
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [directory, setDirectory] = useState(
    `data/${projectId}/workspace`
  );
  const [currentFolder, setCurrentFolder] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [openingFolder, setOpeningFolder] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);

  const tree = useMemo(() => buildTree(files), [files]);
  const activeFolder = getFolder(tree, currentFolder) ?? tree;
  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
  const visibleEntries = activeFolder.folders.length + activeFolder.files.length;

  const expandAncestors = (path: string) => {
    setExpanded((prev) => {
      const next = { ...prev };
      let cursor = path;
      while (cursor) {
        next[cursor] = true;
        cursor = parentFolder(cursor);
      }
      return next;
    });
  };

  const selectFolder = (path: string) => {
    setCurrentFolder(path);
    if (path) expandAncestors(path);
  };

  const applyListing = (
    nextFiles: WorkspaceFile[],
    nextDirectory?: string
  ) => {
    setFiles(nextFiles);
    if (nextDirectory) setDirectory(nextDirectory);
    setCurrentFolder((folder) => existingFolder(nextFiles, folder));
  };

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      const listing = await listWorkspace(projectId);
      applyListing(listing.files, listing.directory);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setFiles([]);
    setCurrentFolder("");
    setExpanded({});
    setNotice(null);
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  useEffect(() => {
    // `webkitdirectory` is not in React's JSX typings.
    folderInputRef.current?.setAttribute("webkitdirectory", "true");
    folderInputRef.current?.setAttribute("directory", "true");
  }, []);

  const uploadEntries = async (entries: WorkspaceUploadEntry[]) => {
    if (entries.length === 0 || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const listing = await uploadWorkspaceEntries(projectId, entries);
      applyListing(listing.files, listing.directory);
      setNotice(`Uploaded ${listing.saved} file${listing.saved === 1 ? "" : "s"}.`);
      if (currentFolder) expandAncestors(currentFolder);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const uploadZip = async (file: File) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const listing = await uploadWorkspaceZip(projectId, file);
      applyListing(listing.files, listing.directory);
      setNotice(
        `Unzipped ${listing.saved} file${listing.saved === 1 ? "" : "s"}.`
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleFileList = (list: FileList | null, folder: boolean) => {
    if (!list) return;
    const entries: WorkspaceUploadEntry[] = Array.from(list).map((file) => {
      const rawPath =
        (folder && (file as File & { webkitRelativePath?: string })
          .webkitRelativePath) ||
        file.name;
      return {
        path: joinPath(currentFolder, rawPath),
        file,
      };
    });
    void uploadEntries(entries);
  };

  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault();
    setDragActive(false);
    const dropped = Array.from(event.dataTransfer.files);
    if (dropped.length === 0) return;

    if (
      dropped.length === 1 &&
      dropped[0].name.toLowerCase().endsWith(".zip")
    ) {
      void uploadZip(dropped[0]);
      return;
    }

    void uploadEntries(
      dropped.map((file) => ({
        path: joinPath(currentFolder, file.name),
        file,
      }))
    );
  };

  const removePath = async (filePath: string, isFolder = false) => {
    if (busy) return;
    const label = isFolder ? "folder" : "file";
    if (!window.confirm(`Delete ${label} "${filePath}" from the workspace?`)) {
      return;
    }

    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const listing = await deleteWorkspaceFile(projectId, filePath);
      const leavesCurrent =
        currentFolder === filePath ||
        currentFolder.startsWith(`${filePath}/`);
      const nextFolder = leavesCurrent
        ? parentFolder(filePath)
        : currentFolder;
      applyListing(listing.files, listing.directory);
      setCurrentFolder(existingFolder(listing.files, nextFolder));
      setNotice(`Deleted ${filePath}.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const openFolder = async () => {
    if (openingFolder || busy) return;
    setOpeningFolder(true);
    setError(null);
    setNotice(null);
    try {
      await openWorkspaceFolder(projectId);
      setNotice("Opened the workspace folder.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setOpeningFolder(false);
    }
  };

  const crumbs = currentFolder ? currentFolder.split("/") : [];

  return (
    <aside className="flex h-full w-full min-w-0 flex-col rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2">
        <FolderOpen className="h-4 w-4 shrink-0 text-teal-600" />
        <div className="min-w-0">
          <div className="text-xs font-semibold text-slate-800">
            Project Workspace
          </div>
          <div className="truncate font-mono text-[9px] text-slate-400">
            {directory}
          </div>
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            title="Refresh workspace"
            onClick={() => void refresh()}
            disabled={loading || busy}
            className="rounded p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />
          </button>
          <button
            type="button"
            title="Close workspace"
            onClick={onClose}
            className="rounded p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="border-b border-slate-100 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[10px] font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
          >
            <Upload className="h-3 w-3" />
            Files
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => folderInputRef.current?.click()}
            className="flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[10px] font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
          >
            <FolderUp className="h-3 w-3" />
            Folder
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => zipInputRef.current?.click()}
            className="flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[10px] font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
          >
            <FileArchive className="h-3 w-3" />
            ZIP
          </button>
          <button
            type="button"
            onClick={() => void openFolder()}
            disabled={openingFolder || busy}
            title={folderButtonLabel()}
            className="ml-auto flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[10px] font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
          >
            {openingFolder ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <FolderSearch className="h-3 w-3" />
            )}
            {openingFolder ? "Opening..." : folderButtonLabel()}
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(event) => {
            handleFileList(event.target.files, false);
            event.target.value = "";
          }}
        />
        <input
          ref={folderInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(event) => {
            handleFileList(event.target.files, true);
            event.target.value = "";
          }}
        />
        <input
          ref={zipInputRef}
          type="file"
          accept=".zip,application/zip"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void uploadZip(file);
            event.target.value = "";
          }}
        />

        {busy && (
          <div className="mt-1.5 flex items-center gap-1.5 text-[10px] text-slate-500">
            <Loader2 className="h-3 w-3 animate-spin" />
            Working...
          </div>
        )}
        {notice && !error && (
          <div className="mt-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] text-emerald-700">
            {notice}
          </div>
        )}
        {error && (
          <div className="mt-1.5 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[10px] text-rose-700">
            {error}
          </div>
        )}
      </div>

      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        className={`flex min-h-0 flex-1 overflow-hidden border-t border-slate-100 ${
          dragActive ? "bg-teal-50/60 ring-1 ring-inset ring-teal-300" : ""
        }`}
      >
        {/* Left: file/folder tree */}
        <div className="w-[155px] shrink-0 overflow-auto border-r border-slate-100 bg-slate-50/60 py-1.5">
          <button
            type="button"
            onClick={() => selectFolder("")}
            className={`mb-0.5 flex w-full items-center gap-1 px-2 py-1 text-left font-mono text-[10px] transition ${
              currentFolder === ""
                ? "bg-teal-50 text-teal-800"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <FolderOpen className="h-3 w-3 shrink-0 text-amber-500" />
            <span className="truncate">Workspace</span>
          </button>

          {tree.folders.map((folder) => (
            <FolderTreeBranch
              key={folder.path}
              node={folder}
              depth={0}
              currentFolder={currentFolder}
              expanded={expanded}
              onToggle={(path) =>
                setExpanded((prev) => ({
                  ...prev,
                  [path]: !prev[path],
                }))
              }
              onSelect={selectFolder}
            />
          ))}

          {tree.files.map((file) => (
            <button
              key={file.path}
              type="button"
              title={file.path}
              onClick={() => selectFolder("")}
              className="flex w-full items-center gap-1 rounded-md py-1 pr-1 pl-5 text-left font-mono text-[10px] text-slate-500 transition hover:bg-slate-100"
            >
              <FileText className="h-3 w-3 shrink-0 text-slate-400" />
              <span className="truncate">{baseName(file.path)}</span>
            </button>
          ))}
        </div>

        {/* Right: current folder contents */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-white">
          <div className="flex flex-wrap items-center gap-0.5 border-b border-slate-100 px-2 py-1.5 text-[10px]">
            <button
              type="button"
              onClick={() => selectFolder("")}
              className={`rounded px-1 py-0.5 transition hover:bg-slate-100 ${
                currentFolder === "" ? "text-teal-700" : "text-slate-500"
              }`}
            >
              Workspace
            </button>
            {crumbs.map((segment, index) => {
              const path = crumbs.slice(0, index + 1).join("/");
              const active = index === crumbs.length - 1;
              return (
                <React.Fragment key={path}>
                  <ChevronRight className="h-2.5 w-2.5 shrink-0 text-slate-300" />
                  <button
                    type="button"
                    onClick={() => selectFolder(path)}
                    className={`truncate rounded px-1 py-0.5 font-mono transition hover:bg-slate-100 ${
                      active ? "text-teal-700" : "text-slate-500"
                    }`}
                  >
                    {segment}
                  </button>
                </React.Fragment>
              );
            })}
            <span className="ml-auto pl-1 text-[9px] text-slate-400">
              {visibleEntries} item{visibleEntries === 1 ? "" : "s"}
            </span>
          </div>

          <div className="min-h-0 flex-1 overflow-auto">
            {loading && files.length === 0 ? (
              <div className="flex items-center gap-2 px-3 py-4 text-[11px] text-slate-500">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Loading workspace...
              </div>
            ) : files.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <FolderOpen className="mx-auto h-7 w-7 text-slate-300" />
                <p className="mt-2 text-[11px] font-medium text-slate-600">
                  Workspace is empty
                </p>
                <p className="mt-1 text-[10px] leading-5 text-slate-400">
                  Drop files here, or use the buttons above to upload files, a
                  folder, or a ZIP archive.
                </p>
              </div>
            ) : visibleEntries === 0 ? (
              <div className="px-4 py-8 text-center">
                <FolderOpen className="mx-auto h-6 w-6 text-slate-300" />
                <p className="mt-2 text-[10px] text-slate-400">
                  This folder is empty.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-50">
                {activeFolder.folders.map((folder) => (
                  <li
                    key={folder.path}
                    className="group flex items-center gap-1.5 px-2 py-1.5 transition hover:bg-slate-50"
                  >
                    <button
                      type="button"
                      onClick={() => selectFolder(folder.path)}
                      title={`Open ${folder.path}`}
                      className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                    >
                      <Folder className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                      <span className="truncate font-mono text-[10px] text-slate-700">
                        {folder.name}
                      </span>
                    </button>
                    <span className="shrink-0 text-[9px] text-slate-400">
                      folder
                    </span>
                    <button
                      type="button"
                      title="Delete folder"
                      onClick={() => void removePath(folder.path, true)}
                      disabled={busy}
                      className="rounded p-1 text-slate-400 opacity-0 transition group-hover:opacity-100 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </li>
                ))}

                {activeFolder.files.map((file) => (
                  <li
                    key={file.path}
                    className="group flex items-center gap-1.5 px-2 py-1.5 transition hover:bg-slate-50"
                  >
                    <FileText className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <div className="min-w-0 flex-1">
                      <a
                        href={workspaceFileUrl(projectId, file.path)}
                        download
                        title={file.path}
                        className="block truncate font-mono text-[10px] text-slate-700 hover:text-teal-700"
                      >
                        {baseName(file.path)}
                      </a>
                      <p className="text-[9px] text-slate-400">
                        {formatSize(file.size)}
                      </p>
                    </div>
                    <a
                      href={workspaceFileUrl(projectId, file.path)}
                      download
                      title="Download file"
                      className="rounded p-1 text-slate-400 opacity-0 transition group-hover:opacity-100 hover:bg-slate-100 hover:text-slate-700"
                    >
                      <Download className="h-3 w-3" />
                    </a>
                    <button
                      type="button"
                      title="Delete file"
                      onClick={() => void removePath(file.path, false)}
                      disabled={busy}
                      className="rounded p-1 text-slate-400 opacity-0 transition group-hover:opacity-100 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-between border-t border-slate-100 px-3 py-1.5 text-[9px] text-slate-400">
        <span>
          {files.length} file{files.length === 1 ? "" : "s"}
        </span>
        <span>{formatSize(totalBytes)}</span>
      </div>
    </aside>
  );
}
