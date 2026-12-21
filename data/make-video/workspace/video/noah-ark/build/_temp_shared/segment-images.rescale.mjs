#!/usr/bin/env node
// Rescale every reference image of every segment to exactly 256 x 256 px with
// ffmpeg, writing the copies into build/_temp/<segment-slug>/refs/<ref-slug>.png.
// Whole image content is kept: no cropping, stretching, overlapping or
// duplication, and a reference is never upscaled beyond its original size.
// usage: node segment-images.rescale.mjs [segment-slug ...]

import { readFileSync, existsSync, mkdirSync, statSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";

const WS = "/Volumes/lok-data/clients/loklok/reactflow-socket-graph/data/make-video/workspace";
const BUILD = path.join(WS, "video/noah-ark/build");
const PLAN = path.join(BUILD, "segment-plan/segment-plan.json");
const TARGET = 256;

const only = process.argv.slice(2).filter((a) => !a.startsWith("--"));

const plan = JSON.parse(readFileSync(PLAN, "utf8"));
const segments = plan.segments
  .slice()
  .sort((a, b) => a.order - b.order)
  .filter((s) => only.length === 0 || only.includes(s.slug));

function dims(file) {
  const r = spawnSync("ffprobe", [
    "-v", "error", "-select_streams", "v:0",
    "-show_entries", "stream=width,height", "-of", "csv=p=0", file,
  ], { encoding: "utf8" });
  if (r.status !== 0) return null;
  const [w, h] = (r.stdout || "").trim().split(",").map(Number);
  return Number.isFinite(w) && Number.isFinite(h) ? { w, h } : null;
}

// structural similarity between a reference and its rescaled copy: the source is
// scaled down to the same size with the same filter, so a faithful rescale that
// keeps the whole frame scores 1.000000.
function ssim(src, out, size) {
  const r = spawnSync("ffmpeg", [
    "-v", "error",
    "-i", src, "-i", out,
    "-filter_complex",
    `[0:v]scale=${size}:${size}:flags=lanczos[a];[a][1:v]ssim=stats_file=-`,
    "-f", "null", "-",
  ], { encoding: "utf8" });
  const m = /All:([0-9.]+)/.exec((r.stdout || "") + (r.stderr || ""));
  return m ? Number(m[1]) : null;
}

const report = [];
for (const seg of segments) {
  const dir = path.join(BUILD, "_temp", seg.slug, "refs");
  mkdirSync(dir, { recursive: true });
  const refs = seg.references.slice().sort((a, b) => a.order - b.order);
  for (const ref of refs) {
    const src = ref.sourceFile.replace(
      "/data/make-video/workspace/",
      `${WS}/`
    );
    const out = path.join(dir, `${ref.slug}.png`);
    const srcDims = dims(src);
    if (!srcDims) throw new Error(`unreadable source reference: ${src}`);
    const scale = Math.min(TARGET, srcDims.w, srcDims.h);
    const need =
      !existsSync(out) ||
      statSync(out).size === 0 ||
      (() => { const d = dims(out); return !d || d.w !== scale || d.h !== scale; })();
    if (need) {
      if (existsSync(out)) rmSync(out);
      const r = spawnSync("ffmpeg", [
        "-v", "error", "-y", "-i", src,
        "-vf", `scale=${scale}:${scale}:flags=lanczos`,
        "-frames:v", "1", out,
      ], { encoding: "utf8" });
      if (r.status !== 0) throw new Error(`ffmpeg failed for ${src}: ${r.stderr}`);
    }
    const outDims = dims(out);
    const similarity = ssim(src, out, scale);
    const bytes = statSync(out).size;
    const upscaled = scale > srcDims.w || scale > srcDims.h;
    const ok =
      outDims && outDims.w === scale && outDims.h === scale && bytes > 0 &&
      !upscaled && similarity !== null && similarity > 0.99;
    report.push({
      segment: seg.slug, ref: ref.slug, kind: ref.kind,
      source: `${srcDims.w} x ${srcDims.h}`, rescaled: `${outDims?.w} x ${outDims?.h}`,
      upscaled, bytes, ssim: similarity, action: need ? "rescaled" : "reused", ok,
    });
    if (!ok) throw new Error(`rescale verification failed: ${out}`);
  }
}

const bad = report.filter((r) => !r.ok);
console.log(JSON.stringify({
  target: `${TARGET} x ${TARGET}`,
  segments: segments.length,
  refs: report.length,
  rescaled: report.filter((r) => r.action === "rescaled").length,
  reused: report.filter((r) => r.action === "reused").length,
  bad: bad.length,
  report,
}, null, 2));
if (bad.length) process.exit(1);
