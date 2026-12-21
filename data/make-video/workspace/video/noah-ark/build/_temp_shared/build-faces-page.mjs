#!/usr/bin/env node
// build-faces-page.mjs — renders build/characters/faces/index.html
// Embeds the shared navigation component verbatim, marks Characters as the
// current page, and renders one card per script character (with a skeleton
// state for faces that are not on disk yet).

import { execFile } from "node:child_process";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const WORKSPACE = resolve(HERE, "../../../..");
const VIDEO = join(WORKSPACE, "video/noah-ark");
const BASE = "/data/make-video/workspace/video/noah-ark";
const FACES_DIR = join(VIDEO, "build/characters/faces");
const NAV_HTML = join(VIDEO, "build/nav-menu/nav-menu.html");

const { CHARACTERS, GROUPS, STYLE } = await import(join(HERE, "faces-data.mjs"));

const esc = (s) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

async function imageInfo(slug) {
  const path = join(FACES_DIR, `${slug}.png`);
  try {
    const s = await stat(path);
    if (!s.size) return null;
    let w = 0;
    let h = 0;
    try {
      const { stdout } = await execFileAsync("sips", ["-g", "pixelWidth", "-g", "pixelHeight", path]);
      w = Number((stdout.match(/pixelWidth:\s*(\d+)/) || [])[1]) || 0;
      h = Number((stdout.match(/pixelHeight:\s*(\d+)/) || [])[1]) || 0;
    } catch {
      /* keep 0/0 */
    }
    return { bytes: s.size, width: w, height: h, mtime: s.mtime.toISOString() };
  } catch {
    return null;
  }
}

const humanBytes = (n) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);

const PAGE_CSS = `
:root {
  --faces-grid-gap: clamp(1rem, 0.6rem + 1.4vw, 1.75rem);
}
.page {
  width: min(100% - (var(--nav-gutter) * 2), var(--container-max));
  margin-inline: auto;
  padding-block: var(--space-lg) var(--space-2xl);
}
.page > section + section { margin-block-start: var(--space-xl); }
.back { margin-block-end: var(--space-sm); }
.back a { display: inline-flex; align-items: center; gap: var(--space-xs); min-height: 2.75rem; font-weight: 650; }

.hero {
  padding: clamp(1.25rem, 0.9rem + 2vw, 2.5rem);
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-md);
}
.hero__eyebrow {
  margin-block-end: var(--space-2xs);
  font-family: var(--nav-mono);
  font-size: var(--text-xs);
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--color-accent);
}
.hero h1 { margin-block-end: var(--space-sm); font-size: var(--text-fluid-display); }
.hero__lede { max-width: 64ch; color: var(--color-text-muted); font-size: var(--text-lg); }
.hero__meta {
  display: grid;
  gap: var(--space-sm) var(--space-lg);
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr));
  margin-block-start: var(--space-lg);
  padding-block-start: var(--space-md);
  border-block-start: 1px solid var(--color-border);
  font-size: var(--text-sm);
}
.hero__meta dt {
  font-size: var(--text-xs);
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--color-text-muted);
}
.hero__meta dd { margin-block-start: var(--space-2xs); font-weight: 650; font-variant-numeric: tabular-nums; }

.panel {
  padding: clamp(1rem, 0.8rem + 1vw, 1.75rem);
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
}
.panel h2 { margin-block-end: var(--space-sm); font-size: var(--text-xl); }
.panel p { max-width: 72ch; color: var(--color-text-muted); }
.panel p + p { margin-block-start: var(--space-sm); }
.panel ul { margin-block-start: var(--space-sm); padding-inline-start: 1.15rem; color: var(--color-text-muted); max-width: 72ch; }
.panel li + li { margin-block-start: var(--space-xs); }

.group { margin-block-start: var(--space-xl); }
.group__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-xs) var(--space-md);
  padding-block-end: var(--space-xs);
  margin-block-end: var(--space-md);
  border-block-end: 2px solid var(--color-border-strong);
}
.group__head h2 { font-size: var(--text-2xl); }
.group__count {
  font-family: var(--nav-mono);
  font-size: var(--text-xs);
  letter-spacing: 0.06em;
  color: var(--color-text-muted);
  font-variant-numeric: tabular-nums;
}

.faces {
  display: grid;
  gap: var(--faces-grid-gap);
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 17rem), 1fr));
  list-style: none;
  padding: 0;
}
.face {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-sm);
  transition: transform var(--duration-base) var(--ease-out), box-shadow var(--duration-base) var(--ease-out);
}
.face:hover, .face:focus-within { transform: translateY(-2px); box-shadow: var(--shadow-md); }
.face__frame {
  position: relative;
  aspect-ratio: 1 / 1;
  background-color: var(--color-surface-2);
  border-block-end: 1px solid var(--color-border);
}
.face__frame img { width: 100%; height: 100%; object-fit: cover; }
.face__skeleton {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  gap: var(--space-2xs);
  text-align: center;
  color: var(--color-text-muted);
  font-family: var(--nav-mono);
  font-size: var(--text-xs);
  background: repeating-linear-gradient(135deg, var(--color-surface-2) 0 12px, var(--color-surface-3) 12px 24px);
}
.face__badge {
  position: absolute;
  inset-block-start: var(--space-xs);
  inset-inline-start: var(--space-xs);
  padding: 0.15rem 0.5rem;
  border-radius: var(--radius-pill);
  background-color: color-mix(in srgb, var(--color-surface) 88%, transparent);
  border: 1px solid var(--color-border);
  font-family: var(--nav-mono);
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  color: var(--color-text);
}
.face__body { display: flex; flex-direction: column; gap: var(--space-2xs); padding: var(--space-md); }
.face__name { font-family: var(--nav-display); font-size: var(--text-xl); line-height: 1.2; }
.face__role { font-size: var(--text-sm); font-weight: 650; color: var(--color-primary); }
.face__script { font-size: var(--text-sm); color: var(--color-text-muted); }
.face__traits { display: flex; flex-wrap: wrap; gap: var(--space-2xs); list-style: none; padding: 0; margin-block-start: var(--space-2xs); }
.face__traits li {
  padding: 0.1rem 0.45rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-pill);
  background-color: var(--color-surface-2);
  font-size: 0.75rem;
  color: var(--color-text-muted);
}
.face__meta {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 0.15rem var(--space-sm);
  margin-block-start: var(--space-xs);
  padding-block-start: var(--space-xs);
  border-block-start: 1px dashed var(--color-border);
  font-family: var(--nav-mono);
  font-size: 0.75rem;
  color: var(--color-text-muted);
  font-variant-numeric: tabular-nums;
}
.face__meta dt { font-weight: 700; }
.face__meta dd { margin: 0; overflow-wrap: anywhere; }
.face__prompt { margin-block-start: var(--space-xs); }
.face__prompt summary {
  min-height: 2.25rem;
  display: flex;
  align-items: center;
  cursor: pointer;
  font-size: var(--text-sm);
  font-weight: 650;
  color: var(--color-link);
}
.face__prompt p { font-size: var(--text-sm); color: var(--color-text-muted); }

.style-block {
  margin-block-start: var(--space-md);
  padding: var(--space-md);
  background-color: var(--color-surface-2);
  border: 1px solid var(--color-border);
  border-left: 3px solid var(--color-accent-bright);
  border-radius: var(--radius-sm);
  font-size: var(--text-sm);
  color: var(--color-text-muted);
}
code { font-family: var(--nav-mono); font-size: 0.9em; padding: 0.1rem 0.3rem; background-color: var(--color-surface-2); border-radius: var(--radius-sm); }
@media (prefers-reduced-motion: reduce) {
  .face { transition: none; }
  .face:hover, .face:focus-within { transform: none; }
}
`;

