#!/usr/bin/env node
// Shared helper: call an arbitrary Unsloth Studio MCP tool over streamable HTTP.
// Usage: node mcp-call.ts --server HOST --tool NAME --args '{"json":"args"}'
// Key: REMOTE_UNSLOTH_API_KEY (env or ~/.zshrc).

import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const args: Record<string, string> = {};
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const k = argv[i];
  if (k.startsWith("--")) { args[k.slice(2)] = argv[i + 1]; i++; }
}

async function token(): Promise<string> {
  if (process.env.REMOTE_UNSLOTH_API_KEY) return process.env.REMOTE_UNSLOTH_API_KEY;
  const zshrc = await readFile(join(homedir(), ".zshrc"), "utf8");
  const m = zshrc.match(/^\s*export\s+REMOTE_UNSLOTH_API_KEY=["']?([^"'\s#]+)/m);
  if (!m) throw new Error("REMOTE_UNSLOTH_API_KEY not found");
  return m[1];
}

const server = args.server ?? "lok-macbookpro-m4.tail54627f.ts.net";
const url = args.url ?? `http://${server}:8888/mcp/`;
const tool = args.tool ?? "studio_status";
const toolArgs = args.args ? JSON.parse(args.args) : {};

const tk = await token();
let sessionId: string | null = null;

function headers(): Record<string, string> {
  const h: Record<string, string> = {
    Authorization: `Bearer ${tk}`,
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    "MCP-Protocol-Version": "2025-06-18",
  };
  if (sessionId) h["Mcp-Session-Id"] = sessionId;
  return h;
}

async function rpc(method: string, params?: unknown, id?: number): Promise<any> {
  const body: Record<string, unknown> = { jsonrpc: "2.0", method };
  if (id !== undefined) body.id = id;
  if (params !== undefined) body.params = params;
  const res = await fetch(url, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(45 * 60_000),
  });
  const s = res.headers.get("mcp-session-id");
  if (s) sessionId = s;
  if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 400)}`);
  const ct = res.headers.get("content-type") ?? "";
  if (!ct.includes("text/event-stream")) {
    const t = await res.text();
    return t.trim() ? JSON.parse(t) : null;
  }
  const text = await res.text();
  let final: any = null;
  for (const block of text.split(/\r?\n\r?\n/)) {
    const data = block.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).replace(/^ /, "")).join("\n");
    if (!data) continue;
    let msg: any;
    try { msg = JSON.parse(data); } catch { continue; }
    if (id !== undefined && msg.id === id) final = msg;
  }
  return final;
}

await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "mcp-call", version: "1.0.0" } }, 1);
await rpc("notifications/initialized");
const res = await rpc("tools/call", { name: tool, arguments: toolArgs, _meta: { progressToken: `call-${tool}` } }, 2);
const result = res?.result;
if (result?.isError) {
  console.error("ERROR:", (result.content ?? []).map((c: any) => c.text).join("\n"));
  process.exit(1);
}
console.log(JSON.stringify(result?.structuredContent ?? result?.content ?? result, null, 2));
