#!/usr/bin/env node
// Update this node's entry in the shared progress manifest.
// usage: node segment-images.progress.mjs <status> <done> <total> [message]
// status: running | done | pending | failed

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const WS = "/Volumes/lok-data/clients/loklok/reactflow-socket-graph/data/make-video/workspace";
const FILE = path.join(WS, "video/noah-ark/build/nav-menu/nav-menu-progress.json");

const status = process.argv[2] || "running";
const done = Number(process.argv[3] || 0);
const total = Number(process.argv[4] || 0);
const message = process.argv[5] || "";

const data = JSON.parse(readFileSync(FILE, "utf8"));
const now = new Date().toISOString();

const node = data.nodes.find((n) => n.id === "segment-images");
if (!node) throw new Error("segment-images node missing from progress manifest");

node.status = status;
node.done = done;
node.total = total;
node.percent = total > 0 ? Math.round((done / total) * 100) : 0;
node.message = message || `${done}/${total} segment keyframes rendered`;
node.updatedAt = now;

const stages = data.nodes.length;
const stagesDone = data.nodes.filter((n) => n.status === "done").length;
const running = data.nodes.filter((n) => n.status === "running" || n.status === "active").length;

data.total.stages = stages;
data.total.done = stagesDone;
data.total.percent = Math.round((stagesDone / stages) * 100);
data.total.status = stagesDone === stages ? "done" : running > 0 ? "running" : "pending";
data.active = running;
data.generatedAt = now;

writeFileSync(FILE, JSON.stringify(data, null, 2) + "\n");
console.log(JSON.stringify({ node: node.id, status, done, total, percent: node.percent, stagesDone, stages }));
