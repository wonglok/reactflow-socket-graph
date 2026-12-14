import { createJiti } from "jiti";
import fs from "node:fs";
const jiti = createJiti(import.meta.url);
const mod = await jiti.import("./src/syntax/graphSyntax.ts");
const src = fs.readFileSync("/tmp/mv/manifest.md", "utf8");
const parsed = mod.parseGraphSource(src);
console.log("keys:", Object.keys(parsed));
const diags = parsed.diagnostics ?? [];
console.log("diagnostics:", diags.length);
for (const d of diags) console.log(`${d.severity}: line ${d.line}: ${d.message}${d.nodeId ? " ("+d.nodeId+")" : ""}`);
try {
  const out = mod.serializeGraph(parsed.manifest ?? parsed.graph ?? parsed);
  fs.writeFileSync("/tmp/mv/formatted.md", out);
  console.log("serialized to /tmp/mv/formatted.md");
} catch (e) { console.log("serialize skipped:", e.message); }
