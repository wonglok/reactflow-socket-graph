/* places.progress.mjs — update the shared nav-menu progress manifest for the places stage */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const videoDir = resolve(here, "../..");
const file = resolve(videoDir, "build/nav-menu/nav-menu-progress.json");

const [status, done, total, message] = process.argv.slice(2);
const data = JSON.parse(readFileSync(file, "utf8"));
const node = data.nodes.find((n) => n.id === "places");
if (!node) throw new Error("places node missing from progress manifest");
node.status = status;
node.done = Number(done);
node.total = Number(total);
node.percent = Number(total) > 0 ? Math.round((Number(done) / Number(total)) * 100) : 0;
node.message = message || "";
if (status === "done") node.percent = 100;
node.updatedAt = new Date().toISOString();
data.active = data.nodes.filter((n) => n.status === "running" || n.status === "active").length;
data.generatedAt = new Date().toISOString();
if (data.total) {
  data.total.done = data.nodes.filter((n) => n.status === "done").length;
  data.total.percent = Math.round((data.total.done / data.total.stages) * 100);
  data.total.status = data.total.done === data.total.stages ? "done" : (data.active > 0 ? "running" : "pending");
}
writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
console.log(`places -> ${status} ${node.done}/${node.total} ${node.percent}%`);
