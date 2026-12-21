/* ============================================================================
   nav-menu.build.mjs — shared generator for the nav-menu stage.
   Run once:  node video/noah-ark/build/_temp_shared/nav-menu.build.mjs

   Emits static files only (no framework, no server, no runtime build step):
     build/nav-menu/nav-menu.json            link manifest
     build/nav-menu/nav-menu-progress.json   progress manifest (7 stages, seeded)
     build/nav-menu/index.html               nav-menu overview page
     build/index.html                        build overview page (menu target)
     build/<section>/index.html              one reachable stub per declared page
     build/_temp/nav-menu.pages.json         written-page + link-check report
   ========================================================================== */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const videoDir = resolve(here, "../..");
const workspace = resolve(videoDir, "../..");
const navDir = join(videoDir, "build", "nav-menu");
const tempDir = join(videoDir, "build", "_temp");

const BASE = "/data/make-video/workspace/video/noah-ark";
const URL_PREFIX = "/data/make-video/workspace/";
const ASSET_SLUG = "noah-ark-nav-menu-v2";
const VERSION = "2.0.0";
const PROJECT_TITLE = "The Covenant of the Rain";
const POLL_MS = 5000;
const STAMP = new Date().toISOString();

/* ------------------------------------------------------- section registry */
const SECTIONS = [
  {
    order: 1,
    slug: "overview",
    label: "Overview",
    path: "build/index.html",
    stageId: "nav-menu",
    stageLabel: "Navigation Menu Overview",
    title: "Build Overview",
    lede: "The map of the whole build: every stage of the Noah short, the page that reports it, and the artifact it produces.",
  },
  {
    order: 2,
    slug: "characters",
    label: "Characters",
    path: "build/characters/faces/index.html",
    stageId: "characters",
    stageLabel: "Characters",
    title: "Characters",
    lede: "Face plates for Noah, Naamah, Shem, Ham, Japheth and the townsfolk — the cast the flood story turns on.",
  },
  {
    order: 3,
    slug: "places",
    label: "Places",
    path: "build/places/index.html",
    stageId: "places",
    stageLabel: "Places",
    title: "Places",
    lede: "Locations for the parched valley, the ark yard under scaffolding, the drowned world and the ridge of Ararat.",
  },
  {
    order: 4,
    slug: "segment-plan",
    label: "Segment Plan",
    path: "build/segment-plan/index.html",
    stageId: "segment-plan",
    stageLabel: "Segment Plan",
    title: "Segment Plan",
    lede: "The shot list: 1.5-second generation beats, trimmed to 1.25 seconds before stitching, sequenced to the covenant arc.",
  },
  {
    order: 5,
    slug: "segment-image",
    label: "Segment Images",
    path: "build/segment-image/index.html",
    stageId: "segment-images",
    stageLabel: "Segment Images",
    title: "Segment Images",
    lede: "One keyframe per segment (512 × 512, 16 steps) that locks composition, light and colour before motion.",
  },
  {
    order: 6,
    slug: "segment-video",
    label: "Segment Videos",
    path: "build/segment-video/index.html",
    stageId: "segment-videos",
    stageLabel: "Segment Videos",
    title: "Segment Videos",
    lede: "LTX-2.5 clips (576 × 1024, 10 steps) animating each keyframe, generated 1.5 seconds at a time.",
  },
  {
    order: 7,
    slug: "final-output",
    label: "Final Output",
    path: "final-output/index.html",
    stageId: "final-output",
    stageLabel: "Final Output",
    title: "Final Output",
    lede: "The stitched master — every trimmed segment, the score, and the title and verse overlays in one file.",
  },
];

const HREF = (section) => `${BASE}/${section.path}`;

