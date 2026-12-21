import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileArchive,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  FolderSearch,
  FolderUp,
  Loader2,
  Pencil,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  copyWorkspacePaths,
  createWorkspaceFolder,
  deleteWorkspacePaths,
  listWorkspace,
  moveWorkspacePaths,
  openWorkspaceFolder,
  renameWorkspacePaths,
  uploadWorkspaceEntries,
  uploadWorkspaceZip,
  workspaceFileUrl,
  type WorkspaceFile,
  type WorkspaceListing,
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

interface RenameOptions {
  prefix: string;
  suffix: string;
  find: string;
  replace: string;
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

function splitExtension(name: string, isFolder: boolean): [string, string] {
  if (isFolder) return [name, ""];
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return [name, ""];
  return [name.slice(0, dot), name.slice(dot)];
}

function nextName(
  path: string,
  isFolder: boolean,
  options: RenameOptions
): string {
  let base = baseName(path);
  if (options.find) {
    base = base.split(options.find).join(options.replace);
  }
  const [stem, ext] = splitExtension(base, isFolder);
  return `${options.prefix}${stem}${options.suffix}${ext}`.trim();
}

function buildTree(files: WorkspaceFile[], folderPaths: string[]): FolderNode {
  const root: FolderNode = {
    name: "Workspace",
    path: "",
    folders: [],
    files: [],
  };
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

  for (const folderPath of folderPaths) ensureFolder(folderPath);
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

function folderExists(
  files: WorkspaceFile[],
  folders: string[],
  folder: string
): boolean {
  return (
    folders.includes(folder) ||
    files.some((file) => file.path.startsWith(`${folder}/`))
  );
}

function existingFolder(
  files: WorkspaceFile[],
  folders: string[],
  folder: string
): string {
  let candidate = folder;
  while (candidate) {
    if (folderExists(files, folders, candidate)) return candidate;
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
              className="flex w-full items-center gap-1 rounded-md py-1 pr-1 text-left font-mono text-[10px] text-slate-500 transition hover:bg-slate-100"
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

function ExplorerModal({
  title,
  onClose,
  onConfirm,
  children,
  footer,
}: {
  title: string;
  onClose: () => void;
  onConfirm?: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      } else if (event.key === "Enter" && onConfirm) {
        event.preventDefault();
        onConfirm();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, onConfirm]);

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
          <h3 className="text-xs font-semibold text-slate-800">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="px-3 py-2.5">{children}</div>
        {footer && (
          <div className="flex items-center justify-end gap-1.5 border-t border-slate-100 px-3 py-2">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

const inputClass =
  "w-full rounded-md border border-slate-300 px-2 py-1.5 text-[11px] text-slate-800 outline-none transition focus:border-teal-400 focus:ring-2 focus:ring-teal-100";

export function WorkspacePanel({ projectId, onClose }: WorkspacePanelProps) {
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [directory, setDirectory] = useState(
    `data/${projectId}/workspace`
  );
  const [currentFolder, setCurrentFolder] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [selectedPaths, setSelectedPaths] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [openingFolder, setOpeningFolder] = useState(false);

  const [transferMode, setTransferMode] = useState<"copy" | "move" | null>(
    null
  );
  const [transferDestination, setTransferDestination] = useState("");
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameOptions, setRenameOptions] = useState<RenameOptions>({
    prefix: "",
    suffix: "",
    find: "",
    replace: "",
  });
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [deleteTargets, setDeleteTargets] = useState<string[] | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);

  const tree = useMemo(() => buildTree(files, folders), [files, folders]);
  const activeFolder = getFolder(tree, currentFolder) ?? tree;
  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
  const visibleEntries = activeFolder.folders.length + activeFolder.files.length;
  const visiblePaths = useMemo(
    () => [
      ...activeFolder.folders.map((folder) => folder.path),
      ...activeFolder.files.map((file) => file.path),
    ],
    [activeFolder]
  );
  const selectedSet = useMemo(() => new Set(selectedPaths), [selectedPaths]);
  const allSelected =
    visiblePaths.length > 0 &&
    visiblePaths.every((path) => selectedSet.has(path));
  const folderSet = useMemo(() => new Set(folders), [folders]);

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
    setSelectedPaths([]);
    if (path) expandAncestors(path);
  };

  const applyListing = (
    listing: Pick<WorkspaceListing, "files" | "folders" | "directory">
  ) => {
    const nextFiles = listing.files;
    const nextFolders = listing.folders ?? [];
    setFiles(nextFiles);
    setFolders(nextFolders);
    if (listing.directory) setDirectory(listing.directory);
    setCurrentFolder((folder) =>
      existingFolder(nextFiles, nextFolders, folder)
    );
    setSelectedPaths((paths) =>
      paths.filter(
        (path) =>
          nextFolders.includes(path) ||
          nextFiles.some((file) => file.path === path)
      )
    );
  };

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      applyListing(await listWorkspace(projectId));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setFiles([]);
    setFolders([]);
    setCurrentFolder("");
    setExpanded({});
    setSelectedPaths([]);
    setNotice(null);
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  useEffect(() => {
    // `webkitdirectory` is not in React's JSX typings.
    folderInputRef.current?.setAttribute("webkitdirectory", "true");
    folderInputRef.current?.setAttribute("directory", "true");
  }, []);

  useEffect(() => {
    setSelectedPaths([]);
  }, [currentFolder]);

  const uploadEntries = async (entries: WorkspaceUploadEntry[]) => {
    if (entries.length === 0 || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const listing = await uploadWorkspaceEntries(projectId, entries);
      applyListing(listing);
      setNotice(
        `Uploaded ${listing.saved} file${listing.saved === 1 ? "" : "s"}.`
      );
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
      applyListing(listing);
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

  const toggleSelected = (path: string) => {
    setSelectedPaths((paths) =>
      paths.includes(path)
        ? paths.filter((item) => item !== path)
        : [...paths, path]
    );
  };

  const toggleSelectAll = () => {
    setSelectedPaths(allSelected ? [] : visiblePaths);
  };

  const openDelete = (paths: string[]) => {
    if (busy || paths.length === 0) return;
    setModalError(null);
    setDeleteTargets(paths);
  };

  const confirmDelete = async () => {
    const paths = deleteTargets;
    if (busy || !paths || paths.length === 0) return;

    setBusy(true);
    setModalError(null);
    setError(null);
    setNotice(null);
    try {
      const listing = await deleteWorkspacePaths(projectId, paths);
      const leavesCurrent = paths.some(
        (path) =>
          currentFolder === path || currentFolder.startsWith(`${path}/`)
      );
      const nextFolder = leavesCurrent
        ? existingFolder(
            listing.files,
            listing.folders ?? [],
            parentFolder(paths[0] ?? "")
          )
        : currentFolder;
      applyListing(listing);
      setCurrentFolder(nextFolder);
      setSelectedPaths([]);
      setDeleteTargets(null);
      setNotice(
        `Deleted ${paths.length} item${paths.length === 1 ? "" : "s"}.`
      );
    } catch (err) {
      setModalError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const destinationOptions = useMemo(() => {
    const unique = Array.from(new Set(folders)).sort((a, b) =>
      a.localeCompare(b)
    );
    return ["", ...unique].filter((folder) => folder !== currentFolder);
  }, [folders, currentFolder]);

  const openTransfer = (mode: "copy" | "move") => {
    if (selectedPaths.length === 0) return;
    setTransferMode(mode);
    setModalError(null);
    const preferred = currentFolder ? parentFolder(currentFolder) : "";
    setTransferDestination(
      destinationOptions.includes(preferred)
        ? preferred
        : destinationOptions[0] ?? ""
    );
  };

  const confirmTransfer = async () => {
    if (!transferMode || selectedPaths.length === 0 || busy) return;
    setBusy(true);
    setModalError(null);
    setError(null);
    setNotice(null);
    try {
      let listing: WorkspaceListing;
      let count: number;
      if (transferMode === "copy") {
        const result = await copyWorkspacePaths(
          projectId,
          selectedPaths,
          transferDestination
        );
        listing = result;
        count = result.copied;
      } else {
        const result = await moveWorkspacePaths(
          projectId,
          selectedPaths,
          transferDestination
        );
        listing = result;
        count = result.moved;
      }
      applyListing(listing);
      setSelectedPaths([]);
      setTransferMode(null);
      setNotice(
        `${transferMode === "copy" ? "Copied" : "Moved"} ${count} item${
          count === 1 ? "" : "s"
        } to ${transferDestination || "workspace root"}.`
      );
    } catch (err) {
      setModalError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const renamePreview = useMemo(() => {
    if (!renameOpen) return [];
    return selectedPaths.map((path) => {
      const isFolder = folderSet.has(path);
      const newName = nextName(path, isFolder, renameOptions);
      return {
        path,
        isFolder,
        oldName: baseName(path),
        newName,
        newPath: joinPath(parentFolder(path), newName),
      };
    });
  }, [renameOpen, selectedPaths, folderSet, renameOptions]);

  const renameError = useMemo(() => {
    if (renamePreview.some((item) => !item.newName)) {
      return "New names cannot be empty.";
    }
    const seen = new Set<string>();
    for (const item of renamePreview) {
      if (seen.has(item.newPath)) {
        return `Duplicate new name "${item.newPath}".`;
      }
      seen.add(item.newPath);
    }
    return null;
  }, [renamePreview]);

  const renameChanged = renamePreview.some(
    (item) => item.newName !== item.oldName
  );

  const openRename = () => {
    if (selectedPaths.length === 0) return;
    setRenameOptions({ prefix: "", suffix: "", find: "", replace: "" });
    setModalError(null);
    setRenameOpen(true);
  };

  const confirmRename = async () => {
    if (renameError || !renameChanged || busy) return;
    setBusy(true);
    setModalError(null);
    setError(null);
    setNotice(null);
    try {
      const listing = await renameWorkspacePaths(
        projectId,
        renamePreview.map((item) => ({
          path: item.path,
          newName: item.newName,
        }))
      );
      const count = listing.renamed ?? renamePreview.length;
      applyListing(listing);
      setSelectedPaths([]);
      setRenameOpen(false);
      setNotice(`Renamed ${count} item${count === 1 ? "" : "s"}.`);
    } catch (err) {
      setModalError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const confirmNewFolder = async () => {
    const name = newFolderName.trim();
    if (!name || busy) return;
    setBusy(true);
    setModalError(null);
    setError(null);
    setNotice(null);
    try {
      const listing = await createWorkspaceFolder(
        projectId,
        joinPath(currentFolder, name)
      );
      applyListing(listing);
      setNewFolderOpen(false);
      setNewFolderName("");
      if (currentFolder) expandAncestors(currentFolder);
      setNotice(`Created folder "${joinPath(currentFolder, name)}".`);
    } catch (err) {
      setModalError((err as Error).message);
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
            disabled={busy}
            onClick={() => {
              setNewFolderName("");
              setModalError(null);
              setNewFolderOpen(true);
            }}
            className="flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[10px] font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
          >
            <FolderPlus className="h-3 w-3" />
            New Folder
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

        {busy &&
          !transferMode &&
          !renameOpen &&
          !newFolderOpen &&
          !deleteTargets && (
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
        <div className="w-[150px] shrink-0 overflow-auto border-r border-slate-100 bg-slate-50/60 py-1.5">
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

          {/* Selection / batch actions bar */}
          <div className="flex flex-wrap items-center gap-1 border-b border-slate-100 bg-slate-50/60 px-2 py-1 text-[9px]">
            <label
              className={`flex items-center gap-1 ${
                visiblePaths.length === 0
                  ? "text-slate-300"
                  : "cursor-pointer text-slate-500"
              }`}
            >
              <input
                type="checkbox"
                checked={allSelected}
                disabled={visiblePaths.length === 0}
                onChange={toggleSelectAll}
                className="h-3 w-3 accent-teal-600"
              />
              All
            </label>
            {selectedPaths.length > 0 ? (
              <>
                <span className="text-slate-600">
                  {selectedPaths.length} selected
                </span>
                <div className="ml-auto flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    title="Copy selected items"
                    disabled={busy}
                    onClick={() => openTransfer("copy")}
                    className="flex items-center gap-0.5 rounded border border-slate-300 bg-white px-1.5 py-0.5 font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-40"
                  >
                    <Copy className="h-2.5 w-2.5" />
                    Copy
                  </button>
                  <button
                    type="button"
                    title="Move selected items"
                    disabled={busy}
                    onClick={() => openTransfer("move")}
                    className="flex items-center gap-0.5 rounded border border-slate-300 bg-white px-1.5 py-0.5 font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-40"
                  >
                    <ArrowRight className="h-2.5 w-2.5" />
                    Move
                  </button>
                  <button
                    type="button"
                    title="Batch rename selected items"
                    disabled={busy}
                    onClick={openRename}
                    className="flex items-center gap-0.5 rounded border border-slate-300 bg-white px-1.5 py-0.5 font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-40"
                  >
                    <Pencil className="h-2.5 w-2.5" />
                    Rename
                  </button>
                  <button
                    type="button"
                    title="Delete selected items"
                    disabled={busy}
                    onClick={() => openDelete(selectedPaths)}
                    className="flex items-center gap-0.5 rounded border border-rose-200 bg-white px-1.5 py-0.5 font-medium text-rose-600 transition hover:bg-rose-50 disabled:opacity-40"
                  >
                    <Trash2 className="h-2.5 w-2.5" />
                    Delete
                  </button>
                </div>
              </>
            ) : (
              <span className="ml-auto text-slate-400">Select items</span>
            )}
          </div>

          <div className="min-h-0 flex-1 overflow-auto">
            {loading && files.length === 0 && folders.length === 0 ? (
              <div className="flex items-center gap-2 px-3 py-4 text-[11px] text-slate-500">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Loading workspace...
              </div>
            ) : files.length === 0 && folders.length === 0 ? (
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
                    className={`group flex items-center gap-1.5 px-2 py-1.5 transition hover:bg-slate-50 ${
                      selectedSet.has(folder.path) ? "bg-teal-50/60" : ""
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={selectedSet.has(folder.path)}
                      onChange={() => toggleSelected(folder.path)}
                      aria-label={`Select ${folder.path}`}
                      className="h-3 w-3 shrink-0 accent-teal-600"
                    />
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
                      onClick={() => openDelete([folder.path])}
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
                    className={`group flex items-center gap-1.5 px-2 py-1.5 transition hover:bg-slate-50 ${
                      selectedSet.has(file.path) ? "bg-teal-50/60" : ""
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={selectedSet.has(file.path)}
                      onChange={() => toggleSelected(file.path)}
                      aria-label={`Select ${file.path}`}
                      className="h-3 w-3 shrink-0 accent-teal-600"
                    />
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
                      onClick={() => openDelete([file.path])}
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
          {folders.length > 0
            ? ` · ${folders.length} folder${folders.length === 1 ? "" : "s"}`
            : ""}
        </span>
        <span>{formatSize(totalBytes)}</span>
      </div>

      {transferMode && (
        <ExplorerModal
          title={`${transferMode === "copy" ? "Copy" : "Move"} ${
            selectedPaths.length
          } item${selectedPaths.length === 1 ? "" : "s"} to`}
          onClose={() => {
            if (!busy) {
              setTransferMode(null);
              setModalError(null);
            }
          }}
          footer={
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setTransferMode(null);
                  setModalError(null);
                }}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[10px] font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || destinationOptions.length === 0}
                onClick={() => void confirmTransfer()}
                className="flex items-center gap-1 rounded-md bg-teal-600 px-2.5 py-1 text-[10px] font-semibold text-white transition hover:bg-teal-500 disabled:opacity-40"
              >
                {busy && <Loader2 className="h-3 w-3 animate-spin" />}
                {transferMode === "copy" ? "Copy here" : "Move here"}
              </button>
            </>
          }
        >
          <label className="block text-[10px] font-medium text-slate-500">
            Destination folder
          </label>
          {destinationOptions.length > 0 ? (
            <select
              value={transferDestination}
              onChange={(event) => setTransferDestination(event.target.value)}
              className={`mt-1 ${inputClass}`}
            >
              {destinationOptions.map((folder) => (
                <option key={folder || "__root__"} value={folder}>
                  {folder || "/ (workspace root)"}
                </option>
              ))}
            </select>
          ) : (
            <p className="mt-1 text-[10px] text-slate-400">
              No other folder is available. Create one with New Folder first.
            </p>
          )}
          {modalError && (
            <div className="mt-2 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[10px] text-rose-700">
              {modalError}
            </div>
          )}
        </ExplorerModal>
      )}

      {renameOpen && (
        <ExplorerModal
          title={`Rename ${selectedPaths.length} item${
            selectedPaths.length === 1 ? "" : "s"
          }`}
          onClose={() => {
            if (!busy) {
              setRenameOpen(false);
              setModalError(null);
            }
          }}
          footer={
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setRenameOpen(false);
                  setModalError(null);
                }}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[10px] font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || Boolean(renameError) || !renameChanged}
                onClick={() => void confirmRename()}
                className="flex items-center gap-1 rounded-md bg-teal-600 px-2.5 py-1 text-[10px] font-semibold text-white transition hover:bg-teal-500 disabled:opacity-40"
              >
                {busy && <Loader2 className="h-3 w-3 animate-spin" />}
                Apply
              </button>
            </>
          }
        >
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="text-[10px] font-medium text-slate-500">
                Prefix
              </span>
              <input
                value={renameOptions.prefix}
                onChange={(event) =>
                  setRenameOptions((prev) => ({
                    ...prev,
                    prefix: event.target.value,
                  }))
                }
                placeholder="e.g. img_"
                className={`mt-1 ${inputClass}`}
              />
            </label>
            <label className="block">
              <span className="text-[10px] font-medium text-slate-500">
                Suffix (before ext)
              </span>
              <input
                value={renameOptions.suffix}
                onChange={(event) =>
                  setRenameOptions((prev) => ({
                    ...prev,
                    suffix: event.target.value,
                  }))
                }
                placeholder="e.g. _v2"
                className={`mt-1 ${inputClass}`}
              />
            </label>
            <label className="block">
              <span className="text-[10px] font-medium text-slate-500">
                Find
              </span>
              <input
                value={renameOptions.find}
                onChange={(event) =>
                  setRenameOptions((prev) => ({
                    ...prev,
                    find: event.target.value,
                  }))
                }
                placeholder="old text"
                className={`mt-1 ${inputClass}`}
              />
            </label>
            <label className="block">
              <span className="text-[10px] font-medium text-slate-500">
                Replace with
              </span>
              <input
                value={renameOptions.replace}
                onChange={(event) =>
                  setRenameOptions((prev) => ({
                    ...prev,
                    replace: event.target.value,
                  }))
                }
                placeholder="new text"
                className={`mt-1 ${inputClass}`}
              />
            </label>
          </div>

          <div className="mt-2.5">
            <div className="text-[10px] font-medium text-slate-500">
              Preview
            </div>
            <div className="mt-1 max-h-40 overflow-auto rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5">
              {renamePreview.map((item) => (
                <div
                  key={item.path}
                  className="flex items-center gap-1 py-0.5 font-mono text-[10px]"
                >
                  <span className="text-slate-400 truncate">
                    {item.oldName}
                  </span>
                  <ArrowRight className="h-2.5 w-2.5 shrink-0 text-slate-300" />
                  <span
                    className={`truncate ${
                      item.newName && item.newName !== item.oldName
                        ? "text-slate-700"
                        : "text-slate-400"
                    }`}
                  >
                    {item.newName || "(invalid)"}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {(modalError || renameError) && (
            <div className="mt-2 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[10px] text-rose-700">
              {modalError ?? renameError}
            </div>
          )}
        </ExplorerModal>
      )}

      {newFolderOpen && (
        <ExplorerModal
          title="New folder"
          onClose={() => {
            if (!busy) {
              setNewFolderOpen(false);
              setModalError(null);
            }
          }}
          footer={
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setNewFolderOpen(false);
                  setModalError(null);
                }}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[10px] font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || !newFolderName.trim()}
                onClick={() => void confirmNewFolder()}
                className="flex items-center gap-1 rounded-md bg-teal-600 px-2.5 py-1 text-[10px] font-semibold text-white transition hover:bg-teal-500 disabled:opacity-40"
              >
                {busy && <Loader2 className="h-3 w-3 animate-spin" />}
                Create
              </button>
            </>
          }
        >
          <label className="block">
            <span className="text-[10px] font-medium text-slate-500">
              Folder name in{" "}
              <span className="font-mono">
                {currentFolder || "/ (workspace root)"}
              </span>
            </span>
            <input
              autoFocus
              value={newFolderName}
              onChange={(event) => setNewFolderName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void confirmNewFolder();
                }
              }}
              placeholder="new-folder"
              className={`mt-1 ${inputClass}`}
            />
          </label>
          {modalError && (
            <div className="mt-2 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[10px] text-rose-700">
              {modalError}
            </div>
          )}
        </ExplorerModal>
      )}

      {deleteTargets && (
        <ExplorerModal
          title={`Delete ${deleteTargets.length} item${
            deleteTargets.length === 1 ? "" : "s"
          }`}
          onClose={() => {
            if (!busy) {
              setDeleteTargets(null);
              setModalError(null);
            }
          }}
          onConfirm={() => void confirmDelete()}
          footer={
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setDeleteTargets(null);
                  setModalError(null);
                }}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[10px] font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void confirmDelete()}
                className="flex items-center gap-1 rounded-md bg-rose-600 px-2.5 py-1 text-[10px] font-semibold text-white transition hover:bg-rose-500 disabled:opacity-40"
              >
                {busy && <Loader2 className="h-3 w-3 animate-spin" />}
                Delete
              </button>
            </>
          }
        >
          <p className="text-[11px] leading-5 text-slate-600">
            Delete {deleteTargets.length === 1 ? "this item" : "these items"}{" "}
            from the workspace? This cannot be undone.
          </p>
          <div className="mt-2 max-h-32 overflow-auto rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5">
            {deleteTargets.map((path) => (
              <div
                key={path}
                className="flex items-center gap-1 py-0.5 font-mono text-[10px] text-slate-600"
              >
                {folderSet.has(path) ? (
                  <Folder className="h-3 w-3 shrink-0 text-amber-500" />
                ) : (
                  <FileText className="h-3 w-3 shrink-0 text-slate-400" />
                )}
                <span className="truncate" title={path}>
                  {path}
                </span>
              </div>
            ))}
          </div>
          {modalError && (
            <div className="mt-2 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[10px] text-rose-700">
              {modalError}
            </div>
          )}
        </ExplorerModal>
      )}
    </aside>
  );
}
