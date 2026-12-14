#!/usr/bin/env node
// Regenerates video/idea-003/build/promotion-sheet/index.html from the manifest
// plus the on-disk PNGs. Run after EVERY generated image.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..", "..", ".."); // workspace root
const buildDir = join(root, "video/idea-003/build/promotion-sheet");
const manifestPath = join(here, "promotion-items.json");
const items = JSON.parse(readFileSync(manifestPath, "utf8"));

const nav = [
  ["../../index.html", "Home"],
  ["../../source/idea.md", "Idea"],
  ["./index.html", "Promotion"],
  ["../characters/faces/index.html", "Faces"],
  ["../characters/clothes/index.html", "Clothes"],
  ["../places/index.html", "Places"],
  ["../segment-plan/index.html", "Segment Plan"],
  ["../segment-frame-image/index.html", "Frames"],
  ["../segment-video/index.html", "Videos"],
  ["../lyrics/index.html", "Lyrics"],
  ["../overlays/index.html", "Overlays"],
  ["../../lesson-learned/index.html", "Lessons"],
  ["../final-output/index.html", "Final Output"],
].map(([href, label]) =>
  href === "./index.html"
    ? `  <a href="${href}" class="active">${label}</a>`
    : `  <a href="${href}">${label}</a>`
).join("\n");

const cards = items.map((it) => {
  const file = `${it.slug}.png`;
  const done = existsSync(join(buildDir, file));
  const badge = done
    ? '<span class="ok">generated</span>'
    : '<span class="pend">pending</span>';
  const img = done
    ? `<img src="./${file}" alt="${it.title}" loading="lazy" />`
    : `<div class="ph">pending</div>`;
  return `    <figure class="card" id="${it.slug}">
      ${img}
      <figcaption>
        <span class="slug">${it.slug}</span>
        <h3>${it.title}</h3>
        <p class="meta">${it.role} · ${it.source} · 576×1024 · 14 steps · ${badge}</p>
        <details><summary>prompt</summary><p class="prompt">${it.prompt}</p></details>
      </figcaption>
    </figure>`;
}).join("\n");

const generated = items.filter((it) => existsSync(join(buildDir, `${it.slug}.png`))).length;

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Promotion Sheet — idea-003</title>
<style>
  :root { --bg:#0f1115; --fg:#e8ecf1; --muted:#9aa4b2; --accent:#7cc4ff; --card:#171a21; --ok:#3ddc97; --pend:#ffc266; }
  * { box-sizing:border-box; }
  body { margin:0; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif; background:var(--bg); color:var(--fg); line-height:1.55; }
  nav.shared-nav { position:sticky; top:0; z-index:10; display:flex; flex-wrap:wrap; gap:6px; padding:10px 16px; background:rgba(20,23,30,.95); border-bottom:1px solid #232833; backdrop-filter:blur(6px); }
  nav.shared-nav a { color:var(--muted); text-decoration:none; font-size:13px; padding:5px 10px; border-radius:8px; }
  nav.shared-nav a:hover { color:var(--fg); background:#232833; }
  nav.shared-nav a.active { color:#0f1115; background:var(--accent); font-weight:600; }
  main { max-width:1180px; margin:0 auto; padding:28px 20px 64px; }
  h1 { font-size:26px; margin:8px 0 4px; }
  p.lead { color:var(--muted); margin-top:0; }
  .grid { display:grid; gap:16px; grid-template-columns:repeat(auto-fill,minmax(300px,1fr)); margin-top:18px; align-items:start; }
  .card { margin:0; background:var(--card); border:1px solid #232833; border-radius:12px; overflow:hidden; }
  .card img { width:100%; display:block; aspect-ratio:9/16; object-fit:cover; background:#0b0d11; }
  .card .ph { aspect-ratio:9/16; display:flex; align-items:center; justify-content:center; color:var(--muted); background:repeating-linear-gradient(45deg,#12151b,#12151b 12px,#151922 12px,#151922 24px); }
  figcaption { padding:12px 14px 16px; }
  .slug { font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:11.5px; color:var(--accent); }
  figcaption h3 { margin:4px 0 6px; font-size:15px; }
  .meta { margin:0; font-size:12px; color:var(--muted); }
  .ok { color:var(--ok); font-weight:600; }
  .pend { color:var(--pend); font-weight:600; }
  details { margin-top:8px; }
  summary { cursor:pointer; font-size:12px; color:var(--muted); }
  .prompt { font-size:12.5px; color:var(--muted); }
</style>
</head>
<body>
<nav class="shared-nav">
${nav}
</nav>
<main>
  <h1>Promotion Sheet — The Covenant of the Rain</h1>
  <p class="lead">Hero-unit promotional stills extracted from <code>source/idea.md</code> and the script. FLUX.3 Klein, 576×1024, 14 steps, CFG 1. <strong>${generated}/${items.length}</strong> generated.</p>
  <div class="grid">
${cards}
  </div>
</main>
</body>
</html>
`;

writeFileSync(join(buildDir, "index.html"), html);
console.log(`index.html updated: ${generated}/${items.length} generated`);
