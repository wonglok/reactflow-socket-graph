#!/usr/bin/env node
/**
 * Renders the Segment Plan page assets for idea-003.
 *
 *   node render-plan.mjs
 *
 * Reads  ./segment-plan.json
 * Writes ./prompts/seg-XX-frame.txt, ./prompts/seg-XX-video.txt and ./index.html
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const plan = JSON.parse(readFileSync(join(here, "segment-plan.json"), "utf8"));

const esc = (s) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const pad = (n) => String(n).padStart(2, "0");

/* ---------- per-segment prompt text files ---------- */
mkdirSync(join(here, "prompts"), { recursive: true });
for (const seg of plan.segments) {
  const n = pad(seg.index);
  const frameRefs = seg.references
    .map((r) => `${r.kind}\t${r.slug}\t${r.path}\t${r.role}`)
    .join("\n");
  writeFileSync(
    join(here, "prompts", `${seg.slug}-frame.txt`),
    [
      `# ${seg.id} — ${seg.title} (start-frame image prompt)`,
      `segment ${seg.index}/${plan.timing.segmentCount} · ${seg.act}`,
      `resolution ${plan.settings.frameImage.resolution} · steps ${plan.settings.frameImage.steps} · mode text-to-image + references`,
      "",
      "## start-frame image prompt",
      seg.startFramePrompt + plan.artStyle,
      "",
      "## references (init = first hero/place entry, rest as --ref)",
      frameRefs,
      "",
    ].join("\n"),
    "utf8",
  );
  writeFileSync(
    join(here, "prompts", `${seg.slug}-video.txt`),
    [
      `# ${seg.id} — ${seg.title} (image-to-video prompt)`,
      `first frame ./segment-frame-image/${seg.slug}.png`,
      `resolution ${plan.settings.video.resolution} · seconds ${plan.settings.video.seconds} · steps ${plan.settings.video.steps} · trimmed to ${plan.timing.trimmedSeconds}s`,
      "",
      seg.videoPrompt,
      "",
    ].join("\n"),
    "utf8",
  );
}
void esc;
void pad;

/* ---------- index.html ---------- */
const segCards = plan.segments
  .map((seg) => {
    const n = pad(seg.index);
    const refs = seg.references
      .map(
        (r) =>
          `<li class="ref ref--${r.kind}"><span class="ref__kind">${esc(
            r.kind === "hero"
              ? "hero unit"
              : r.kind === "place"
                ? "place"
                : r.kind === "character-face"
                  ? "character · face"
                  : "character · clothes",
          )}</span> <code>${esc(r.slug)}</code><span class="ref__role">${esc(r.role)}</span><span class="ref__path">${esc(r.path)}</span></li>`,
      )
      .join("\n          ");
    return `
      <article class="card" id="${esc(seg.slug)}">
        <header class="card__head">
          <span class="card__num">${n}</span>
          <h2>${esc(seg.title)}</h2>
        </header>
        <div class="chips">
          <span class="chip chip--time">${seg.startSeconds.toFixed(2)}s &rarr; ${seg.endSeconds.toFixed(2)}s</span>
          <span class="chip">${plan.timing.trimmedSeconds}s final</span>
          <span class="chip">${plan.timing.generationSeconds}s generated</span>
          <span class="chip">${esc(seg.id)}</span>
        </div>
        <p class="beat"><strong>${esc(seg.act)}</strong><br>${esc(seg.beat)}</p>
        <section class="block">
          <h3>Start-frame image prompt</h3>
          <p class="hint">FLUX.3 Klein &middot; ${esc(plan.settings.frameImage.resolution)} &middot; ${plan.settings.frameImage.steps} steps &middot; text-to-image with the references below</p>
          <details class="prompt" open><summary>Prompt</summary><pre>${esc(
            seg.startFramePrompt + plan.artStyle,
          )}</pre></details>
          <p class="hint">File: <code>./segment-frame-image/${esc(seg.slug)}.png</code> &middot; copy: <code>./prompts/${esc(seg.slug)}-frame.txt</code></p>
        </section>
        <section class="block">
          <h3>References</h3>
          <ul class="refs">
          ${refs}
          </ul>
        </section>
        <section class="block">
          <h3>Video prompt (image-to-video)</h3>
          <p class="hint">LTX-2.5 &middot; ${esc(plan.settings.video.resolution)} &middot; ${plan.settings.video.seconds}s &middot; ${plan.settings.video.steps} steps &middot; first frame = start-frame image &middot; trimmed to ${plan.timing.trimmedSeconds}s</p>
          <details class="prompt" open><summary>Prompt</summary><pre>${esc(seg.videoPrompt)}</pre></details>
          <p class="hint">Copy: <code>./prompts/${esc(seg.slug)}-video.txt</code></p>
        </section>
      </article>`;
  })
  .join("\n");

