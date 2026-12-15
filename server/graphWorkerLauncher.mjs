import path from "node:path";
import { existsSync } from "node:fs";
import { createJiti } from "jiti";

const appRoot = process.env.GRAPH_APP_ROOT?.trim() || process.cwd();
const workerEntry = path.join(appRoot, "server", "graphWorker.ts");

if (!existsSync(workerEntry)) {
  console.error(`[graph-worker] Worker entry not found: ${workerEntry}`);
  process.exit(1);
}

const jiti = createJiti(import.meta.url, {
  interopDefault: false,
});

await jiti.import(workerEntry);
