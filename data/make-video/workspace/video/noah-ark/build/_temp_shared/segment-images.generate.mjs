#!/usr/bin/env node
// Generate one segment start-frame image with the FLUX.3 skill CLI.
// usage: node segment-images.generate.mjs <segment-slug> [--force] [--seed N]
//
// - reads build/segment-plan/segment-plan.json for that segment's slug
// - uses the segment's start-frame prompt plus the required art style
// - passes only the segment's rescaled 256 x 256 references
//   (build/_temp/<slug>/refs/) so generation runs faster
// - writes build/segment-image/<slug>.png at 512 x 512 with 16 steps
// - primary server lok-macbookpro-m4.tail54627f.ts.net with REMOTE_UNSLOTH_API_KEY,
//   fallback m1max64g-lok.tail54627f.ts.net with UNSLOTH_API_KEY

import { readFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";

const WS = "/Volumes/lok-data/clients/loklok/reactflow-socket-graph/data/make-video/workspace";
const BUILD = path.join(WS, "video/noah-ark/build");
const PLAN = path.join(BUILD, "segment-plan/segment-plan.json");
const SKILL_DIR = path.join(WS, "skills/image-flux-ai");
const OUT_DIR = path.join(BUILD, "segment-image");

const PRIMARY = { server: "lok-macbookpro-m4.tail54627f.ts.net", env: "REMOTE_UNSLOTH_API_KEY" };
const FALLBACK = { server: "m1max64g-lok.tail54627f.ts.net", env: "UNSLOTH_API_KEY" };

const STYLE =
  "High-end 3D animated feature film still, stylized 3D CG render. Characters feature caricatured, appealing proportions, soft rounded sculpted forms, large expressive eyes with glossy catch-lights, and smooth skin with subtle subsurface scattering. Tactile, stylized materials with simplified fabric folds and sculpted hair clumps. Rich cinematic lighting with soft global illumination, warm bounce light, volumetric atmospheric depth, and gentle color in the shadows. Shot on a 35mm cinematic lens with shallow depth of field, vibrant harmonious color palette, clean silhouette reads, ultra-detailed, 8k render.";

const slug = process.argv[2];
const force = process.argv.includes("--force");
const seedIdx = process.argv.indexOf("--seed");
const seed = seedIdx > -1 ? process.argv[seedIdx + 1] : null;

if (!slug || slug.startsWith("--")) {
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
if (existsSync(out) && statSync(out).size > 0 && !force) {
  console.log(JSON.stringify({ slug, status: "exists", output: out }));
  process.exit(0);
}

const refDir = path.join(BUILD, "_temp", slug, "refs");
const refs = seg.references
  .slice()
  .sort((a, b) => a.order - b.order)
  .map((r) => path.join(refDir, `${r.slug}.png`));
for (const r of refs) {
  if (!existsSync(r) || statSync(r).size === 0) {
    console.error(`missing rescaled reference: ${r}`);
    process.exit(3);
  }
}
if (refs.length === 0) {
  console.error(`segment ${slug} has no references`);
  process.exit(3);
}

mkdirSync(OUT_DIR, { recursive: true });

const prompt = /3D animated feature film still/i.test(seg.startFramePrompt)
  ? seg.startFramePrompt
  : `${seg.startFramePrompt} ${STYLE}`;

async function reachable(server) {
  try {
    const res = await fetch(`http://${server}:8888/mcp/`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env[server === PRIMARY.server ? PRIMARY.env : FALLBACK.env] || ""}`,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0", id: 1, method: "initialize",
        params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "probe", version: "1" } },
      }),
      signal: AbortSignal.timeout(10_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

function run(target) {
  const args = [
    path.join(SKILL_DIR, "execution-code.ts"),
    "--init", refs[0],
    ...refs.slice(1).flatMap((r) => ["--ref", r]),
    "--prompt", prompt,
    "--width", "512",
    "--height", "512",
    "--steps", "16",
    "--server", target.server,
    "--token", process.env[target.env] || "",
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
  if (res.stdout) console.log(res.stdout);
  if (res.stderr) console.error(res.stderr);
  const ok = res.status === 0 && existsSync(out) && statSync(out).size > 0;
  console.log(JSON.stringify({
    slug, server: target.server, status: ok ? "generated" : "failed",
    exit: res.status, seconds: Number(secs), output: out, refs: refs.length,
  }));
  return ok;
}

let target = PRIMARY;
if (!(await reachable(PRIMARY.server))) {
  console.error(`primary ${PRIMARY.server} unreachable, falling back to ${FALLBACK.server}`);
  target = FALLBACK;
}

if (run(target)) process.exit(0);
if (target === PRIMARY && (await reachable(FALLBACK.server))) {
  console.error(`primary generation failed, retrying on ${FALLBACK.server}`);
  if (run(FALLBACK)) process.exit(0);
}
process.exit(1);
