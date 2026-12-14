#!/usr/bin/env node
// Rebuild ./video/idea-003/build/characters/faces/index.html from faces-items.json.
// Marks each card generated when the matching PNG exists next to the page.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const TMP = dirname(fileURLToPath(import.meta.url));
const ROOT = join(TMP, "..", "..", "..", ".."); // workspace root
const OUT = join(ROOT, "video", "idea-003", "build", "characters", "faces");
const items = JSON.parse(readFileSync(join(TMP, "faces-items.json"), "utf8"));

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const done = items.filter((it) => existsSync(join(OUT, it.slug + ".png"))).length;

const card = (it) => {
  const png = join(OUT, it.slug + ".png");
  const has = existsSync(png);
  return `    <figure class="card" id="${it.slug}">
      ${has
        ? `<img src="./${it.slug}.png" alt="${esc(it.title)}" width="512" height="512" />`
        : `<div class="ph">pending</div>`}
      <figcaption>
        <span class="slug">${it.slug}</span>
        <h3>${esc(it.title)}</h3>
        <p class="meta">${esc(it.role)} · ${esc(it.source)} · 512×512 · 14 steps · <span class="${has ? "ok" : "pend"}">${has ? "generated ✓" : "pending"}</span></p>
        <details><summary>prompt</summary><p class="prompt">${esc(it.prompt)} High-end 3D animated feature film still, stylized 3D CG render, caricatured appealing proportions, soft rounded sculpted forms, large expressive eyes with glossy catch-lights, smooth skin with subtle subsurface scattering, tactile stylized materials with simplified fabric folds and sculpted hair clumps, rich cinematic lighting with soft global illumination, warm bounce light, volumetric atmospheric depth, gentle colour in the shadows, 35mm cinematic lens with shallow depth of field, vibrant harmonious palette, clean silhouette read.</p></details>
      </figcaption>
    </figure>`;
};

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Character Faces — idea-003</title>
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
  h2 { font-size:19px; margin:28px 0 10px; border-bottom:1px solid #232833; padding-bottom:6px; }
  p.lead { color:var(--muted); margin-top:0; }
  ul.rules { color:var(--muted); font-size:14px; }
  .grid { display:grid; gap:16px; grid-template-columns:repeat(auto-fill,minmax(280px,1fr)); margin-top:18px; align-items:start; }
  .card { margin:0; background:var(--card); border:1px solid #232833; border-radius:12px; overflow:hidden; }
  .card img { width:100%; display:block; aspect-ratio:1/1; object-fit:cover; background:#0b0d11; }
  .card .ph { aspect-ratio:1/1; display:flex; align-items:center; justify-content:center; color:var(--muted); background:repeating-linear-gradient(45deg,#12151b,#12151b 12px,#151922 12px,#151922 24px); }
  figcaption { padding:12px 14px 16px; }
  .slug { font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:11.5px; color:var(--accent); }
  figcaption h3 { margin:4px 0 6px; font-size:15px; }
  .meta { margin:0; font-size:12px; color:var(--muted); }
  .ok { color:var(--ok); font-weight:600; }
  .pend { color:var(--pend); font-weight:600; }
  details { margin-top:8px; }
  summary { cursor:pointer; font-size:12px; color:var(--muted); }
  .prompt { font-size:12.5px; color:var(--muted); }
  code { background:#232833; padding:1px 5px; border-radius:5px; font-size:12.5px; }
</style>
</head>
<body>
<nav class="shared-nav">
  <a href="../../index.html">Home</a>
  <a href="../../source/idea.md">Idea</a>
  <a href="../promotion-sheet/index.html">Promotion</a>
  <a href="./index.html" class="active">Faces</a>
  <a href="../characters/clothes/index.html">Clothes</a>
  <a href="../../build/places/index.html">Places</a>
  <a href="../segment-plan/index.html">Segment Plan</a>
  <a href="../segment-frame-image/index.html">Frames</a>
  <a href="../segment-video/index.html">Videos</a>
  <a href="../lyrics/index.html">Lyrics</a>
  <a href="../overlays/index.html">Overlays</a>
  <a href="../../lesson-learned/index.html">Lessons</a>
  <a href="../final-output/index.html">Final Output</a>
</nav>
<main>
  <h1>Character Faces — idea-003 “The Covenant of the Rain”</h1>
  <p class="lead">Step 2.1 — every character face extracted from <code>source/script.md</code> (Noah / Genesis 6–9), one image per character with FLUX.3 Klein at 512×512, 14 steps, CFG 1. <strong>${done}/${items.length}</strong> generated.</p>

  <h2>Generation settings</h2>
  <ul class="rules">
    <li>Skill: <code>skills/image-flux-ai/execution-code.ts</code> (FLUX.3 Klein, <code>unsloth/flux-3-image-klein-GGUF</code>)</li>
    <li>Resolution <code>512 x 512</code> · <code>14</code> steps · CFG 1 (no negative prompts) · server <code>lok-macbookpro-m4.tail54627f.ts.net</code> (fallback <code>m1max64g-lok.tail54627f.ts.net</code>)</li>
    <li>Face prompt guide: <code>skills/prompt-guides/face/high-trust.md</code> — eye-level MCU, Duchenne smile, direct eye contact with catch-lights, open relaxed pose, muted harmonious styling, soft diffused key light, authentic skin texture, 85mm f/2.0</li>
    <li>Shared art style: high-end 3D animated feature film still, stylized 3D CG render, sculpted forms, glossy catch-lights, subsurface scattering, warm bounce light, volumetric depth, 35mm shallow depth of field</li>
    <li>Unique slug per image, PNG written next to this page, never overwritten</li>
  </ul>

  <div class="grid">
${items.map(card).join("\n")}
  </div>
</main>
</body>
</html>
`;

writeFileSync(join(OUT, "index.html"), html);
console.log(`faces index rebuilt: ${done}/${items.length} generated`);
