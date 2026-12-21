#!/usr/bin/env node
// Build build/segment-image/index.html for the Segment Images stage.
// Embeds the shared nav-menu component and lists every generated segment
// start-frame image by slug. Safe to re-run after every generated image.

import { readFileSync, writeFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";

const WS = "/Volumes/lok-data/clients/loklok/reactflow-socket-graph/data/make-video/workspace";
const BUILD = path.join(WS, "video/noah-ark/build");
const BASE = "/data/make-video/workspace/video/noah-ark";
const PLAN = path.join(BUILD, "segment-plan/segment-plan.json");
const NAV = path.join(BUILD, "nav-menu/nav-menu.html");
const OUT_DIR = path.join(BUILD, "segment-image");
const OUT = path.join(OUT_DIR, "index.html");

const plan = JSON.parse(readFileSync(PLAN, "utf8"));
const segments = plan.segments.slice().sort((a, b) => a.order - b.order);

// nav component: everything from the opening <div class="site-nav-wrap" onwards
const navRaw = readFileSync(NAV, "utf8");
const navStart = navRaw.indexOf('<div\n  class="site-nav-wrap"');
const nav = navStart === -1 ? navRaw : navRaw.slice(navStart);

const esc = (s) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const rows = segments.map((s) => {
  const file = path.join(OUT_DIR, `${s.slug}.png`);
  const exists = existsSync(file);
  const bytes = exists ? statSync(file).size : 0;
  return { seg: s, exists, bytes };
});

const done = rows.filter((r) => r.exists).length;
const total = rows.length;
const percent = total ? Math.round((done / total) * 100) : 0;
const complete = done === total;

const cards = rows
  .map(({ seg, exists, bytes }) => {
    const refs = seg.references
      .slice()
      .sort((a, b) => a.order - b.order)
      .map(
        (r) =>
          `<li><span class="ref__kind">${esc(r.kind)}</span> <code>${esc(r.slug)}</code></li>`
      )
      .join("\n            ");
    const media = exists
      ? `<img class="shot__img" src="${esc(BASE)}/build/segment-image/${esc(seg.slug)}.png" width="512" height="512" loading="lazy" decoding="async" alt="Start-frame keyframe for segment ${esc(seg.id)} — ${esc(seg.title)}." />`
      : `<p class="shot__pending" role="status">Keyframe not generated yet</p>`;
    return `        <li class="shot" id="${esc(seg.id)}" data-slug="${esc(seg.slug)}" data-state="${exists ? "ready" : "pending"}">
          <figure class="shot__figure">
            ${media}
            <figcaption class="shot__cap">
              <span class="shot__step">${esc(seg.id)} · ${esc(seg.act)}</span>
              <span class="shot__title">${esc(seg.title)}</span>
            </figcaption>
          </figure>
          <div class="shot__body">
            <p class="shot__slug"><code>${esc(seg.slug)}.png</code></p>
            <p class="shot__summary">${esc(seg.summary)}</p>
            <p class="shot__prompt">${esc(seg.startFramePrompt)}</p>
            <details class="shot__refs">
              <summary>${seg.references.length} reference${seg.references.length === 1 ? "" : "s"} · 256 × 256 rescale</summary>
              <ul>
            ${refs}
              </ul>
            </details>
            <dl class="shot__meta">
              <div><dt>File</dt><dd><code>build/segment-image/${esc(seg.slug)}.png</code></dd></div>
              <div><dt>Size</dt><dd>${exists ? `${bytes.toLocaleString("en-US")} bytes` : "—"}</dd></div>
              <div><dt>Duration</dt><dd>${esc(seg.durationSeconds)} s</dd></div>
              <div><dt>Refs</dt><dd>${seg.references.length}</dd></div>
            </dl>
          </div>
        </li>`;
  })
  .join("\n");

const html = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Segment Images · The Covenant of the Rain</title>
    <meta name="description" content="Segment Images — ${done} of ${total} start-frame keyframes rendered at 512 × 512, 16 steps, from the segment plan and its rescaled 256 × 256 references." />
    <link rel="stylesheet" href="${BASE}/build/nav-menu/nav-menu.css" />
    <style>
      .page {
        width: min(100% - (var(--nav-gutter) * 2), var(--container-max));
        margin-inline: auto;
        padding-block: var(--space-lg) var(--space-xl);
      }
      .page > section + section { margin-block-start: var(--space-lg); }
      .back { margin-block-end: var(--space-sm); }
      .back a {
        display: inline-flex;
        align-items: center;
        gap: var(--space-xs);
        min-height: 2.75rem;
        font-weight: 650;
      }
      .hero {
        padding: clamp(1.25rem, 0.9rem + 2vw, 2.5rem);
        background-color: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-lg);
        box-shadow: var(--shadow-md);
      }
      .hero__eyebrow {
        margin-block-end: var(--space-2xs);
        font-size: var(--text-xs);
        font-weight: 700;
        letter-spacing: 0.14em;
        text-transform: uppercase;
        color: var(--color-accent);
      }
      .hero h1 { margin-block-end: var(--space-sm); font-size: var(--text-fluid-display); color: var(--color-text); }
      .hero__lede { max-width: 64ch; color: var(--color-text-muted); font-size: var(--text-lg); }
      .hero__meta {
        display: grid;
        gap: var(--space-sm) var(--space-lg);
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
        margin-block-start: var(--space-lg);
        padding-block-start: var(--space-md);
        border-block-start: 1px solid var(--color-border);
        font-size: var(--text-sm);
      }
      .hero__meta dt {
        font-size: var(--text-xs);
        font-weight: 700;
        letter-spacing: 0.1em;
        text-transform: uppercase;
        color: var(--color-text-muted);
      }
      .hero__meta dd { margin-block-start: var(--space-2xs); font-weight: 600; overflow-wrap: anywhere; }
      .hero__bar {
        margin-block-start: var(--space-md);
        block-size: 0.65rem;
        border-radius: var(--radius-pill);
        background-color: var(--color-surface-2);
        border: 1px solid var(--color-border);
        overflow: hidden;
      }
      .hero__bar span { display: block; block-size: 100%; inline-size: ${percent}%; background-color: var(--color-primary); }
      .panel {
        padding: clamp(1rem, 0.8rem + 1vw, 1.75rem);
        background-color: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-lg);
      }
      .panel h2 { margin-block-end: var(--space-sm); font-size: var(--text-xl); }
      .panel p { max-width: 70ch; color: var(--color-text-muted); }
      .panel p + p { margin-block-start: var(--space-sm); }
      .panel ul { margin-block-start: var(--space-sm); padding-inline-start: 1.15rem; color: var(--color-text-muted); max-width: 70ch; }
      .panel li + li { margin-block-start: var(--space-xs); }
      .shots {
        display: grid;
        gap: var(--space-md);
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr));
        margin-block-start: var(--space-md);
        padding: 0;
        list-style: none;
      }
      .shot {
        display: flex;
        flex-direction: column;
        min-inline-size: 0;
        background-color: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-lg);
        box-shadow: var(--shadow-sm);
        overflow: hidden;
      }
      .shot[data-state="pending"] { border-style: dashed; }
      .shot__figure { margin: 0; }
      .shot__img {
        display: block;
        inline-size: 100%;
        block-size: auto;
        aspect-ratio: 1 / 1;
        object-fit: cover;
        background-color: var(--color-surface-2);
      }
      .shot__pending {
        display: grid;
        place-items: center;
        margin: 0;
        aspect-ratio: 1 / 1;
        padding: var(--space-sm);
        background-color: var(--color-surface-2);
        color: var(--color-text-muted);
        font-size: var(--text-sm);
        text-align: center;
      }
      .shot__cap {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        gap: var(--space-xs);
        padding: var(--space-sm) var(--space-md) 0;
      }
      .shot__step {
        font-family: var(--nav-mono);
        font-size: var(--text-xs);
        font-weight: 700;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        color: var(--color-accent);
      }
      .shot__title { font-size: var(--text-lg); font-weight: 650; color: var(--color-text); }
      .shot__body { display: flex; flex-direction: column; gap: var(--space-xs); padding: var(--space-sm) var(--space-md) var(--space-md); }
      .shot__slug { margin: 0; font-size: var(--text-xs); color: var(--color-text-muted); overflow-wrap: anywhere; }
      .shot__slug code { padding: 0.1rem 0.35rem; background-color: var(--color-surface-2); border-radius: var(--radius-sm); }
      .shot__summary { margin: 0; color: var(--color-text); font-size: var(--text-sm); }
      .shot__prompt { margin: 0; color: var(--color-text-muted); font-size: var(--text-xs); line-height: 1.6; }
      .shot__refs { font-size: var(--text-xs); color: var(--color-text-muted); }
      .shot__refs summary { cursor: pointer; min-height: 2.75rem; display: flex; align-items: center; font-weight: 650; }
      .shot__refs ul { margin: var(--space-2xs) 0 0; padding-inline-start: 1.15rem; }
      .shot__refs li { overflow-wrap: anywhere; }
      .ref__kind {
        display: inline-block;
        padding: 0.05rem 0.4rem;
        border: 1px solid var(--color-border);
        border-radius: var(--radius-pill);
        background-color: var(--color-surface-2);
        font-size: 0.7rem;
        font-weight: 650;
      }
      .shot__meta {
        display: grid;
        gap: var(--space-2xs) var(--space-sm);
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr));
        margin: 0;
        padding-block-start: var(--space-xs);
        border-block-start: 1px solid var(--color-border);
        font-size: var(--text-xs);
      }
      .shot__meta dt { font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--color-text-muted); }
      .shot__meta dd { margin: var(--space-2xs) 0 0; font-weight: 600; overflow-wrap: anywhere; }
      .shot__meta code { font-family: var(--nav-mono); }
      .table-wrap { overflow-x: auto; margin-block-start: var(--space-sm); }
      .stage-table { width: 100%; border-collapse: collapse; font-size: var(--text-sm); overflow-wrap: anywhere; }
      .stage-table caption { text-align: start; color: var(--color-text-muted); font-size: var(--text-xs); padding-block-end: var(--space-xs); }
      .stage-table th, .stage-table td {
        text-align: start;
        padding: var(--space-xs) var(--space-sm);
        border-block-end: 1px solid var(--color-border);
        vertical-align: top;
      }
      .stage-table thead th { font-size: var(--text-xs); letter-spacing: 0.08em; text-transform: uppercase; color: var(--color-text-muted); }
      .stage-table tbody tr:last-child th, .stage-table tbody tr:last-child td { border-block-end: 0; }
      .stage-table__num { font-family: var(--nav-mono); font-variant-numeric: tabular-nums; color: var(--color-text-muted); }
      .state { display: inline-flex; align-items: center; gap: 0.3rem; font-weight: 650; }
      .state--ready { color: var(--color-primary); }
      .state--pending { color: var(--color-text-muted); }
      @media (prefers-reduced-motion: no-preference) {
        .shot { transition: box-shadow 0.2s ease, transform 0.2s ease; }
        .shot:hover { box-shadow: var(--shadow-md); transform: translateY(-2px); }
      }
    </style>
  </head>
  <body>