const timeline = plan.segments
  .map(
    (seg) =>
      `<li><a href="#${esc(seg.slug)}"><span class="tl__n">${pad(
        seg.index,
      )}</span><span class="tl__t">${esc(seg.title)}</span><span class="tl__d">${seg.startSeconds.toFixed(
        2,
      )}–${seg.endSeconds.toFixed(2)}s</span></a></li>`,
  )
  .join("\n      ");

const heroRows = plan.referenceLibrary.heroUnits
  .map(
    (h) =>
      `<tr><td><code>${esc(h.slug)}</code></td><td>${esc(h.title)}</td><td><code>${esc(h.path)}</code></td><td>${plan.segments
        .filter((s) => s.references.some((r) => r.slug === h.slug))
        .map((s) => pad(s.index))
        .join(", ")}</td></tr>`,
  )
  .join("\n        ");

const charRows = plan.referenceLibrary.characters
  .map(
    (c) =>
      `<tr><td>${esc(c.name)}</td><td><code>${esc(c.face)}</code></td><td><code>${esc(c.clothes)}</code></td><td>${plan.segments
        .filter((s) => s.references.some((r) => r.slug === c.slug))
        .map((s) => pad(s.index))
        .join(", ")}</td></tr>`,
  )
  .join("\n        ");

