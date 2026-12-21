#!/usr/bin/env node
// Generate one segment start-frame image with the FLUX.3 skill CLI.
// usage: node segment-images.generate.mjs <segment-slug> [--force] [--seed N]
// Reads the segment plan, uses the segment's startFramePrompt and its rescaled
// 256x256 references from build/_temp/<slug>/refs/, writes
// build/segment-image/<slug>.png at 512x512 with 16 steps.

import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";

const WS = "/Volumes/lok-data/clients/loklok/reactflow-socket-graph/data/make-video/workspace";
const BUILD = path.join(WS, "video/noah-ark/build");
const PLAN = path.join(BUILD, "segment-plan/segment-plan.json");
const SKILL_DIR = path.join(WS, "skills/image-flux-ai");
const OUT_DIR = path.join(BUILD, "segment-image");

const slug = process.argv[2];
const force = process.argv.includes("--force");
const seedIdx = process.argv.indexOf("--seed");
const seed = seedIdx > -1 ? process.argv[seedIdx + 1] : null;

if (!slug) {
  console.error("usage: segment-images.generate.mjs <segment-slug> [--force] [--seed N]");
  process.exit(2);
}

const plan = JSON.parse(readFileSync(PLAN, "utf8"));
const seg = plan.segments.find((s) => s.slug === slug);
if (!seg) {
  console.error(`unknown segment slug: ${slug}`);
  process.exit(2);
}

const out = path.join(OUT_DIR, `${slug}.png`);
if (existsSync(out) && !force) {
  console.log(JSON.stringify({ slug, status: "exists", output: out }));
  process.exit(0);
}

const refDir = path.join(BUILD, "_temp", slug, "refs");
const refs = seg.references
  .slice()
  .sort((a, b) => a.order - b.order)
  .map((r) => path.join(refDir, `${r.slug}.png`));
for (const r of refs) {
  if (!existsSync(r)) {
    console.error(`missing rescaled reference: ${r}`);
    process.exit(3);
  }
}

mkdirSync(OUT_DIR, { recursive: true });

const prompt = seg.startFramePrompt;
const args = [
  path.join(SKILL_DIR, "execution-code.ts"),
  "--init", refs[0],
  ...refs.slice(1).flatMap((r) => ["--ref", r]),
  "--prompt", prompt,
  "--width", "512",
  "--height", "512",
  "--steps", "16",
  "--output", out,
];
if (seed) args.push("--seed", String(seed));

const t0 = Date.now();
const res = spawnSync("node", args, {
  cwd: SKILL_DIR,
  encoding: "utf8",
  env: process.env,
  maxBuffer: 64 * 1024 * 1024,
  timeout: 30 * 60 * 1000,
});
const secs = ((Date.now() - t0) / 1000).toFixed(1);
console.log(res.stdout || "");
if (res.stderr) console.error(res.stderr);
console.log(JSON.stringify({
  slug,
  status: res.status === 0 && existsSync(out) ? "generated" : "failed",
  exit: res.status,
  seconds: Number(secs),
  output: out,
  refs: refs.length,
}));
process.exit(res.status === 0 ? 0 : 1);