/* ------------------------------------------------------------ link manifest */
const manifest = {
  asset: "nav-menu",
  slug: ASSET_SLUG,
  version: VERSION,
  stage: "nav-menu",
  generatedAt: STAMP,
  project: { title: PROJECT_TITLE, videoSlug: "noah-ark", source: "video/noah-ark/source/idea.md" },
  base: BASE,
  buildRoot: `${BASE}/build`,
  nav: { ariaLabel: "Build sections", currentDefault: "overview", total: SECTIONS.length },
  files: {
    component: `${BASE}/build/nav-menu/nav-menu.html`,
    stylesheet: `${BASE}/build/nav-menu/nav-menu.css`,
    manifest: `${BASE}/build/nav-menu/nav-menu.json`,
    progress: `${BASE}/build/nav-menu/nav-menu-progress.json`,
    overviewPage: `${BASE}/build/index.html`,
    indexPage: `${BASE}/build/nav-menu/index.html`,
    embedSnippet: `<link rel="stylesheet" href="${BASE}/build/nav-menu/nav-menu.css">`,
  },
  progress: {
    source: `${BASE}/build/nav-menu/nav-menu-progress.json`,
    fetch: "GET",
    cache: "no-store",
    cacheBust: "?_=<Date.now()>",
    pollIntervalMs: POLL_MS,
  },
  sections: SECTIONS.map((section) => ({
    order: section.order,
    slug: section.slug,
    label: section.label,
    stageId: section.stageId,
    path: section.path,
    href: HREF(section),
    title: section.title,
  })),
};

/* -------------------------------------------------------- progress manifest */
const progressManifest = {
  asset: "nav-menu-progress",
  slug: `${ASSET_SLUG}-progress`,
  version: VERSION,
  stage: "nav-menu",
  generatedAt: STAMP,
  project: { title: PROJECT_TITLE, videoSlug: "noah-ark" },
  base: BASE,
  pollIntervalMs: POLL_MS,
  source: "static JSON read with a plain HTTP GET — no API, no server endpoint, no build step",
  total: {
    label: "Total progress",
    stages: SECTIONS.length,
    done: 0,
    percent: 0,
    status: "pending",
  },
  active: 0,
  nodes: SECTIONS.map((section) => ({
    id: section.stageId,
    label: section.stageLabel,
    stage: section.order,
    slug: section.slug,
    status: "pending",
    done: 0,
    total: 0,
    percent: 0,
    page: section.path,
    href: HREF(section),
    message: "Not started",
  })),
};

/* ------------------------------------------------------------------ helpers */
function absolutePath(href) {
  return href.startsWith(URL_PREFIX) ? href.slice(URL_PREFIX.length) : href.replace(/^\/+/, "");
}

function resolveFile(href) {
  return join(workspace, absolutePath(href));
}

function escapeHtml(value) {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function write(relPath, contents) {
  const target = join(videoDir, relPath);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, contents, "utf8");
  return target;
}

const fragment = readFileSync(join(navDir, "nav-menu.html"), "utf8");

function fragmentFor(sectionSlug) {
  let out = fragment.replace(/(\r?\n[ \t]*)aria-current="page"/, "");
  out = out.replace(`data-nav-section="${sectionSlug}"`, `data-nav-section="${sectionSlug}"\n              aria-current="page"`);
  return out;
}

