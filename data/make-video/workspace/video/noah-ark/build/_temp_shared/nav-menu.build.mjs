/* ============================================================================
   nav-menu.build.mjs — shared generator for the nav-menu stage (no build step
   in the pipeline itself; run once by the nav-menu node to emit static files).
   Writes: build/nav-menu/nav-menu.json, build/nav-menu/nav-menu-progress.json,
           build/nav-menu/index.html, build/index.html and one index.html stub for
           every other declared pipeline page.
   Usage: node build/_temp_shared/nav-menu.build.mjs
   ========================================================================== */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../.."); // workspace root (…/make-video/workspace)
const videoDir = join(root, "video", "noah-ark");
const navDir = join(videoDir, "build", "nav-menu");

const BASE = "/data/make-video/workspace/video/noah-ark";
const SLUG = "noah-ark-nav-menu-v2";
const VERSION = "2.0.0";
const TITLE = "The Covenant of the Rain";
const URL_PREFIX = "/data/make-video/workspace/";

/* -------------------------------------------------------- section registry */
const SECTIONS = [
  {
    order: 1,
    slug: "overview",
    label: "Overview",
    path: "build/index.html",
    stageId: "nav-menu",
    stageLabel: "Navigation Menu Overview",
    lede: "Build map: every stage of the Noah short, its page and its output.",
 obtient: null,
 副本 },
];
