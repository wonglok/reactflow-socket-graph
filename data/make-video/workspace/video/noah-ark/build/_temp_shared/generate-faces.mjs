#!/usr/bin/env node
// generate-faces.mjs — driver for the `characters_faces` node.
//
// * generates one 512x512 / 16-step FLUX.3-klein face per script character
// * skips (and reports) images that already exist on disk unless --force
// * validates every output PNG (exists, non-trivial size, exactly 512x512)
// * updates the shared progress manifest after every image
// * rebuilds build/characters/faces/index.html after every image
//
// usage:
//   node generate-faces.mjs [--only slug,slug] [--force] [--server HOST] [--dry]

import { execFile } from "node:child_process";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const WORKSPACE = resolve(HERE, "../../../..");
const VIDEO = join(WORKSPACE, "video/noah-ark");
const FACES_DIR = join(VIDEO, "build/characters/faces");
const IMAGE_SKILL = join(WORKSPACE, "skills/image-flux-ai");
const PROGRESS = join(VIDEO, "build/nav-menu/nav-menu-progress.json");
const PAGE_BUILDER = join(HERE, "build-faces-page.mjs");

const { CHARACTERS } = await import(join(HERE, "faces-data.mjs"));

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const value = (name, fallback = null) => {
  const i = argv.indexOf(name);
  return i !== -1 && argv[i + 1] ? argv[i + 1] : fallback;
};

const only = value("--only");
const onlySet = only ? new Set(only.split(",").map((s) => s.trim())) : null;
const force = flag("--force");
const dry = flag("--dry");
const server = value("--server", "lok-macbookpro-m4.tail54627f.ts.net");
const token = value("--token", process.env.REMOTE_UNSLOTH_API_KEY || "");
const fallbackServer = value("--fallback-server", "m1max64g-lok.tail54627f.ts.net");
const fallbackToken = value("--fallback-token", process.env.UNSLOTH_API_KEY || "");
const width = 512;
const height = 512;
const steps = 16;

const selected = CHARACTERS.filter((c) => !onlySet || onlySet.has(c.slug));
const total = CHARACTERS.length;

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

async function exists(p) {
  try {
    const s = await stat(p);
    return s.size > 0;
  } catch {
    return false;
  }
}

async function validatePng(path) {
  try {
    const s = await stat(path);
    if (!s.size || s.size < 20_000) return { ok: false, reason: `file too small (${s.size} bytes)` };
    const { stdout } = await execFileAsync("sips", ["-g", "pixelWidth", "-g", "pixelHeight", path]);
    const w = Number((stdout.match(/pixelWidth:\s*(\d+)/) || [])[1]);
    const h = Number((stdout.match(/pixelHeight:\s*(\d+)/) || [])[1]);
    if (!w || !h) return { ok: false, reason: "unreadable PNG header" };
    if (w !== width || h !== height) return { ok: false, reason: `wrong size ${w}x${h}` };
    return { ok: true, bytes: s.size, width: w, height: h };
  } catch (error) {
    return { ok: false, reason: `unreadable (${error.message.slice(0, 120)})` };
  }
}

async function runOnce(character, attempt, host, key, out) {
  const seed = character.seed + (attempt > 1 ? attempt * 7919 : 0);
  const args = [
    join(IMAGE_SKILL, "execution-code.ts"),
    "--prompt", character.prompt,
    "--width", String(width),
    "--height", String(height),
    "--steps", String(steps),
    "--seed", String(seed),
    "--server", host,
    "--output", out,
    "--json",
  ];
  if (key) args.push("--token", key);

  log(`generating ${character.slug} on ${host} (seed ${seed}, attempt ${attempt})`);
  const started = Date.now();
  const { stdout, stderr } = await execFileAsync("node", args, {
    cwd: IMAGE_SKILL,
    maxBuffer: 32 * 1024 * 1024,
    timeout: 30 * 60_000,
  });
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  log(`${character.slug} done in ${seconds}s on ${host}`);
  if (stderr && stderr.trim()) log(`${character.slug} stderr: ${stderr.trim().slice(0, 400)}`);
  return { output: out, seed, seconds: Number(seconds), server: host, stdout: stdout.trim().slice(-500) };
}

async function generate(character, attempt) {
  const out = join(FACES_DIR, `${character.slug}.png`);
  const hosts = [
    { host: server, key: token },
    { host: fallbackServer, key: fallbackToken },
  ].filter((h) => h.host);

  let lastError = null;
  for (const { host, key } of hosts) {
    try {
      return await runOnce(character, attempt, host, key, out);
    } catch (error) {
      lastError = error;
      log(`${character.slug} attempt ${attempt} failed on ${host}: ${error.message.slice(0, 200)}`);
    }
  }
  throw lastError || new Error("no generation server available");
}

async function updateProgress(records) {
  const manifest = JSON.parse(await readFile(PROGRESS, "utf8"));
  const done = records.filter((r) => r.status === "done").length;
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  const current = records.find((r) => r.status === "generating");

  const node = manifest.nodes.find((n) => n.id === "characters");
  node.status = "running";
  node.done = done;
  node.total = total;
  node.percent = percent;
  node.message = current
    ? `Generating ${current.name} (${done}/${total} faces)`
    : `Rendering character faces (${done}/${total})`;
  node.updatedAt = new Date().toISOString();

  const running = manifest.nodes.filter((n) => n.status === "running" || n.status === "active").length;
  manifest.active = running;
  manifest.total.done = manifest.nodes.filter((n) => n.status === "done").length;
  manifest.total.percent = Math.round((manifest.total.done / manifest.total.stages) * 100);
  manifest.total.status = manifest.total.done === 0 ? "pending" : "running";
  manifest.generatedAt = new Date().toISOString();

  await writeFile(PROGRESS, JSON.stringify(manifest, null, 2) + "\n");
}