function page({ sectionSlug, title, description, eyebrow, h1, lede, meta = [], body = "", extraCss = "" }) {
  const section = SECTIONS.find((item) => item.slug === sectionSlug);
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)} · ${PROJECT_TITLE}</title>
    <meta name="description" content="${escapeHtml(description)}" />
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
      .hero h1 {
        margin-block-end: var(--space-sm);
        font-size: var(--text-fluid-display);
        color: var(--color-text);
      }
      .hero__lede {
        max-width: 64ch;
        color: var(--color-text-muted);
        font-size: var(--text-lg);
      }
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
      .hero__meta dd { margin-block-start: var(--space-2xs); font-weight: 600; }
      .panel {
        padding: clamp(1rem, 0.8rem + 1vw, 1.75rem);
        background-color: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-lg);
      }
      .panel h2 {
        margin-block-end: var(--space-sm);
        font-size: var(--text-xl);
      }
      .panel p { max-width: 70ch; color: var(--color-text-muted); }
      .panel p + p { margin-block-start: var(--space-sm); }
      .panel ul, .panel ol {
        margin-block-start: var(--space-sm);
        padding-inline-start: 1.15rem;
        color: var(--color-text-muted);
        max-width: 70ch;
      }
      .panel li + li { margin-block-start: var(--space-xs); }
      .cards {
        display: grid;
        gap: var(--space-md);
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr));
        list-style: none;
        padding: 0;
      }
      .card {
        display: flex;
        flex-direction: column;
        gap: var(--space-xs);
        padding: var(--space-md);
        background-color: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md);
        box-shadow: var(--shadow-sm);
      }
      .card[data-current="true"] {
        border-color: var(--color-primary);
        box-shadow: inset 0 0 0 1px var(--color-primary);
      }
      .card__step {
        font-family: var(--nav-mono);
        font-size: var(--text-xs);
        font-weight: 700;
        color: var(--color-accent);
      }
      .card__title { font-size: var(--text-lg); }
      .card__desc { color: var(--color-text-muted); font-size: var(--text-sm); }
      .card__path { color: var(--color-text-muted); font-size: var(--text-xs); }
      .card__path code {
        padding: 0.1rem 0.3rem;
        background-color: var(--color-surface-2);
        border-radius: var(--radius-sm);
      }
      .card__foot {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-xs);
        margin-block-start: auto;
        padding-block-start: var(--space-xs);
      }
      .card__link {
        display: inline-flex;
        align-items: center;
        gap: 0.35rem;
        min-height: 2.75rem;
        padding: 0.4rem 0.9rem;
        background-color: var(--color-primary);
        color: var(--color-on-primary);
        border-radius: var(--radius-pill);
        font-size: var(--text-sm);
        font-weight: 650;
        text-decoration: none;
      }
      .card__link:hover { background-color: var(--color-primary-hover); color: var(--color-on-primary); }
      .chip {
        display: inline-flex;
        align-items: center;
        gap: 0.3rem;
        padding: 0.15rem 0.55rem;
        border: 1px solid var(--color-border);
        border-radius: var(--radius-pill);
        background-color: var(--color-surface-2);
        color: var(--color-text-muted);
        font-size: var(--text-xs);
        font-weight: 650;
      }
      .chip--current { border-color: var(--color-primary); background-color: var(--color-primary-soft); color: var(--color-primary); }
      .chip--pending { border-color: var(--color-border-strong); }
      .stage-table {
        width: 100%;
        border-collapse: collapse;
        font-size: var(--text-sm);
        overflow-wrap: anywhere;
      }
      .stage-table caption { text-align: start; color: var(--color-text-muted); font-size: var(--text-xs); padding-block-end: var(--space-xs); }
      .stage-table th, .stage-table td {
        text-align: start;
        padding: var(--space-xs) var(--space-sm);
        border-block-end: 1px solid var(--color-border);
        vertical-align: top;
      }
      .stage-table thead th {
        font-size: var(--text-xs);
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: var(--color-text-muted);
      }
      .stage-table tbody tr:last-child th, .stage-table tbody tr:last-child td { border-block-end: 0; }
      .stage-table__num { font-family: var(--nav-mono); font-variant-numeric: tabular-nums; color: var(--color-text-muted); }
      .code-block {
        margin-block-start: var(--space-sm);
        padding: var(--space-sm);
        background-color: var(--color-surface-2);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md);
        overflow-x: auto;
        font-size: var(--text-xs);
        line-height: 1.55;
      }
      .code-block code { white-space: pre; }
      ${extraCss}
    </style>
  </head>
  <body>
${fragmentFor(sectionSlug)}

    <main class="page" id="main">
      <p class="back"><a href="${BASE}/build/index.html"><span aria-hidden="true">←</span> Build overview</a></p>
      <section class="hero" aria-labelledby="page-title">
        <p class="hero__eyebrow">${escapeHtml(eyebrow)}</p>
        <h1 id="page-title">${escapeHtml(h1)}</h1>
        <p class="hero__lede">${escapeHtml(lede)}</p>
        <dl class="hero__meta">