function faceCard(character, index, info, totalFaces) {
  const eager = index < 3;
  const imgAttrs = [
    `src="${esc(`${character.slug}.png`)}"`,
    `alt="Character face portrait of ${esc(character.name)} — ${esc(character.role)}"`,
    `width="${info?.width || 512}"`,
    `height="${info?.height || 512}"`,
    `decoding="async"`,
    eager ? `fetchpriority="high"` : `loading="lazy"`,
  ].join(" ");

  const frame = info
    ? `<div class="face__frame">
            <img ${imgAttrs} />
            <span class="face__badge">${info.width}×${info.height}</span>
          </div>`
    : `<div class="face__frame">
            <span class="face__skeleton">
              <span>rendering face…</span>
              <span>512 × 512 · 16 steps</span>
            </span>
          </div>`;

  return `        <li class="face" id="face-${esc(character.slug)}">
          ${frame}
          <div class="face__body">
            <h3 class="face__name">${esc(character.name)}</h3>
            <p class="face__role">${esc(character.role)}</p>
            <p class="face__script">${esc(character.script)}</p>
            <ul class="face__traits">
${character.traits.map((t) => `              <li>${esc(t)}</li>`).join("\n")}
            </ul>
            <dl class="face__meta">
              <dt>Slug</dt><dd>${esc(character.slug)}</dd>
              <dt>Age</dt><dd>${esc(character.age)}</dd>
              <dt>File</dt><dd>${esc(character.slug)}.png</dd>
              <dt>Seed</dt><dd>${character.seed}</dd>
              <dt>Status</dt><dd>${info ? `done · ${humanBytes(info.bytes)}` : "pending"}</dd>
            </dl>
            <details class="face__prompt">
              <summary>Generation prompt</summary>
              <p>${esc(character.prompt)}</p>
            </details>
          </div>
        </li>`;
}

