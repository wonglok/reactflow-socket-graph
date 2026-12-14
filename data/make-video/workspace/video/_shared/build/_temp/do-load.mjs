const token = process.env.REMOTE_UNSLOTH_API_KEY;
const url = (process.env.STUDIO_URL || "http://lok-macbookpro-m4.tail54627f.ts.net:8888/mcp/");
let sid = null;
async function req(method, params, id, timeoutMs = 1800000) {
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2025-06-18" };
  if (sid) headers["Mcp-Session-Id"] = sid;
  const res = await fetch(url, { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", method, ...(params !== undefined ? { params } : {}), ...(id !== undefined ? { id } : {}) }), signal: AbortSignal.timeout(timeoutMs) });
  const s = res.headers.get("mcp-session-id"); if (s) sid = s;
  if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0,300)}`);
  const ct = res.headers.get("content-type") || "";
  const text = await res.text();
  if (!ct.includes("text/event-stream")) return text.trim() ? JSON.parse(text) : null;
  let final = null;
  for (const block of text.split(/\r?\n\r?\n/)) {
    const data = block.split(/\r?\n/).filter(l => l.startsWith("data:")).map(l => l.slice(5).trim()).join("\n");
    if (!data) continue;
    try { const m = JSON.parse(data); if (m.id === id || m.method === "notifications/progress") final = m; } catch {}
  }
  return final;
}
await req("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "loader", version: "1.0" } }, 1);
await req("notifications/initialized");
const r = await req("tools/call", { name: "load_model", arguments: { kind: "image", model: "unsloth/flux-3-image-klein-GGUF" }, _meta: { progressToken: "load-1" } }, 3);
console.log(JSON.stringify(r?.result?.structuredContent ?? r?.result ?? r, null, 2).slice(0, 2000));