${meta
  .map(([term, value]) => `          <div><dt>${escapeHtml(term)}</dt><dd>${value}</dd></div>`)
  .join("\n")}
        </dl>
      </section>
${body}
    </main>

    <footer class="site-footer">
      <div class="nav-shell site-footer__inner">
        <p>${PROJECT_TITLE} · shared navigation asset <strong>${ASSET_SLUG}</strong> · <a href="${BASE}/build/nav-menu/nav-menu.json">nav-menu.json</a></p>
      </div>
    </footer>
  </body>
</html>
`;
}

/* ------------------------------------------------------------ overview page */
function sectionCards(currentSlug) {
  return SECTIONS.map((section) => {
    const current = section.slug === currentSlug;
    return `        <li class="card"${current ? ' data-current="true"' : ""}>
          <p class="card__step">Step ${String(section.order).padStart(2, "0")}</p>
          <h3 class="card__title">${escapeHtml(section.label)}</h3>
          <p class="card__desc">${escapeHtml(section.lede)}</p>
          <p class="card__path"><code>${escapeHtml(section.path)}</code></p>
          <div class="card__foot">
            ${current ? '<span class="chip chip--current">You are here</span>' : '<span class="chip chip--pending">Stage pending</span>'}
            <a class="card__link" href="${HREF(section)}">Open${current ? " (this page)" : ` ${escapeHtml(section.label)}`} <span aria-hidden="true">→</span></a>
          </div>
        </li>`;
  }).join("\n");
}

function stageTable() {
  const rows = progressManifest.nodes
    .map(
      (node) => `            <tr>
              <td class="stage-table__num">${String(node.stage).padStart(2, "0")}</td>
              <th scope="row">${escapeHtml(node.label)}</th>
              <td><code>${escapeHtml(node.page)}</code></td>
              <td><span class="chip chip--pending" data-stage-status="${node.id}">${escapeHtml(node.status)}</span></td>
            </tr>`,
    )
    .join("\n");
  return `        <table class="stage-table">
          <caption>Server-rendered seed from nav-menu-progress.json — the summary bar above updates live via plain GET polling.</caption>
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">Stage</th>
              <th scope="col">Page</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
${rows}
          </tbody>
        </table>`;
}

function overviewPage(currentSlug) {
  const section = SECTIONS.find((item) => item.slug === currentSlug);
  const body = `
      <section aria-labelledby="sections-heading">
        <h2 id="sections-heading" class="nav-visually-hidden">Pipeline sections</h2>
        <ul class="cards">
${sectionCards(currentSlug)}
        </ul>
      </section>

      <section class="panel" aria-labelledby="progress-heading">
        <h2 id="progress-heading">Progress source</h2>
        <p>The panel in the header band reads <code>build/nav-menu/nav-menu-progress.json</code> with a plain HTTP <code>GET</code>
        (<code>cache: "no-store"</code> plus a cache-busting query parameter) and re-requests it every ${POLL_MS / 1000} seconds.
        Every stage below is seeded as <em>pending</em> with 0 of 0, and each node that reports <code>running</code> gets its own live row.</p>
${stageTable()}
      </section>

      <section class="panel" aria-labelledby="embed-heading">
        <h2 id="embed-heading">Embedding the shared navigation</h2>
        <p>Every page in this pipeline drops in the same component and stylesheet. All references are absolute against
        <code>${BASE}</code>, so no page needs relative paths.</p>
        <div class="code-block"><code>&lt;link rel="stylesheet" href="${BASE}/build/nav-menu/nav-menu.css"&gt;
&lt;!-- paste build/nav-menu/nav-menu.html, then declare your own &lt;main id="main"&gt; --&gt;</code></div>
        <ul>
          <li>Component: <a href="${BASE}/build/nav-menu/nav-menu.html">build/nav-menu/nav-menu.html</a> (asset slug <code>${ASSET_SLUG}</code>)</li>
          <li>Stylesheet: <a href="${BASE}/build/nav-menu/nav-menu.css">build/nav-menu/nav-menu.css</a></li>
          <li>Link manifest: <a href="${BASE}/build/nav-menu/nav-menu.json">build/nav-menu/nav-menu.json</a></li>
          <li>Progress manifest: <a href="${BASE}/build/nav-menu/nav-menu-progress.json">build/nav-menu/nav-menu-progress.json</a></li>
        </ul>
      </section>