async function main() {
  await mkdir(FACES_DIR, { recursive: true });
  const nav = await readFile(NAV_HTML, "utf8");

  // Mark the Characters entry as the current page inside the embedded component.
  const navMarked = nav
    .replace(/\s+aria-current="page"/g, "")
    .replace(
      /(data-slug="characters")/,
      '$1\n              aria-current="page"'
    );

  const infos = new Map();
  for (const c of CHARACTERS) infos.set(c.slug, await imageInfo(c.slug));
  const done = [...infos.values()].filter(Boolean).length;
  const total = CHARACTERS.length;
  const percent = Math.round((done / total) * 100);
  const latest = [...infos.values()].filter(Boolean).map((i) => i.mtime).sort().pop();

  const groupsHtml = GROUPS.map((group) => {
    const members = CHARACTERS.filter((c) => c.group === group.id);
    if (!members.length) return "";
    const cards = members
      .map((c) => faceCard(c, CHARACTERS.indexOf(c), infos.get(c.slug), total))
      .join("\n");
    const groupDone = members.filter((c) => infos.get(c.slug)).length;
    return `      <section class="group" aria-labelledby="group-${group.id}">
        <div class="group__head">
          <h2 id="group-${group.id}">${esc(group.label)}</h2>
          <p class="group__count">${groupDone} / ${members.length} faces</p>
        </div>
        <ul class="faces">
${cards}
        </ul>
      </section>`;
  })
    .filter(Boolean)
    .join("\n\n");

  const html = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Characters · The Covenant of the Rain</title>
    <meta
      name="description"
      content="Character face plates for The Covenant of the Rain — ${total} stylized 3D CG portraits rendered with FLUX.3-klein at 512 × 512, 16 steps."
    />
    <link rel="stylesheet" href="${BASE}/build/nav-menu/nav-menu.css" />
    <style>${PAGE_CSS}</style>
  </head>
  <body>
${navMarked}
    <main class="page" id="main">
      <p class="back">
        <a href="${BASE}/build/index.html"><span aria-hidden="true">←</span> Build overview</a>
      </p>

      <section class="hero" aria-labelledby="page-title">
        <p class="hero__eyebrow">Step 02 · character faces</p>
        <h1 id="page-title">Characters</h1>
        <p class="hero__lede">
          Face plates for the cast of <em>The Covenant of the Rain</em> — Noah and his household
          against the townsfolk of the valley. Each portrait is a single text-to-image render with
          no reference image, locked to one slug so every later segment can point at an exact face.
        </p>
        <dl class="hero__meta">
          <div><dt>Faces</dt><dd>${done} / ${total} rendered</dd></div>
          <div><dt>Resolution</dt><dd>512 × 512 px</dd></div>
          <div><dt>Steps</dt><dd>16 · guidance 1.0</dd></div>
          <div><dt>Model</dt><dd>FLUX.3-klein</dd></div>
          <div><dt>Server</dt><dd>lok-macbookpro-m4</dd></div>
          <div><dt>Updated</dt><dd>${latest ? esc(latest.slice(0, 19).replace("T", " ") + "Z") : "in progress"}</dd></div>
        </dl>
      </section>

      <section class="panel" aria-labelledby="contract-heading">
        <h2 id="contract-heading">How these faces were briefed</h2>
        <p>
          Every character is drawn from the <code>## Characters</code> block of
          <code>video/noah-ark/source/script.md</code> and kept faithful to its one-line
          description. The prompt for each face follows the
          <a href="${BASE}/../skills/prompt-guides/face/high-trust.md">high-trust portrait formula</a>:
          framing and shot type, subject and distinct features, expression and eye contact, pose and
          attire, environment, then lighting and optics. All ${total} prompts share one art-style
          contract so the cast reads as a single film.
        </p>
        <p class="style-block">
          <strong>Shared art style.</strong> ${esc(STYLE)}
        </p>
        <p>
          Renders run on the remote Unsloth Studio at <code>lok-macbookpro-m4.tail54627f.ts.net</code>
          (<code>REMOTE_UNSLOTH_API_KEY</code>), with <code>m1max64g-lok.tail54627f.ts.net</code> and
          <code>UNSLOTH_API_KEY</code> as the fallback host. Machine-readable list:
          <a href="${BASE}/build/characters/faces/faces.json">faces.json</a>.
        </p>
      </section>

${groupsHtml}

      <section class="panel" aria-labelledby="notes-heading">
        <h2 id="notes-heading">Reading the contact sheet</h2>
        <ul>
          <li>One file per character, named by slug: <code>noah.png</code>, <code>naamah.png</code>, … <code>eldad.png</code>.</li>
          <li>Every face is 512 × 512 at 16 steps with a fixed seed, so any single portrait can be reproduced exactly.</li>
          <li>Downstream stages reference these files directly when a segment needs the same person again.</li>
          <li>Faces are reused unchanged when the file on disk already passes visual review; only missing or bad renders are regenerated.</li>
        </ul>
      </section>
    </main>

    <footer class="site-footer">
      <div class="nav-shell site-footer__inner">
        <p>
          The Covenant of the Rain · stage <strong>characters_faces</strong> ·
          <a href="${BASE}/build/characters/faces/faces.json">faces.json</a> ·
          <a href="${BASE}/build/nav-menu/nav-menu.json">nav-menu.json</a> ·
          progress ${percent}%
        </p>
      </div>
    </footer>
  </body>
</html>
`;

  await writeFile(join(FACES_DIR, "index.html"), html);
  console.log(`index.html rebuilt — ${done}/${total} faces on disk`);
}

main().catch((error) => {
  console.error("page build failed:", error);
  process.exit(1);
});