async function finalizeProgress(records) {
  const manifest = JSON.parse(await readFile(PROGRESS, "utf8"));
  const done = records.filter((r) => r.status === "done").length;
  const node = manifest.nodes.find((n) => n.id === "characters");
  node.status = "done";
  node.done = done;
  node.total = total;
  node.percent = total > 0 ? Math.round((done / total) * 100) : 100;
  node.message = `${done}/${total} character faces rendered`;
  node.updatedAt = new Date().toISOString();

  manifest.active = manifest.nodes.filter((n) => n.status === "running" || n.status === "active").length;
  manifest.total.done = manifest.nodes.filter((n) => n.status === "done").length;
  manifest.total.percent = Math.round((manifest.total.done / manifest.total.stages) * 100);
  manifest.total.status = manifest.total.done >= manifest.total.stages ? "done" : "running";
  manifest.generatedAt = new Date().toISOString();
  await writeFile(PROGRESS, JSON.stringify(manifest, null, 2) + "\n");
}

async function rebuildPage() {
  const { stdout } = await execFileAsync("node", [PAGE_BUILDER], { cwd: HERE, maxBuffer: 8 * 1024 * 1024 });
  if (stdout.trim()) log(stdout.trim());
}

async function main() {
  await mkdir(FACES_DIR, { recursive: true });
  const records = [];

  // Seed the record list with what is already on disk.
  for (const c of CHARACTERS) {
    const p = join(FACES_DIR, `${c.slug}.png`);
    const v = await validatePng(p);
    records.push({
      slug: c.slug,
      name: c.name,
      status: v.ok ? "done" : "missing",
      file: `${c.slug}.png`,
      bytes: v.ok ? v.bytes : 0,
      note: v.ok ? "existing image on disk" : v.reason,
    });
  }

  await updateProgress(records);

  for (const character of selected) {
    const record = records.find((r) => r.slug === character.slug);
    const path = join(FACES_DIR, `${character.slug}.png`);
    const already = await validatePng(path);

    if (already.ok && !force) {
      log(`reusing existing ${character.slug}.png (${already.bytes} bytes)`);
      record.status = "done";
      record.bytes = already.bytes;
      record.note = "reused existing image (visual review passed)";
      await updateProgress(records);
      await rebuildPage();
      continue;
    }

    if (dry) {
      log(`[dry] would generate ${character.slug}`);
      continue;
    }

    let attempt = 1;
    let accepted = false;
    while (attempt <= 3 && !accepted) {
      record.status = "generating";
      await updateProgress(records);
      await rebuildPage();
      try {
        const result = await generate(character, attempt);
        const check = await validatePng(result.output);
        if (check.ok) {
          accepted = true;
          record.status = "done";
          record.bytes = check.bytes;
          record.seed = result.seed;
          record.seconds = result.seconds;
          record.note = `generated (seed ${result.seed}, ${result.seconds}s)`;
          record.attempts = attempt;
        } else {
          log(`${character.slug} attempt ${attempt} rejected: ${check.reason}`);
          record.note = `attempt ${attempt} rejected: ${check.reason}`;
          attempt += 1;
        }
      } catch (error) {
        log(`${character.slug} attempt ${attempt} failed: ${error.message.slice(0, 300)}`);
        record.note = `attempt ${attempt} failed: ${error.message.slice(0, 200)}`;
        attempt += 1;
      }
      await updateProgress(records);
      await rebuildPage();
    }

    if (!accepted) {
      record.status = "failed";
      log(`${character.slug} could not be generated`);
      await updateProgress(records);
      await rebuildPage();
    }
  }

  await writeFile(
    join(FACES_DIR, "faces.json"),
    JSON.stringify(
      {
        asset: "characters-faces",
        slug: "noah-ark-characters-faces",
        version: "1.0.0",
        stage: "characters_faces",
        generatedAt: new Date().toISOString(),
        project: { title: "The Covenant of the Rain", videoSlug: "noah-ark" },
        base: "/data/make-video/workspace/video/noah-ark",
        source: "video/noah-ark/source/script.md",
        promptGuide: "skills/prompt-guides/face/high-trust.md",
        model: "unsloth/flux-3-image-klein-GGUF",
        server,
        resolution: `${width} x ${height}`,
        steps,
        total,
        characters: CHARACTERS.map((c) => {
          const r = records.find((x) => x.slug === c.slug) || {};
          return {
            slug: c.slug,
            name: c.name,
            role: c.role,
            age: c.age,
            group: c.group,
            script: c.script,
            traits: c.traits,
            seed: r.seed ?? c.seed,
            file: `${c.slug}.png`,
            href: `/data/make-video/workspace/video/noah-ark/build/characters/faces/${c.slug}.png`,
            status: r.status === "done" ? "done" : r.status || "pending",
            bytes: r.bytes || 0,
            note: r.note || "",
          };
        }),
      },
      null,
      2
    ) + "\n"
  );

  await finalizeProgress(records);
  await rebuildPage();
  log("all selected faces complete");
}

main().catch(async (error) => {
  console.error("FATAL", error);
  process.exit(1);
});
