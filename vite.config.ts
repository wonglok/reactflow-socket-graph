import { existsSync, renameSync, rmSync } from "node:fs";
import { resolve } from "node:path";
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
    // Mounts the eve agents in `agents/` at /eve/<name>/v1 in dev and adds
    // them as Vercel services on deploy.
    eveVite(),
    // Production builds use nitro.config.ts (`preset: "vercel"`).
    // Local dev uses Nitro's own dev server instead of Vercel emulation.
    nitro(command === "serve" ? { preset: "nitro-dev" } : {}),
  ],
}));