${nav}
    <main class="page" id="main">
      <p class="back"><a href="${BASE}/build/index.html"><span aria-hidden="true">←</span> Build overview</a></p>

      <section class="hero" aria-labelledby="page-title">
        <p class="hero__eyebrow">Step 05 · Segment Images</p>
        <h1 id="page-title">Segment Images</h1>
        <p class="hero__lede">One start-frame keyframe per segment — 512 × 512 at 16 steps — locking composition, light and colour before motion. Each keyframe is generated from that segment's start-frame prompt plus its own references, every reference rescaled to exactly 256 × 256 with ffmpeg (whole frame kept, never cropped, stretched or upscaled) so generation stays fast.</p>
        <dl class="hero__meta">
          <div><dt>Page</dt><dd><code>build/segment-image/index.html</code></dd></div>
          <div><dt>Stage id</dt><dd><code>segment-images</code></dd></div>
          <div><dt>Keyframes</dt><dd>${done} / ${total} · ${percent}%</dd></div>
          <div><dt>Model</dt><dd>unsloth/flux-3-image-klein-GGUF</dd></div>
          <div><dt>Resolution</dt><dd>512 × 512 · 16 steps</dd></div>
          <div><dt>References</dt><dd>${plan.referenceCount} individual files · 256 × 256</dd></div>
          <div><dt>Status</dt><dd>${complete ? "Complete — every segment has a keyframe" : "Running — keyframes still being generated"}</dd></div>
        </dl>
        <div class="hero__bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}" aria-valuetext="${done} of ${total} segment keyframes rendered · ${percent}%" aria-label="Segment keyframe progress">
          <span></span>
        </div>
      </section>

      <section class="panel" aria-labelledby="how-heading">
        <h2 id="how-heading">How each keyframe is made</h2>
        <ul>
          <li>Read the segment plan: <a href="${BASE}/build/segment-plan/index.html">build/segment-plan/index.html</a> — ${total} segments, ${plan.referenceCount} individual reference images.</li>
          <li>Rescale every reference for a segment to exactly 256 × 256 px with ffmpeg into <code>build/_temp/&lt;segment-slug&gt;/refs/</code>, keeping the whole image content — no cropping, stretching, overlapping, duplication, and never upscaled beyond its original size.</li>
          <li>Generate the start-frame image at 512 × 512 with 16 steps on <code>lok-macbookpro-m4.tail54627f.ts.net</code> (fallback <code>m1max64g-lok.tail54627f.ts.net</code>), passing only the rescaled references.</li>
          <li>Review every rendered keyframe against its prompt, references and the shared art style; reuse a good existing file unchanged and regenerate anything missing, empty, unreadable, corrupted or visually broken.</li>
          <li>Publish the results here, one card per segment slug, and keep the shared navigation and progress manifest current.</li>
        </ul>
      </section>

      <section aria-labelledby="shots-heading">
        <h2 id="shots-heading">Segment keyframes</h2>
        <p class="hero__lede">${done} of ${total} keyframes rendered. Every card is keyed by its segment slug, so each file can be referenced precisely.</p>
        <ol class="shots">
