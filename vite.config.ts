import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { eveVite } from "eve/vite";
import { nitro } from "nitro/vite";

export default defineConfig(({ command }) => ({
  server: {
    host: true,
    allowedHosts: true,
    port: 5173,
    // The editor autosaves projects into data/<project>/json/*.json. If Vite
    // watches that folder, every save triggers a full page reload, which
    // autosaves again — an endless reload loop.
    watch: { ignored: ["**/data/**"] },
  },
  preview: { host: true, port: 5173 },
  plugins: [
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
