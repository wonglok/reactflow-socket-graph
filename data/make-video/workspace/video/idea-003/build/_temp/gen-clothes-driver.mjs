#!/usr/bin/env node
// Step 2.2 characters-clothes batch driver (FLUX.3-klein, 576x1024, 14 steps).
// Reads clothes-prompts.json, generates one PNG per character with a unique slug,
// skips any slug whose PNG already exists (never overwrite), logs everything.
// The primary Unsloth server is shared with other node agents, so this driver
// waits for an idle server before each generation and retries on contention.
import { spawn } from "node:child_process";
import { readFile, appendFile, mkdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

const ROOT = "/Volumes/lok-data/clients/loklok/reactflow-socket-graph/data/make-video/workspace";
const SKILL = join(ROOT, "skills/image-flux-ai");
const OUT = join(ROOT, "video/idea-003/build/characters/clothes");
const TEMP = join(ROOT, "video/idea-003/build/_temp");
const SHARED = join(ROOT, "video/_shared/build/_temp");
const SERVER = "lok-macbookpro-m4.tail54627f.ts.net";
const PLAN = JSON.parse(await readFile(join(TEMP, "prompts/clothes-prompts.json"), "utf8"));
const LOG = join(TEMP, "gen_clothes.log");
const SHARED_LOG = join(SHARED, "characters-clothes-gen.log");
const RESULTS = join(TEMP, "clothes-results.json");

const only = process.argv.slice(2).filter((a) => !a.startsWith("-"));
const results = [];
const token = process.env.REMOTE_UNSLOTH_API_KEY;
const url = `http://${SERVER}:8888/mcp/`;

async function log(line) {
  const s = `[${new Date().toISOString()}] ${line}\n`;
  await appendFile(LOG, s);
  await appendFile(SHARED_LOG, s);
  process.stdout.write(s);
}
async function exists(p) { try { await stat(p); return true; } catch { return false; } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let sid = null;
async function rpc(method, params, id) {
  const h = { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2025-06-18" };
  if (sid) h["Mcp-Session-Id"] = sid;
  const res = await fetch(url, { method: "POST", headers: h, body: JSON.stringify({ jsonrpc: "2.0", method, ...(params !== undefined ? { params } : {}), ...(id !== undefined ? { id } : {}) }), signal: AbortSignal.timeout(30000) });
  const s = res.headers.get("mcp-session-id"); if (s) sid = s;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const ct = res.headers.get("content-type") || "";
  const text = await res.text();
  if (!ct.includes("text/event-stream")) return text.trim() ? JSON.parse(text) : null;
  let final = null;
  for (const b of text.split(/\r?\n\r?\n/)) {
    const d = b.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("\n");
    if (!d) continue;
    try { const m = JSON.parse(d); if (m.id === id) final = m; } catch {}
  }
  return final;
}
async function serverBusy() {
  try {
    const st = await rpc("tools/call", { name: "studio_status", arguments: {} }, 99);
    return Boolean(st?.result?.structuredContent?.image?.generating);
  } catch { return false; }
}
await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "clothes-driver", version: "1.0" } }, 1);
await rpc("notifications/initialized");

await mkdir(OUT, { recursive: true });
await mkdir(SHARED, { recursive: true });
await log(`driver start — ${PLAN.items.length} characters, ${only.length ? "subset: " + only.join(",") : "all"}`);

for (const item of PLAN.items) {
  if (only.length && !only.includes(item.slug)) continue;
  const outPath = join(OUT, item.file);
  if (await exists(outPath)) {
    await log(`SKIP ${item.slug} — already exists`);
    results.push({ slug: item.slug, status: "exists", file: item.file });
    continue;
  }
  const prompt = `${item.prompt} ${PLAN.style}`;
  let ok = false, secs = 0, code = -1;
  for (let attempt = 1; attempt <= 40 && !ok; attempt++) {
    // wait for an idle server (shared with other node agents)
    let waited = 0;
    while (await serverBusy()) {
      if (waited === 0) await log(`WAIT ${item.slug} — server busy, queued`);
      await sleep(15000); waited += 15;
      if (waited > 3600) break;
    }
    await log(`GEN  ${item.slug} — 576x1024 @14 steps (attempt ${attempt})`);
    const t0 = Date.now();
    code = await new Promise((resolve) => {
      const p = spawn("./execution-code.ts", ["--prompt", prompt, "--width", "576", "--height", "1024", "--steps", "14", "--server", SERVER, "--output", outPath], { cwd: SKILL, stdio: ["ignore", "pipe", "pipe"] });
      p.stdout.on("data", (d) => process.stdout.write(`  ${item.slug}| ${d}`));
      p.stderr.on("data", (d) => process.stderr.write(`  ${item.slug}| ${d}`));
      p.on("close", resolve);
    });
    secs = Number(((Date.now() - t0) / 1000).toFixed(1));
    ok = code === 0 && (await exists(outPath));
    await log(`${ok ? "OK  " : "FAIL"} ${item.slug} — exit ${code} in ${secs}s`);
    if (!ok) await sleep(10000);
  }
  results.push({ slug: item.slug, status: ok ? "generated" : "failed", file: item.file, exit: code, seconds: secs });
  await writeFile(RESULTS, JSON.stringify(results, null, 2));
}
await log("driver done");
console.log(JSON.stringify(results, null, 2));
