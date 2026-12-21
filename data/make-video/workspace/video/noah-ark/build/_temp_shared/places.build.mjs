/* places.build.mjs — publish build/places/index.html from places.json + the shared nav-menu component.
   Re-runnable: run it again after every generated image; it lists only the images that exist. */
import { readFileSync, writeFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const videoDir = resolve(here, "../..");
const BASE = "/data/make-video/workspace/video/noah-ark";
const manifest = JSON.parse(readFileSync(join(videoDir, "build/places/places.json"), "utf8"));
const navMenuRaw = readFileSync(join(videoDir, "build/nav-menu/nav-menu.html"), "utf8").trim();
const navMenu = markCurrent(navMenuRaw, "build/places/index.html");

/* The shared component ships with aria-current on the overview entry; re-mark the
   entry that owns this page so the server-rendered HTML is correct before JS runs. */
function markCurrent(markup, relPath) {
  let out = markup.replace(/\n\s+aria-current="page"/g, "");
  const safe = relPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(<a\\b[^>]*data-nav-path="${safe}"[^>]*?)(\\s*>)`);
  if (re.test(out)) out = out.replace(re, "$1\n              aria-current=\"page\"$2");
  return out;
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function imgOk(rel) {
  const file = join(videoDir, rel);
  if (!existsSync(file)) return false;
  try { return statSync(file).size > 20000; } catch { return false; }
}

const places = manifest.places.map((p) => ({ ...p, ready: imgOk(p.file) }));
const ready = places.filter((p) => p.ready);
const pending = places.filter((p) => !p.ready);
const pct = Math.round((ready.length / places.length) * 100);
const stamp = new Date().toISOString();

function altText(p) {
  return `${p.name} — empty unpopulated environment: ${p.summary}`;
}

function card(p, i) {
  const fig = p.ready
    ? `        <a class="shot__frame" href="${BASE}/${p.file}" aria-label="Open the full-size ${esc(p.name)} image">
          <img
            class="shot__img"
            src="${BASE}/${p.file}"
            width="512"
            height="512"
            loading="${i < 2 ? "eager" : "lazy"}"
            decoding="async"
            alt="${esc(altText(p))}"
          />
        </a>`
    : `        <div class="shot__frame shot__frame--pending" role="img" aria-label="${esc(p.name)} image not generated yet">
          <span class="shot__pending">Awaiting render</span>
        </div>`;
  return `      <li class="shot${p.ready ? "" : " shot--pending"}" data-slug="${esc(p.slug)}" data-state="${p.ready ? "ready" : "pending"}">
        <article class="shot__body" aria-labelledby="place-${esc(p.slug)}">
${fig}
          <div class="shot__meta">
            <p class="shot__order"><span aria-hidden="true">${String(p.order).padStart(2, "0")}</span> · ${esc(p.act)}</p>
            <h3 class="shot__name" id="place-${esc(p.slug)}">${esc(p.name)}</h3>
            <p class="shot__summary">${esc(p.summary)}</p>
            <p class="shot__slug"><code>${esc(p.slug)}</code> · <code>${esc(p.file.replace("build/places/", ""))}</code></p>
            <details class="shot__prompt">
              <summary>Image prompt</summary>
              <p>${esc(p.prompt)}</p>
              <p class="shot__ref">Script reference: ${esc(p.scriptRef)}</p>
            </details>
          </div>
        </article>
      </li>`;
}

const html = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Places · The Covenant of the Rain</title>
    <meta
      name="description"
      content="Location slate for The Covenant of the Rain: ${places.length} empty, unpopulated environment plates — the arid valley, the ark yard, the dry wells, the city, the ark interior, the deluge, Ararat and the rainbow covenant."
    />
    <link rel="stylesheet" href="${BASE}/build/nav-menu/nav-menu.css" />
    <style>
      /* ---------------------------------------------------------- page shell */
      .page {
        width: min(100% - (var(--nav-gutter) * 2), var(--container-max));
        margin-inline: auto;
        padding-block: var(--space-lg) var(--space-2xl);
      }
      .page > section + section { margin-block-start: var(--space-xl); }
      .back { margin-block-end: var(--space-sm); }
      .back a {
        display: inline-flex;
        align-items: center;
        gap: var(--space-xs);
        min-height: 2.75rem;
        font-weight: 650;
      }

      /* --------------------------------------------------------------- hero */
      .hero {
        position: relative;
        overflow: hidden;
        padding: clamp(1.25rem, 0.9rem + 2.4vw, 2.75rem);
        background-color: var(--color-surface);
        background-image:
          radial-gradient(120% 90% at 88% -10%, var(--color-accent-soft) 0%, transparent 58%),
          radial-gradient(90% 80% at -10% 120%, var(--color-primary-soft) 0%, transparent 60%);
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
      .hero h1 {
        margin-block-end: var(--space-sm);
        font-family: var(--nav-display);
        font-size: var(--text-fluid-display);
        letter-spacing: -0.02em;
        line-height: 1.1;
        color: var(--color-text);
      }
      .hero__lede {
        max-width: 68ch;
        color: var(--color-text-muted);
        font-size: var(--text-lg);
        line-height: 1.6;
      }
      .hero__rule {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-xs) var(--space-md);
        align-items: center;
        margin-block-start: var(--space-lg);
        padding-block-start: var(--space-md);
        border-block-start: 1px solid var(--color-border);
      }
      .hero__meta {
        display: grid;
        gap: var(--space-md) var(--space-lg);
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr));
        margin-block-start: var(--space-md);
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

      /* ---------------------------------------------------------------- bar */
      .meter { flex: 1 1 16rem; min-inline-size: min(100%, 14rem); }
      .meter__label {
        display: flex;
        justify-content: space-between;
        gap: var(--space-sm);
        margin-block-end: var(--space-2xs);
        font-size: var(--text-xs);
        font-weight: 700;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: var(--color-text-muted);
      }
      .meter__track {
        block-size: var(--bar-height);
        border-radius: var(--radius-pill);
        background-color: var(--color-surface-2);
        border: 1px solid var(--color-border);
        overflow: hidden;
      }
      .meter__fill {
        display: block;
        block-size: 100%;
        inline-size: ${pct}%;
        border-radius: var(--radius-pill);
        background-image: linear-gradient(90deg, var(--color-primary), var(--color-accent-bright));
      }

      /* ------------------------------------------------------------- panels */
      .panel {
        padding: clamp(1rem, 0.8rem + 1vw, 1.75rem);
        background-color: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-lg);
      }
      .section-head { margin-block-end: var(--space-md); }
      .section-head h2 {
        font-family: var(--nav-display);
        font-size: var(--text-2xl);
        letter-spacing: -0.01em;
      }
      .section-head p {
        max-width: 72ch;
        margin-block-start: var(--space-xs);
        color: var(--color-text-muted);
      }
      .panel p { max-width: 72ch; color: var(--color-text-muted); }
      .panel p + p { margin-block-start: var(--space-sm); }
      .panel ul, .panel ol {
        margin-block-start: var(--space-sm);
        padding-inline-start: 1.15rem;
        max-width: 72ch;
        color: var(--color-text-muted);
      }
      .panel li + li { margin-block-start: var(--space-xs); }

      /* --------------------------------------------------------------- grid */
      .slate {
        display: grid;
        gap: clamp(1rem, 0.6rem + 1.4vw, 1.75rem);
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 19rem), 1fr));
        list-style: none;
        margin: 0;
        padding: 0;
      }
      .shot {
        display: flex;
        background-color: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-lg);
        box-shadow: var(--shadow-sm);
        overflow: hidden;
        transition: transform var(--duration-base) var(--ease-out), box-shadow var(--duration-base) var(--ease-out);
      }
      .shot:hover { transform: translateY(-2px); box-shadow: var(--shadow-md); }
      .shot--pending { border-style: dashed; background-color: var(--color-surface-2); }
      .shot__body { display: flex; flex-direction: column; inline-size: 100%; }
      .shot__frame {
        position: relative;
        display: block;
        aspect-ratio: 1 / 1;
        background-color: var(--color-surface-2);
        border-block-end: 1px solid var(--color-border);
        overflow: hidden;
      }
      .shot__frame::after {
        content: "";
        position: absolute;
        inset: 0;
        pointer-events: none;
        box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.06), inset 0 -60px 70px -60px rgb(0 0 0 / 0.35);
      }
      .shot__img {
        display: block;
        inline-size: 100%;
        block-size: 100%;
        object-fit: cover;
        transition: transform var(--duration-base) var(--ease-out);
      }
      .shot__frame:hover .shot__img,
      .shot__frame:focus-visible .shot__img { transform: scale(1.03); }
      .shot__frame--pending {
        display: grid;
        place-items: center;
        background-image: repeating-linear-gradient(
          -45deg,
          var(--color-surface-2) 0 12px,
          var(--color-surface-3) 12px 24px
        );
      }
      .shot__pending {
        padding: 0.3rem 0.75rem;
        background-color: var(--color-surface);
        border: 1px solid var(--color-border-strong);
        border-radius: var(--radius-pill);
        font-size: var(--text-xs);
        font-weight: 700;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: var(--color-text-muted);
      }
      .shot__meta {
        display: flex;
        flex-direction: column;
        gap: var(--space-xs);
        padding: var(--space-md);
      }
      .shot__order {
        font-family: var(--nav-mono);
        font-size: var(--text-xs);
        font-weight: 700;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        color: var(--color-accent);
      }
      .shot__name {
        font-family: var(--nav-display);
        font-size: var(--text-xl);
        line-height: 1.2;
      }
      .shot__summary { font-size: var(--text-sm); line-height: 1.6; }
      .shot__slug {
        font-size: var(--text-xs);
        color: var(--color-text-muted);
      }
      .shot__slug code, .file-list code {
        padding: 0.1rem 0.35rem;
        background-color: var(--color-surface-2);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        overflow-wrap: anywhere;
      }
      .shot__prompt { margin-block-start: var(--space-2xs); }
      .shot__prompt summary {
        min-height: 2.5rem;
        display: flex;
        align-items: center;
        font-size: var(--text-sm);
        font-weight: 650;
        color: var(--color-link);
        cursor: pointer;
      }
      .shot__prompt summary:hover { color: var(--color-link-hover); }
      .shot__prompt p {
        margin-block-start: var(--space-xs);
        padding: var(--space-sm);
        background-color: var(--color-surface-2);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md);
        font-size: var(--text-xs);
        line-height: 1.65;
      }
      .shot__ref { color: var(--color-accent) !important; font-weight: 650; }

      /* --------------------------------------------------------- note blocks */
      .grid-2 {
        display: grid;
        gap: var(--space-md);
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr));
      }
      .note {
        padding: var(--space-md);
        background-color: var(--color-surface-2);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md);
      }
      .note h3 {
        font-family: var(--nav-display);
        font-size: var(--text-lg);
        margin-block-end: var(--space-xs);
      }
      .note p, .note li { font-size: var(--text-sm); }
      .file-list { list-style: none; padding: 0; margin: 0; }
      .file-list li + li { margin-block-start: var(--space-xs); }
      .file-list li { font-size: var(--text-sm); color: var(--color-text-muted); }
      .file-list a { font-weight: 650; }
      .chip-row { display: flex; flex-wrap: wrap; gap: var(--space-xs); margin-block-start: var(--space-sm); }
      .chip {
        display: inline-flex;
        align-items: center;
        gap: 0.3rem;
        padding: 0.15rem 0.6rem;
        border: 1px solid var(--color-border);
        border-radius: var(--radius-pill);
        background-color: var(--color-surface-2);
        color: var(--color-text-muted);
        font-size: var(--text-xs);
        font-weight: 650;
      }
      .chip--ready { border-color: var(--color-success); background-color: var(--color-success-soft); color: var(--color-success); }
      .chip--pending { border-color: var(--color-warning); background-color: var(--color-warning-soft); color: var(--color-warning); }

      @media (prefers-reduced-motion: reduce) {
        .shot, .shot__img { transition: none; }
        .shot:hover { transform: none; }
      }
      @media (min-width: 60rem) {
        .shot:first-child { grid-column: span 2; }
        .shot:first-child .shot__body { flex-direction: row; }
        .shot:first-child .shot__frame { inline-size: 52%; border-block-end: 0; border-inline-end: 1px solid var(--color-border); }
        .shot:first-child .shot__meta { inline-size: 48%; justify-content: center; }
      }
    </style>
  </head>
  <body>
${navMenu}

    <main class="page" id="main">
      <p class="back"><a href="${BASE}/build/index.html"><span aria-hidden="true">←</span> Build overview</a></p>

      <section class="hero" aria-labelledby="page-title">
        <p class="hero__eyebrow">Step 03 · Places</p>
        <h1 id="page-title">Places</h1>
        <p class="hero__lede">
          Every location of <em>The Covenant of the Rain</em> as an empty, unpopulated environment plate — the
          parched valley and the ark yard, the dry wells and the distant city, the timber hold, the drowned world,
          the ridge of Ararat and the altar beneath the rainbow.
        </p>

        <div class="hero__rule">
          <div class="meter">
            <p class="meter__label">
              <span>Places rendered</span>
              <span>${ready.length} / ${places.length} · ${pct}%</span>
            </p>
            <div
              class="meter__track"
              role="progressbar"
              aria-valuemin="0"
              aria-valuemax="100"
              aria-valuenow="${pct}"
              aria-valuetext="${ready.length} of ${places.length} place images rendered"
              aria-label="Place images rendered"
            >
              <span class="meter__fill"></span>
            </div>
          </div>
          <div class="chip-row">
            <span class="chip chip--ready">${ready.length} ready</span>
            <span class="chip${pending.length ? " chip--pending" : ""}">${pending.length} pending</span>
            <span class="chip">${esc(manifest.resolution)} · ${manifest.steps} steps</span>
          </div>
        </div>

        <dl class="hero__meta">
          <div><dt>Stage</dt><dd><code>places</code></dd></div>
          <div><dt>Images</dt><dd>${places.length} places</dd></div>
          <div><dt>Model</dt><dd>FLUX.3-klein · ${esc(manifest.resolution)}</dd></div>
          <div><dt>Renderer</dt><dd>${esc(manifest.server)}</dd></div>
          <div><dt>Guardrail</dt><dd>No people, characters or body parts in frame</dd></div>
        </dl>
      </section>

      <section class="panel" aria-labelledby="slate-heading">
        <div class="section-head">
          <h2 id="slate-heading">Location slate</h2>
          <p>
            One plate per location, keyed by slug and stored as <code>build/places/&lt;slug&gt;.png</code>.
            Each prompt describes landscape, architecture, set dressing, props, weather and atmosphere only —
            every plate is a completely empty environment, with no people, characters, faces, silhouettes or
            crowds anywhere in frame.
          </p>
        </div>

        <ol class="slate">
${places.map(card).join("\n")}
        </ol>
      </section>

      <section class="panel" aria-labelledby="style-heading">
        <div class="section-head">
          <h2 id="style-heading">Art direction</h2>
          <p>Applied verbatim to all ${places.length} plates so the locations cut together as one film.</p>
        </div>
        <div class="grid-2">
          <div class="note">
            <h3>Shared style block</h3>
            <p>${esc(manifest.artStyle)}</p>
          </div>
          <div class="note">
            <h3>Guardrails</h3>
            <p>${esc(manifest.guardrails)}</p>
            <ul>
              <li>Environments only — landscape, architecture, interiors, set dressing, props, weather, atmosphere.</li>
              <li>No character references are attached to any place image.</li>
              <li>Props carry the story: pitch cauldrons, coiled rope, empty stalls, well rings, rain pools.</li>
            </ul>
          </div>
        </div>
      </section>

      <section class="panel" aria-labelledby="files-heading">
        <div class="section-head">
          <h2 id="files-heading">Stage files</h2>
          <p>Everything this stage publishes, all inside <code>build/places/</code>.</p>
        </div>
        <ul class="file-list">
          <li><a href="${BASE}/build/places/index.html">build/places/index.html</a> — this page.</li>
          <li><a href="${BASE}/build/places/places.json">build/places/places.json</a> — place registry: slug, name, act, script reference, prompt, file path.</li>
${places.map((p) => `          <li><a href="${BASE}/${p.file}">${esc(p.file)}</a> — ${esc(p.name)}${p.ready ? "" : " <em>(pending)</em>"}</li>`).join("\n")}
        </ul>
        <div class="chip-row">
          <span class="chip">Page built ${esc(stamp)}</span>
          <span class="chip">Slugs: ${places.map((p) => p.slug).join(", ")}</span>
        </div>
      </section>
    </main>

    <footer class="site-footer">
      <div class="nav-shell site-footer__inner">
        <p>
          The Covenant of the Rain · places stage · ${ready.length} / ${places.length} environment plates ·
          <a href="${BASE}/build/nav-menu/nav-menu.json">nav-menu.json</a> ·
          <a href="${BASE}/build/nav-menu/nav-menu-progress.json">nav-menu-progress.json</a>
        </p>
      </div>
    </footer>
  </body>
</html>
`;

writeFileSync(join(videoDir, "build/places/index.html"), html);
console.log(`places page -> build/places/index.html (${ready.length}/${places.length} images ready, ${pending.length} pending)`);