const placeRows = plan.referenceLibrary.places
  .map(
    (p) =>
      `<tr><td><code>${esc(p.slug)}</code></td><td>${esc(p.title)}</td><td>${plan.segments
        .filter((s) => s.references.some((r) => r.slug === p.slug))
        .map((s) => pad(s.index))
        .join(", ")}</td></tr>`,
  )
  .join("\n        ");

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Segment Plan &middot; The Covenant of the Rain</title>
<style>
  :root{
    --bg:#0e0c14; --panel:#171423; --panel2:#1f1b2e; --ink:#f3efe7; --muted:#a79fbd;
    --gold:#e8b96a; --rain:#6fc7e1; --line:#2c2740; --ok:#7ddc9a; --warn:#e6c35c; --bad:#ef7b7b;
  }
  *{box-sizing:border-box}
  body{margin:0;background:radial-gradient(1200px 600px at 15% -10%,#231d38 0%,var(--bg) 60%);color:var(--ink);
    font:15px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Helvetica,Arial,sans-serif;}
  a{color:inherit}
  .site-nav{display:flex;flex-wrap:wrap;gap:.6rem 1rem;align-items:center;padding:.7rem 1.1rem;
    background:linear-gradient(90deg,rgba(232,185,106,.14),rgba(111,199,225,.10));border-bottom:1px solid var(--line);
    position:sticky;top:0;backdrop-filter:blur(8px);z-index:10}
  .site-nav__brand{font-weight:700;letter-spacing:.02em;color:var(--gold);white-space:nowrap}
  .site-nav__list{display:flex;flex-wrap:wrap;gap:.35rem .5rem;list-style:none;margin:0;padding:0}
  .site-nav__list a{display:inline-block;padding:.2rem .55rem;border-radius:999px;border:1px solid transparent;
    text-decoration:none;color:var(--muted);font-size:.82rem}
  .site-nav__list a:hover{color:var(--ink);border-color:var(--line);background:var(--panel)}
  .site-nav__list a.is-active{color:#12101a;background:var(--gold);border-color:var(--gold);font-weight:600}
  .site-nav__meta{margin-left:auto;color:var(--muted);font-size:.75rem}
  header.page{padding:1.6rem 1.1rem .6rem;max-width:1280px;margin:0 auto}
  header.page h1{margin:0 0 .3rem;font-size:1.65rem}
  header.page p{margin:0;color:var(--muted);max-width:78ch}
  .stats{display:flex;flex-wrap:wrap;gap:.5rem;margin:1rem 0 0;padding:0;list-style:none}
  .stats li{background:var(--panel);border:1px solid var(--line);border-radius:999px;padding:.3rem .75rem;font-size:.8rem;color:var(--muted)}
  .stats li b{color:var(--gold)}
  main{max-width:1280px;margin:0 auto;padding:0 1.1rem 1rem}
  h2.section{margin:1.6rem 0 .5rem;font-size:1.05rem;color:var(--gold);letter-spacing:.02em}
  .timeline{list-style:none;margin:0;padding:0;display:grid;gap:.25rem;grid-template-columns:repeat(auto-fill,minmax(280px,1fr))}
  .timeline a{display:flex;gap:.55rem;align-items:baseline;text-decoration:none;background:var(--panel);
    border:1px solid var(--line);border-radius:9px;padding:.4rem .6rem;font-size:.82rem}
  .timeline a:hover{border-color:var(--gold);color:#fff}
  .tl__n{color:var(--gold);font-variant-numeric:tabular-nums}
  .tl__t{flex:1}
  .tl__d{color:var(--muted);font-variant-numeric:tabular-nums;font-size:.75rem}
  .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(420px,1fr));gap:1.1rem;margin:0;padding:0}
  .card{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:.9rem 1rem 1.1rem;display:flex;flex-direction:column;gap:.6rem}
  .card__head{display:flex;gap:.6rem;align-items:baseline}
  .card__num{color:var(--gold);font-variant-numeric:tabular-nums;font-size:.8rem}
  .card__head h2{margin:0;font-size:1rem;line-height:1.3}
  .chips{display:flex;flex-wrap:wrap;gap:.3rem}
  .chip{font-size:.68rem;padding:.15rem .5rem;border-radius:999px;background:var(--panel2);border:1px solid var(--line);color:var(--muted)}
  .chip--time{color:#12101a;background:var(--rain);border-color:var(--rain);font-weight:700}
  .beat{margin:0;font-size:.82rem;color:var(--muted)}
  .beat strong{color:var(--rain);font-weight:600}
  .block{border-top:1px solid var(--line);padding-top:.55rem}
  .block h3{margin:0 0 .2rem;font-size:.8rem;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
  .hint{margin:.15rem 0 .35rem;font-size:.72rem;color:#8d85a6}
  .refs{list-style:none;margin:.2rem 0 0;padding:0;display:grid;gap:.25rem}
  .ref{display:flex;flex-wrap:wrap;gap:.35rem;align-items:baseline;font-size:.75rem;color:var(--muted);
    border-left:2px solid var(--line);padding-left:.5rem}
  .ref--hero{border-left-color:var(--gold)}
  .ref--place{border-left-color:var(--rain)}
  .ref--character-face{border-left-color:var(--ok)}
  .ref--character-clothes{border-left-color:var(--warn)}
  .ref__kind{font-size:.62rem;text-transform:uppercase;letter-spacing:.05em;color:#8d85a6;min-width:7.4rem}
  .ref__role{flex:1 1 100%;color:#8d85a6;font-size:.72rem}
  .ref__path{flex:1 1 100%;font-size:.68rem;color:#6f6889}
  details.prompt summary{cursor:pointer;color:var(--muted);font-size:.75rem}
  details.prompt pre{white-space:pre-wrap;font:11.5px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;color:#cfc8e3;
    background:#100e19;border:1px solid var(--line);border-radius:8px;padding:.6rem;max-height:320px;overflow:auto}
  table{width:100%;border-collapse:collapse;font-size:.78rem;color:var(--muted)}
  th,td{text-align:left;padding:.3rem .5rem;border-bottom:1px solid var(--line);vertical-align:top}
  th{color:#8d85a6;font-weight:600;font-size:.72rem;text-transform:uppercase;letter-spacing:.05em}
  code{font:12px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--rain)}
  footer{padding:1.4rem 1.1rem 2.4rem;color:var(--muted);font-size:.78rem;max-width:1280px;margin:0 auto}
</style>
</head>
<body>
<!-- shared navigation menu (Graph Idea — make-video project) -->
<!-- tokens: ../ = relative path to build/, segment-plan = slug of current page -->
<nav class="site-nav" aria-label="Project navigation">
  <span class="site-nav__brand">The Covenant of the Rain</span>
  <ul class="site-nav__list">
    <li><a href="../promotion-sheet/index.html" data-nav="promotion-sheet">Promotion Sheet</a></li>
    <li><a href="../characters/faces/index.html" data-nav="characters-faces">Characters &middot; Faces</a></li>
    <li><a href="../characters/clothes/index.html" data-nav="characters-clothes">Characters &middot; Clothes</a></li>
    <li><a href="../places/index.html" data-nav="places">Places</a></li>
    <li><a href="../segment-plan/index.html" data-nav="segment-plan" class="is-active" aria-current="page">Segment Plan</a></li>
    <li><a href="../segment-frame-image/index.html" data-nav="segment-frame-image">Segment Frames</a></li>
    <li><a href="../segment-video/index.html" data-nav="segment-video">Segment Videos</a></li>
    <li><a href="../lyrics/index.html" data-nav="lyrics">Lyrics &amp; Music</a></li>
    <li><a href="../overlays/index.html" data-nav="overlays">Overlays</a></li>
    <li><a href="../lesson-learned/index.html" data-nav="lesson-learned">Lessons Learned</a></li>
    <li><a href="../../final-output/index.html" data-nav="final-output">Final Output</a></li>
  </ul>
  <span class="site-nav__meta">idea-003</span>
</nav>

<header class="page">
  <h1>Segment Plan</h1>
  <p>${plan.timing.segmentCount} segments planned from <code>source/idea.md</code>, <code>source/script.md</code> and <code>source/context.md</code>, using the promotion-sheet hero units, the character faces and clothes, and the places. Each segment carries a start-frame image prompt, its reference list, and its own image-to-video prompt. Hero unit: <strong>${esc(plan.heroUnit)}</strong>.</p>
  <ul class="stats">
    <li><b>${plan.timing.segmentCount}</b> segments</li>
    <li><b>${plan.timing.generationSeconds}s</b> generated per clip</li>
    <li><b>${plan.timing.trimmedSeconds}s</b> after trim</li>
    <li><b>${plan.timing.totalTrimmedSeconds}s</b> finished song</li>
    <li>minimum <b>${plan.timing.minDurationSeconds}s</b> &middot; meets minimum: <b>${plan.timing.meetsMinimum ? "yes" : "no"}</b> (+${plan.timing.marginSeconds}s)</li>
    <li>frames <b>${esc(plan.settings.frameImage.resolution)}</b> &middot; video <b>${esc(plan.settings.video.resolution)}</b></li>
  </ul>
  <p class="hint">${esc(plan.timing.note)}</p>
</header>

<main>
  <h2 class="section">Timeline</h2>
  <ul class="timeline">
      ${timeline}
  </ul>

  <h2 class="section">Reference coverage</h2>
  <table>
    <thead><tr><th>Hero unit</th><th>Title</th><th>File</th><th>Segments</th></tr></thead>
    <tbody>
        ${heroRows}
    </tbody>
  </table>
  <table>
    <thead><tr><th>Character</th><th>Face</th><th>Clothes</th><th>Segments</th></tr></thead>
    <tbody>
        ${charRows}
    </tbody>
  </table>
  <table>
    <thead><tr><th>Place</th><th>Title</th><th>Segments</th></tr></thead>
    <tbody>
        ${placeRows}
    </tbody>
  </table>

  <h2 class="section">Segments</h2>
  <div class="grid">
${segCards}
  </div>
</main>

<footer>
  <p>Plan manifest: <a href="./segment-plan.json"><code>segment-plan.json</code></a> &middot; prompt copies in <code>./prompts/</code> &middot; renderer <code>./render-plan.mjs</code>.</p>
  <p>Start frames: FLUX.3 Klein, ${esc(plan.settings.frameImage.resolution)}, ${plan.settings.frameImage.steps} steps, text-to-image with hero/character/place references. Segment video: LTX-2.5, ${esc(plan.settings.video.resolution)}, ${plan.settings.video.seconds}s at ${plan.settings.video.steps} steps, image-to-video from the start frame, trimmed to ${plan.timing.trimmedSeconds}s. Primary server <code>${esc(plan.settings.frameImage.server)}</code>, fallback <code>${esc(plan.settings.frameImage.fallbackServer)}</code>.</p>
  <p>Generated ${esc(plan.generatedAt)} &middot; idea-003</p>
</footer>
</body>
</html>
`;

writeFileSync(join(here, "index.html"), html, "utf8");
console.log(`segment-plan: ${plan.segments.length} segments, ${plan.timing.totalTrimmedSeconds}s total`);
console.log(`wrote ${join(here, "index.html")}`);
console.log(`wrote ${plan.segments.length * 2} prompt files in ${join(here, "prompts")}`);
