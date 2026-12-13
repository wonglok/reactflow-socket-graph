import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { nitro } from "nitro/vite";

export default defineConfig(({ command }) => ({
  server: { port: 5173 },
  preview: { port: 5173 },
  plugins: [
    react(),
    tailwindcss(),
    // Production builds use nitro.config.ts (`preset: "vercel"`).
    // Local dev uses Nitro's own dev server instead of Vercel emulation.
    nitro(command === "serve" ? { preset: "nitro-dev" } : {}),
  ],
}));
