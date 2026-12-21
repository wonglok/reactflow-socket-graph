#!/usr/bin/env node
// Minimal MCP status check for Unsloth Studio (image model load state).
// usage: node mcp-status.mjs [server] [token]

const server = process.argv[2] || "lok-macbookpro-m4.tail54627f.ts.net";
const token = process.argv[3] || process.env.REMOTE_UNSLOTH_API_KEY || "";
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

async function rpc(method, params, id) {
  const payload = { jsonrpc: "2.0", method };
  if (id !== undefined) payload.id = id;
  if (params !== undefined) payload.params = params;

  const res = await fetch(url, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(60_000),
  });
  const s = res.headers.get("mcp-session-id");
  if (s) sessionId = s;
  if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
  const ct = res.headers.get("content-type") || "";
  if (!ct.includes("text/event-stream")) {
    const t = await res.text();
    return t.trim() ? JSON.parse(t) : null;
  }
  let final = null;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf("\n\n")) !== -1) {
      const chunk = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      for (const line of chunk.split("\n")) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (!data) continue;
        let msg;
        try { msg = JSON.parse(data); } catch { continue; }
        if (id !== undefined && msg.id === id) final = msg;
      }
    }
  }
  return final;
}

async function main() {
  await rpc("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "status-check", version: "1.0.0" },
  }, 1);
  await rpc("notifications/initialized", undefined, undefined);
  const status = await rpc("tools/call", { name: "studio_status", arguments: {} }, 2);
  console.log(JSON.stringify(status?.result?.structuredContent ?? status, null, 2));
}

main().catch((e) => {
  console.error("STATUS FAILED:", e.message);
  process.exit(1);
});
