#!/usr/bin/env node
// Regenerates video/idea-003/build/places/index.html from the manifest, the
// on-disk PNGs and the QA record. Run after EVERY generated image.
// Keeps the shared navigation menu.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..", "..", ".."); // workspace root
const buildDir = join(root, "video/idea-003/build/places");
const items = JSON.parse(readFileSync(join(here, "places-items.json"), "utf8"));
const qa = existsSync(join(here, "places-qa.json"))
  ? JSON.parse(readFileSync(join(here, "places-qa.json"), "utf8"))
  : {};

const pngSize = (file) => {
  try {
    const b = readFileSync(file).subarray(0, 33);
    if (b.toString("ascii", 1, 4) !== "PNG") return null;
    return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  } catch {
    return null;
  }
};

const nav = [
  ["../../index.html", "Home"],
  ["../../source/idea.md", "Idea"],
  ["../promotion-sheet/index.html", "Promotion"],
  ["../characters/faces/index.html", "Faces"],
  ["../characters/clothes/index.html", "Clothes"],
  ["./index.html", "Places"],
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

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const cards = items.map((it, i) => {
  const file = join(buildDir, `${it.slug}.png`);
  const done = existsSync(file);
  const size = done ? pngSize(file) : null;
  const q = qa[it.slug];
  const promptFile = join(here, `prompt-${it.slug}.txt`);
  const prompt = existsSync(promptFile) ? readFileSync(promptFile, "utf8").trim() : "";
  const status = !done
    ? '<span class="warn">generating</span>'
    : q && q.status === "pass"
      ? `<span class="ok">QA pass${q.seed ? ` · seed ${q.seed}` : ""}</span>`
      : q
        ? `<span class="warn">QA ${esc(q.status)}</span>`
        : '<span class="warn">QA pending</span>';
  const img = done
    ? `<img src="./${it.slug}.png" alt="${esc(it.title)}" loading="lazy" />`
    : `<div class="ph">generating…</div>`;
  const notes = q && q.notes ? ` <br />QA: ${esc(q.notes)}` : "";
  return `    <div class="card" id="${it.slug}">
      <h3>${i + 1} · ${esc(it.title)}</h3>
      <div class="scene">${esc(it.scene)} · ${esc(it.ref)}</div>
      ${img}
      <div class="meta">slug <code>${it.slug}</code><br />${size ? `${size.w} × ${size.h}` : "576 × 1024"} · 14 steps · text-to-image<br />status ${status}${notes}</div>
      <details><summary>prompt</summary><p class="prompt">${esc(prompt)}</p></details>
    </div>`;
}).join("\n");

const generated = items.filter((it) => existsSync(join(buildDir, `${it.slug}.png`))).length;

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Places — idea-003 (The Covenant of the Rain)</title>
<style>
  :root { --bg:#0f1115; --fg:#e8ecf1; --muted:#9aa4b2; --accent:#7cc4ff; --card:#171a21; --ok:#3ddc97; --warn:#ffc46b; --no:#ff6b6b; }
  * { box-sizing:border-box; }
  body { margin:0; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif; background:var(--bg); color:var(--fg); line-height:1.55; }
  nav.shared-nav { position:sticky; top:0; z-index:10; display:flex; flex-wrap:wrap; gap:6px; padding:10px 16px; background:rgba(20,23,30,.95); border-bottom:1px solid #232833; backdrop-filter:blur(6px); }
  nav.shared-nav a { color:var(--muted); text-decoration:none; font-size:13px; padding:5px 10px; border-radius:8px; }
  nav.shared-nav a:hover { color:var(--fg); background:#232833; }
  nav.shared-nav a.active { color:#0f1115; background:var(--accent); font-weight:600; }
  main { max-width:1100px; margin:0 auto; padding:28px 20px 64px; }
  h1 { font-size:26px; margin:8px 0 4px; }
  h2 { font-size:19px; margin:28px 0 10px; border-bottom:1px solid #232833; padding-bottom:6px; }
  p.lead { color:var(--muted); margin-top:0; }
  .grid { display:grid; gap:16px; grid-template-columns:repeat(auto-fit,minmax(300px,1fr)); margin-top:14px; }
  .card { background:var(--card); border:1px solid #232833; border-radius:12px; padding:14px; display:flex; flex-direction:column; gap:8px; }
  .card h3 { margin:0; font-size:16px; }
  .card img { width:100%; border-radius:8px; border:1px solid #232833; background:#0b0d11; }
  .card .ph { width:100%; aspect-ratio:576/1024; border-radius:8px; border:1px dashed #2c333f; display:flex; align-items:center; justify-content:center; color:var(--muted); font-size:13px; }
  .meta { font-size:12.5px; color:var(--muted); }
  .meta code { background:#232833; padding:1px 5px; border-radius:5px; }
  .scene { font-size:13px; color:var(--accent); }
  details summary { cursor:pointer; font-size:12.5px; color:var(--muted); }
  p.prompt { font-size:12px; color:var(--muted); }
  .ok { color:var(--ok); font-weight:600; }
  .warn { color:var(--warn); font-weight:600; }
  .no { color:var(--no); font-weight:600; }
  ul { margin:8px 0 0; padding-left:18px; font-size:14px; }
</style>
</head>
<body>
<nav class="shared-nav">
${nav}
</nav>
<main>
  <h1>Places — idea-003 “The Covenant of the Rain”</h1>
  <p class="lead">Step 3.0 — every location extracted from <code>source/script.md</code> (Noah / Genesis 6–9), one image per place rendered with FLUX.3 Klein. <strong>${generated}/${items.length}</strong> generated.</p>

  <h2>Generation settings</h2>
  <ul>
    <li>Skill: <code>skills/image-flux-ai/execution-code.ts</code> (FLUX.3 Klein, <code>unsloth/flux-3-image-klein-GGUF</code>)</li>
    <li>Resolution <code>576 x 1024</code> (both multiples of 16) · <code>14</code> steps · CFG 1 · empty negative (CFG 1 ignores negatives)</li>
    <li>Server <code>lok-macbookpro-m4.tail54627f.ts.net</code> · text-to-image (no <code>--init</code>, no <code>--ref</code>)</li>
    <li>Unique slug per image, PNG written next to this page, never overwritten; index rebuilt after every generation</li>
    <li>Lessons applied: dense descriptive prose in medium → subject → environment → lighting → camera order; no tag spam, no quality buzzwords, no negative prompts, no artist names</li>
    <li>Art style applied to all: high-end 3D animated feature film still, stylized 3D CG render, sculpted forms, catch-lights, subsurface scattering, warm bounce light, volumetric depth, 35mm shallow depth of field</li>
  </ul>

  <h2>Locations (${items.length})</h2>
  <div class="grid">
${cards}
  </div>
</main>
</body>
</html>
`;

writeFileSync(join(buildDir, "index.html"), html);
console.log(`places/index.html rebuilt — ${generated}/${items.length} generated`);
