#!/usr/bin/env node
// Generic MCP tool caller for Unsloth Studio.
// usage: node mcp-call.mjs <tool> '<json-args>' [server] [token]
// e.g.   node mcp-call.mjs load_model '{"kind":"image","model":"unsloth/flux-3-image-klein-GGUF"}'

const tool = process.argv[2];
const argsRaw = process.argv[3] || "{}";
const server = process.argv[4] || process.env.MCP_SERVER || "lok-macbookpro-m4.tail54627f.ts.net";
const token = process.argv[5] || process.env.REMOTE_UNSLOTH_API_KEY || "";
const url = `http://${server}:8888/mcp/`;

let sessionId = null;
function headers() {
  const h = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    "MCP-Protocol-Version": "2025-06-18",
  };
  if (sessionId) h["Mcp-Session-Id"] = sessionId;
  return h;
}

async function rpc(method, params, id, timeoutMs = 30 * 60_000) {
  const payload = { jsonrpc: "2.0", method };
  if (id !== undefined) payload.id = id;
  if (params !== undefined) payload.params = params;

  const res = await fetch(url, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const s = res.headers.get("mcp-session-id");
  if (s) sessionId = s;
  if (!res.ok) throw new Error(`MCP ${method} HTTP ${res.status} ${(await res.text()).slice(0, 400)}`);
  const ct = res.headers.get("content-type") || "";
  if (!ct.includes("text/event-stream")) {
    const t = await res.text();
    return t.trim() ? JSON.parse(t) : null;
  }
  const raw = (await res.text()).replace(/\r\n/g, "\n");
  let final = null;
  for (const block of raw.split("\n\n")) {
    for (const line of block.split("\n")) {
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (!data) continue;
      let msg;
      try { msg = JSON.parse(data); } catch { continue; }
      if (id !== undefined && msg.id === id) final = msg;
    }
  }
  return final;
}

const args = JSON.parse(argsRaw);

await rpc("initialize", {
  protocolVersion: "2025-06-18",
  capabilities: {},
  clientInfo: { name: "mcp-call", version: "1.0.0" },
}, 1);
await rpc("notifications/initialized", undefined, undefined);
const out = await rpc("tools/call", { name: tool, arguments: args }, 2);
console.log(JSON.stringify(out?.result ?? out, null, 2));
