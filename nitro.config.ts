import { defineConfig } from "nitro";

export default defineConfig({
  // Deploy target for `vite build`. Nitro writes .vercel/output using the
  // Vercel Build Output API.
  preset: "vercel",
  // server/api/agent.ts becomes /api/agent.
  serverDir: "server",
  // index.html lives in ./html/index.html.
  renderer: {
    template: "./html/index.html",
  },
});