${cards}
        </ol>
      </section>

      <section class="panel" aria-labelledby="index-heading">
        <h2 id="index-heading">Keyframe index</h2>
        <div class="table-wrap">
          <table class="stage-table">
            <caption>Every segment start-frame image by slug, in plan order.</caption>
            <thead>
              <tr><th scope="col">#</th><th scope="col">Slug</th><th scope="col">Title</th><th scope="col">Refs</th><th scope="col">File</th><th scope="col">State</th></tr>
            </thead>
            <tbody>
${rows
  .map(
    ({ seg, exists }) => `              <tr>
                <th scope="row" class="stage-table__num">${esc(seg.id)}</th>
                <td><a href="#${esc(seg.id)}"><code>${esc(seg.slug)}</code></a></td>
                <td>${esc(seg.title)}</td>
                <td class="stage-table__num">${seg.references.length}</td>
                <td><code>build/segment-image/${esc(seg.slug)}.png</code></td>
                <td><span class="state state--${exists ? "ready" : "pending"}">${exists ? "rendered" : "pending"}</span></td>
              </tr>`
  )
  .join("\n")}
            </tbody>
          </table>
        </div>
      </section>
    </main>

    <footer class="site-footer">
      <div class="nav-shell site-footer__inner">
        <p>The Covenant of the Rain · stage 05 Segment Images · ${done}/${total} keyframes at 512 × 512 · shared navigation asset <strong>noah-ark-nav-menu-v2</strong> · <a href="${BASE}/build/nav-menu/nav-menu.json">nav-menu.json</a></p>
      </div>
    </footer>
  </body>
</html>
`;

writeFileSync(OUT, html);
console.log(JSON.stringify({ page: OUT, done, total, percent, complete }));
