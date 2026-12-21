import {
  createReadStream,
  existsSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import { extname, relative, resolve, sep } from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { eveVite } from "eve/vite";
import { nitro } from "nitro/vite";

// Nitro expects the built entry HTML at the output root (index.html) so it can
// capture the transformed template. Vite preserves the input path relative to
// the project root, emitting html/index.html — flatten it back to index.html.
function flattenHtmlOutput(): Plugin {
  return {
    name: "flatten-html-output",
    enforce: "post",
    apply: "build",
    writeBundle(options) {
      if (!options.dir) return;
      const from = resolve(options.dir, "html/index.html");
      const to = resolve(options.dir, "index.html");
      if (existsSync(from)) {
        renameSync(from, to);
        rmSync(resolve(options.dir, "html"), { recursive: true, force: true });
      }
    },
  };
}

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".pdf": "application/pdf",
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Serve each project's workspace as a static directory listing at
// /data/<project>/workspace/ (dotfiles and hidden paths are omitted).
function workspaceStaticServer(): Plugin {
  return {
    name: "workspace-static-server",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const rawUrl = req.url ?? "";
        if (!rawUrl.startsWith("/data/")) return next();
        const [pathname] = rawUrl.split("?");
        let decoded: string;
        try {
          decoded = decodeURIComponent(pathname);
        } catch {
          return next();
        }
        const match = /^\/data\/([a-z0-9-]+)\/workspace(?:\/(.*))?$/.exec(
          decoded
        );
        if (!match) return next();

        const project = match[1];
        const rest = match[2] ?? "";
        const workspaceRoot = resolve(
          import.meta.dirname,
          "data",
          project,
          "workspace"
        );
        if (!existsSync(workspaceRoot)) {
          res.statusCode = 404;
          res.end("Workspace not found.");
          return;
        }

        const segments = rest.split("/").filter(Boolean);
        if (
          segments.some(
            (segment) =>
              segment === ".." ||
              segment.startsWith(".") ||
              segment.includes("\\") ||
              segment.includes("\0")
          )
        ) {
          res.statusCode = 404;
          res.end("Not found.");
          return;
        }

        const target = resolve(workspaceRoot, ...segments);
        const rel = relative(workspaceRoot, target);
        if (rel.startsWith("..") || rel.startsWith(sep)) {
          res.statusCode = 404;
          res.end("Not found.");
          return;
        }

        let info;
        try {
          info = statSync(target);
        } catch {
          res.statusCode = 404;
          res.end("Not found.");
          return;
        }

        if (info.isDirectory()) {
          if (!decoded.endsWith("/")) {
            res.statusCode = 302;
            res.setHeader("Location", `${pathname}/`);
            res.end();
            return;
          }

          const entries = readdirSync(target, { withFileTypes: true })
            .filter((entry) => !entry.name.startsWith("."))
            .sort((a, b) => {
              const aDir = a.isDirectory() ? 0 : 1;
              const bDir = b.isDirectory() ? 0 : 1;
              return aDir - bDir || a.name.localeCompare(b.name);
            });

          const displayPath = escapeHtml(decoded);
          const items = entries
            .map((entry) => {
              const href =
                encodeURIComponent(entry.name) +
                (entry.isDirectory() ? "/" : "");
              const label = escapeHtml(
                entry.name + (entry.isDirectory() ? "/" : "")
              );
              return `<li><a href="${href}">${label}</a></li>`;
            })
            .join("");
          const parent =
            segments.length > 0
              ? `<li><a href="../">../</a></li>`
              : "";
          const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Directory listing for ${displayPath}</title>
<style>
body { font-family: system-ui, -apple-system, sans-serif; margin: 2rem; color: #1e293b; }
h1 { font-size: 1.1rem; margin-bottom: 1rem; }
ul { list-style: none; padding: 0; }
li { padding: 0.25rem 0; font-family: ui-monospace, monospace; font-size: 0.9rem; }
a { color: #0f766e; text-decoration: none; }
a:hover { text-decoration: underline; }
</style>
</head>
<body>
<h1>Directory listing for ${displayPath}</h1>
<ul>${parent}${items}</ul>
</body>
</html>`;
          res.statusCode = 200;
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          res.setHeader("Cache-Control", "no-store");
          res.end(html);
          return;
        }

        if (info.isFile()) {
          res.statusCode = 200;
          res.setHeader(
            "Content-Type",
            MIME_TYPES[extname(target).toLowerCase()] ??
              "application/octet-stream"
          );
          res.setHeader("Content-Length", String(info.size));
          res.setHeader("Cache-Control", "no-store");
          createReadStream(target).pipe(res);
          return;
        }

        next();
      });
    },
  };
}

export default defineConfig(({ command }) => ({
  server: {
    host: true,
    port: 5173,
    allowedHosts: ["lok-macbookpro-m4.tail54627f.ts.net"],
    hmr: { overlay: false },
    // The editor autosaves projects into data/<project>/json/*.json. If Vite
    // watches that folder, every save triggers a full page reload, which
    // autosaves again — an endless reload loop.
    watch: { ignored: ["**/data/**"] },
  },
  preview: { port: 5173 },
  build: {
    rollupOptions: {
      // index.html lives in ./html/index.html.
      input: resolve(import.meta.dirname, "html/index.html"),
    },
  },
  plugins: [
    flattenHtmlOutput(),
    react(),
    tailwindcss(),
    workspaceStaticServer(),
    // Mounts the eve agents in `agents/` at /eve/<name>/v1 in dev and adds
    // them as Vercel services on deploy.
    eveVite(),
    // Production builds use nitro.config.ts (`preset: "vercel"`).
    // Local dev uses Nitro's own dev server instead of Vercel emulation.
    nitro(command === "serve" ? { preset: "nitro-dev" } : {}),
  ],
}));
