#!/usr/bin/env node
// Verify every segment start-frame image on disk: readable PNG, exactly
// 512 x 512, non-empty, and visually non-degenerate (not blank / flat).
// usage: node segment-images.verify.mjs [segment-slug ...]

import { readFileSync, existsSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";

const WS = "/Volumes/lok-data/clients/loklok/reactflow-socket-graph/data/make-video/workspace";
const BUILD = path.join(WS, "video/noah-ark/build");
const PLAN = path.join(BUILD, "segment-plan/segment-plan.json");
const DIR = path.join(BUILD, "segment-image");

const only = process.argv.slice(2);
const plan = JSON.parse(readFileSync(PLAN, "utf8"));
const segments = plan.segments
  .slice()
  .sort((a, b) => a.order - b.order)
  .filter((s) => only.length === 0 || only.includes(s.slug));

const rows = [];
for (const seg of segments) {
  const file = path.join(DIR, `${seg.slug}.png`);
  const row = { slug: seg.slug, file: `build/segment-image/${seg.slug}.png`, ok: false };
  if (!existsSync(file) || statSync(file).size === 0) {
    rows.push({ ...row, problem: "missing or empty" });
    continue;
  }
  const probe = spawnSync("ffprobe", [
    "-v", "error", "-select_streams", "v:0",
    "-show_entries", "stream=width,height,pix_fmt", "-of", "csv=p=0", file,
  ], { encoding: "utf8" });
  const [w, h, pix] = (probe.stdout || "").trim().split(",");
  // decode the whole file and measure luma spread; a flat or truncated image
  // shows up as a very low standard deviation or a decode error.
  const stats = spawnSync("ffmpeg", [
    "-v", "error", "-xerror", "-i", file,
    "-vf", "format=gray,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-,metadata=print:key=lavfi.signalstats.YMIN:file=-,metadata=print:key=lavfi.signalstats.YMAX:file=-",
    "-f", "null", "-",
  ], { encoding: "utf8" });
  const num = (key) => {
    const m = new RegExp(`${key}=([0-9.]+)`).exec(stats.stdout || "");
    return m ? Number(m[1]) : null;
  };
  const yavg = num("YAVG");
  const ymin = num("YMIN");
  const ymax = num("YMAX");
  const size = statSync(file).size;
  const decoded = stats.status === 0 && (stats.stderr || "").trim() === "";
  const spread = ymin !== null && ymax !== null ? ymax - ymin : null;
  const ok =
    Number(w) === 512 && Number(h) === 512 && decoded && size > 50_000 &&
    yavg !== null && yavg > 12 && yavg < 243 && spread !== null && spread > 60;
  rows.push({
    ...row, width: Number(w), height: Number(h), pixFmt: pix || null,
    bytes: size, meanLuma: yavg, lumaSpread: spread, decoded, ok,
    problem: ok ? null : `dims ${w}x${h}, decoded=${decoded}, meanLuma=${yavg}, spread=${spread}, bytes=${size}`,
  });
}

const bad = rows.filter((r) => !r.ok);
console.log(JSON.stringify({
  total: rows.length,
  ready: rows.filter((r) => r.ok).length,
  bad: bad.length,
  rows,
}, null, 2));
if (bad.length) process.exit(1);
