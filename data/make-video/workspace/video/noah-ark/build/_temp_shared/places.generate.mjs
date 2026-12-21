/* places.generate.mjs — generate one 512x512 image per place via the image-flux-ai skill.
   Usage: node video/noah-ark/build/_temp_shared/places.generate.mjs [slug ...]
   Skips a place when a valid 512x512 PNG already exists (review is done separately). */
import { readFileSync, writeFileSync, existsSync, statSync, mkdirSync, appendFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const workspace = resolve(here, "../../../..");
const videoDir = resolve(here, "../..");
const skillDir = join(workspace, "skills/image-flux-ai");
const cli = join(skillDir, "execution-code.ts");
const manifest = JSON.parse(readFileSync(join(videoDir, "build/places/places.json"), "utf8"));
const logFile = join(videoDir, "build/_temp/places.generate.log");
mkdirSync(join(videoDir, "build/_temp"), { recursive: true });

const PRIMARY = "lok-macbookpro-m4.tail54627f.ts.net";
const FALLBACK = "m1max64g-lok.tail54627f.ts.net";
const WIDTH = 512;
const HEIGHT = 512;
const STEPS = 16;

const wanted = process.argv.slice(2);
const queue = manifest.places.filter((p) => !wanted.length || wanted.includes(p.slug));

function log(line) {
  const entry = `[${new Date().toISOString()}] ${line}\n`;
  process.stdout.write(entry);
  appendFileSync(logFile, entry);
}

function pngSize(file) {
  const buf = readFileSync(file);
  if (buf.length < 33 || buf.readUInt32BE(0) !== 0x89504e47) return null;
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

function validExisting(file) {
  if (!existsSync(file)) return false;
  try {
    if (statSync(file).size < 20000) return false;
    const s = pngSize(file);
    return !!s && s.w === WIDTH && s.h === HEIGHT;
  } catch { return false; }
}

function progress(status, done, total, message) {
  spawnSync("node", [join(here, "places.progress.mjs"), status, String(done), String(total), message], { stdio: "inherit" });
}

function generate(place, outFile, server, token) {
  const args = [
    cli,
    "--prompt", place.prompt,
    "--width", String(WIDTH), "--height", String(HEIGHT), "--steps", String(STEPS),
    "--output", outFile,
    "--server", server,
    "--json",
  ];
  const env = { ...process.env };
  if (token) env.REMOTE_UNSLOTH_API_KEY = token;
  const res = spawnSync(process.execPath, args, { cwd: skillDir, env, encoding: "utf8", timeout: 900_000 });
  const out = `${res.stdout || ""}${res.stderr || ""}`;
  return { ok: res.status === 0 && existsSync(outFile), out };
}

let done = manifest.places.filter((p) => validExisting(join(videoDir, p.file))).length;
progress("running", done, manifest.places.length, `Generating place images · ${done} of ${manifest.places.length} ready`);

for (const place of queue) {
  const outFile = join(videoDir, place.file);
  if (validExisting(outFile)) {
    log(`SKIP ${place.slug} — valid image already present`);
    continue;
  }
  log(`START ${place.slug} (${place.order}/${manifest.places.length}) on ${PRIMARY}`);
  let res = generate(place, outFile, PRIMARY, null);
  if (!res.ok) {
    log(`RETRY ${place.slug} on fallback ${FALLBACK}`);
    log(res.out.slice(-800));
    res = generate(place, outFile, FALLBACK, process.env.UNSLOTH_API_KEY || "");
  }
  if (res.ok) {
    const s = pngSize(outFile);
    log(`DONE ${place.slug} ${s ? s.w + "x" + s.h : "?"} ${(statSync(outFile).size / 1024).toFixed(0)}KB`);
    done++;
    progress("running", done, manifest.places.length, `${place.name} ready · ${done} of ${manifest.places.length}`);
  } else {
    log(`FAIL ${place.slug}`);
    log(res.out.slice(-1500));
    progress("running", done, manifest.places.length, `Failed on ${place.name}; continuing`);
  }
}

log(`QUEUE COMPLETE — ${done}/${manifest.places.length} images on disk`);
writeFileSync(join(videoDir, "build/_temp/places.generate.done"), String(done) + "/" + manifest.places.length + "\n");
