import React, { useEffect, useRef, useState } from "react";
import {
  Download,
  FileArchive,
  FileText,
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

export function WorkspacePanel({ projectId, onClose }: WorkspacePanelProps) {
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [directory, setDirectory] = useState(
    `data/${projectId}/workspace`
  );
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [openingFolder, setOpeningFolder] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      const listing = await listWorkspace(projectId);
      setFiles(listing.files);
      setDirectory(listing.directory);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setFiles([]);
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
      setFiles(listing.files);
      setDirectory(listing.directory);
      setNotice(`Uploaded ${listing.saved} file${listing.saved === 1 ? "" : "s"}.`);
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
      setFiles(listing.files);
      setDirectory(listing.directory);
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
    const entries: WorkspaceUploadEntry[] = Array.from(list).map((file) => ({
      path:
        (folder && (file as File & { webkitRelativePath?: string })
          .webkitRelativePath) ||
        file.name,
      file,
    }));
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
      dropped.map((file) => ({ path: file.name, file }))
    );
  };

  const removeFile = async (filePath: string) => {
    if (busy) return;
    if (!window.confirm(`Delete "${filePath}" from the workspace?`)) return;

    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const listing = await deleteWorkspaceFile(projectId, filePath);
      setFiles(listing.files);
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

  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);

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

      <div className="border-b border-slate-100 px-3 py-2.5">
        <div
          onDragOver={(event) => {
            event.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={`rounded-lg border border-dashed px-3 py-3 text-center transition ${
            dragActive
              ? "border-teal-400 bg-teal-50"
              : "border-slate-300 bg-slate-50"
          }`}
        >
          <FolderUp className="mx-auto h-5 w-5 text-slate-400" />
          <p className="mt-1 text-[11px] font-medium text-slate-600">
            Drop files here, or choose an upload
          </p>
          <div className="mt-2 flex flex-wrap justify-center gap-1.5">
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
              <FolderOpen className="h-3 w-3" />
              Folder
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => zipInputRef.current?.click()}
              className="flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[10px] font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
            >
              <FileArchive className="h-3 w-3" />
              Unzip ZIP
            </button>
          </div>

          <button
            type="button"
            onClick={() => void openFolder()}
            disabled={openingFolder || busy}
            className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
          >
            {openingFolder ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FolderSearch className="h-3.5 w-3.5" />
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
          <div className="mt-2 flex items-center gap-1.5 text-[10px] text-slate-500">
            <Loader2 className="h-3 w-3 animate-spin" />
            Working...
          </div>
        )}
        {notice && !error && (
          <div className="mt-2 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] text-emerald-700">
            {notice}
          </div>
        )}
        {error && (
          <div className="mt-2 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[10px] text-rose-700">
            {error}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between px-3 py-2 text-[10px] text-slate-400">
        <span>
          {files.length} file{files.length === 1 ? "" : "s"}
        </span>
        <span>{formatSize(totalBytes)}</span>
      </div>

      <div className="min-h-0 flex-1 overflow-auto border-t border-slate-100">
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
              Upload files, a folder, or a ZIP archive. Everything is stored
              under the project folder.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {files.map((file) => (
              <li
                key={file.path}
                className="group flex items-center gap-2 px-3 py-2 transition hover:bg-slate-50"
              >
                <FileText className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <div className="min-w-0 flex-1">
                  <p
                    className="truncate font-mono text-[10px] text-slate-700"
                    title={file.path}
                  >
                    {file.path}
                  </p>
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
                  onClick={() => void removeFile(file.path)}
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
    </aside>
  );
}