`;
  return page({
    sectionSlug: currentSlug,
    title: "Build Overview",
    description: "Every stage of the Noah build — pages, artifacts and live progress.",
    eyebrow: "Nav menu · step 01",
    h1: "Build Overview",
    lede: section.lede,
    meta: [
      ["Pipeline stages", String(SECTIONS.length)],
      ["Video slug", "<code>noah-ark</code>"],
      ["Base URL", `<code>${BASE}</code>`],
      ["Asset", `<code>${ASSET_SLUG}</code>`],
    ],
    body,
  });
}

/* ------------------------------------------------------------------- stubs */
function stubPage(section) {
  const body = `
      <section class="panel" aria-labelledby="what-heading">
        <h2 id="what-heading">What happens on this page</h2>
        <p>${escapeHtml(section.lede)}</p>
        <p>This is the navigation stub published by the <code>nav-menu</code> stage so that every menu entry resolves.
        The node that owns this stage replaces the page content and keeps the shared navigation and progress panel.</p>
      </section>

      <section class="panel" aria-labelledby="checklist-heading">
        <h2 id="checklist-heading">Stage checklist</h2>
        <ul>
          <li>Owned by the <code>${section.stageId}</code> node.</li>
          <li>Reads the shared navigation from <a href="${BASE}/build/nav-menu/nav-menu.html">nav-menu.html</a>.</li>
          <li>Reports progress by writing <code>${section.stageId}</code> into <a href="${BASE}/build/nav-menu/nav-menu-progress.json">nav-menu-progress.json</a>.</li>
          <li>Returns to the <a href="${BASE}/build/index.html">build overview</a> for the pipeline map.</li>
        </ul>
      </section>
`;
  return page({
    sectionSlug: section.slug,
    title: section.title,
    description: `${section.title} — stage ${section.order} of the Noah build pipeline.`,
    eyebrow: `Step ${String(section.order).padStart(2, "0")} · awaiting this stage's node`,
    h1: section.title,
    lede: section.lede,
    meta: [
      ["Page", `<code>${section.path}</code>`],
      ["Stage id", `<code>${section.stageId}</code>`],
      ["Status", "Seeded as pending"],
    ],
    body,
  });
}

/* ------------------------------------------------------------------- write */
const written = [];

written.push(write("build/nav-menu/nav-menu.json", JSON.stringify(manifest, null, 2) + "\n"));
written.push(write("build/nav-menu/nav-menu-progress.json", JSON.stringify(progressManifest, null, 2) + "\n"));
written.push(write("build/nav-menu/index.html", overviewPage("overview")));
written.push(write("build/index.html", overviewPage("overview")));

for (const section of SECTIONS) {
  if (section.slug === "overview") continue;
  written.push(write(section.path, stubPage(section)));
}

/* --------------------------------------------------------- link reachability */
const checked = manifest.sections.map((section) => {
  const file = resolveFile(section.href);
  return { slug: section.slug, href: section.href, file, exists: existsSync(file) };
});
const missing = checked.filter((item) => !item.exists);

mkdirSync(tempDir, { recursive: true });
writeFileSync(
  join(tempDir, "nav-menu.pages.json"),
  JSON.stringify(
    {
      asset: ASSET_SLUG,
      generatedAt: STAMP,
      base: BASE,
      writtenFiles: written.map((file) => file.replace(workspace + "/", "")),
      linkCheck: { total: checked.length, reachable: checked.length - missing.length, missing: missing.map((item) => item.href) },
      checked,
    },
    null,
    2,
  ) + "\n",
  "utf8",
);

console.log(`nav-menu: wrote ${written.length} files`);
console.log(`link check: ${checked.length - missing.length}/${checked.length} targets reachable`);
for (const item of missing) console.log(`MISSING ${item.href}`);
if (missing.length) process.exitCode = 1;
