import { lstat, readdir, stat, unlink } from "node:fs/promises";
import path from "node:path";
import type { HarnessV1NetworkSandboxSession } from "@ai-sdk/harness";
import type { LocalNetworkSandboxSession } from "ai-sandbox-local";

interface PathOptions {
  path: string;
  abortSignal?: AbortSignal;
}

/**
 * ai-sandbox-local 0.1.1 predates the stat/listDirectory/deleteFile additions
 * to the experimental sandbox session contract. The Claude Code harness does
 * not need them for normal operation, but the installed types require them.
 * Add the methods over the real filesystem and present the session as current.
 */
export function withFileMetadataSandbox(
  session: LocalNetworkSandboxSession
): HarnessV1NetworkSandboxSession {
  const base = session.defaultWorkingDirectory;
  const resolve = (value: string) => path.resolve(base, value);
  const checkAborted = (signal?: AbortSignal) => {
    if (signal?.aborted) throw new Error("Operation aborted");
  };

  Object.assign(session, {
    stat: async ({ path: target, abortSignal }: PathOptions) => {
      checkAborted(abortSignal);
      try {
        const info = await stat(resolve(target));
        return {
          type: info.isFile()
            ? "file"
            : info.isDirectory()
            ? "directory"
            : "other",
          size: info.size,
        };
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      }
    },

    listDirectory: async ({ path: target, abortSignal }: PathOptions) => {
      checkAborted(abortSignal);
      try {
        const entries = await readdir(resolve(target), {
          withFileTypes: true,
        });
        return entries.map((entry) => ({
          name: entry.name,
          type: entry.isSymbolicLink()
            ? "symlink"
            : entry.isFile()
            ? "file"
            : entry.isDirectory()
            ? "directory"
            : "other",
        }));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      }
    },

    deleteFile: async ({ path: target, abortSignal }: PathOptions) => {
      checkAborted(abortSignal);
      try {
        const info = await lstat(resolve(target));
        if (info.isDirectory()) {
          throw new Error("deleteFile cannot remove a directory");
        }
        await unlink(resolve(target));
        return true;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
        throw error;
      }
    },
  });

  return session as unknown as HarnessV1NetworkSandboxSession;
}
