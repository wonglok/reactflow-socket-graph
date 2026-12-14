#!/usr/bin/env node
/**
 * execution-code — a reusable CLI for Unsloth Studio image generation and
 * reference-based editing, driven over its MCP endpoint with FLUX.3-klein.
 *
 * Requires Node >= 23.6 (native TypeScript type stripping) and no npm deps.
 *
 * Examples
 *   # Text-to-image (no --init, no references)
 *   ./execution-code.ts --prompt "A red fox astronaut on the moon" \
 *     --width 576 --height 1024 --steps 10 --output ./output/fox.png
 *
 *   # Compose two characters side by side from references
 *   ./execution-code.ts \
 *     --init      /path/hero.jpeg \
 *     --ref       /path/second.png \
 *     --output    /path/row.png \
 *     --prompt    "Two men standing side by side, waving at the camera, white background"
 *
 *   # Edit a hero image using reference images
 *   ./execution-code.ts --workflow edit \
 *     --init /path/hero.jpeg --ref /path/style.png \
 *     --prompt "Polish all metal surfaces to showroom condition" \
 *     --output /path/edited.png --seed 123
 *
 * The token comes from REMOTE_UNSLOTH_API_KEY, falling back to the export
 * line in ~/.zshrc. Inputs are sent inline; oversized inputs are downscaled
 * to a temporary JPEG with macOS `sips` to stay under the 4 MiB MCP limit.
 */

import { execFile } from "node:child_process";
import { readFile, mkdir, unlink, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { dirname, extname, join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const DEFAULT_SERVER = "lok-macbookpro-m4.tail54627f.ts.net";
const DEFAULT_PORT = 8888;
const MCP_PATH = "/mcp/";
const MAX_TOTAL_BASE64 = 3_900_000;
const MAX_IMAGE_BASE64 = 1_800_000;

type Json = Record<string, unknown>;

interface Settings {
  init: string | null;
  references: string[];
  output: string | null;
  prompt: string;
  negative: string;
  width: number;
  height: number;
  steps: number;
  seed: number | null;
  workflow: "reference" | "edit";
  server: string;
  url: string | null;
  token: string | undefined;
  maxDim: number;
  quality: number;
  json: boolean;
}

interface ImageItem {
  id: string;
  url: string;
  download_url?: string | null;
  width?: number | null;
  height?: number | null;
  seed?: number | null;
}

interface Timings {
  preprocessMs: number;
  generateMs: number;
  downloadMs: number;
  totalMs: number;
}

interface InlineImage {
  dataUrl: string;
  tempPath: string | null;
  bytes: number;
}

const DEFAULT_PROMPT =
  "Create a photorealistic full-body studio portrait of two men standing side by side in a row, both facing the camera and waving hello with one raised hand. " +
  "Left: the soldier in the light-grey tactical uniform with chest rig, magazine pouches, belt pouches and black knee pads. " +
  "Right: the soldier in the white and gold plated power armor with the round gold chest emblem. " +
  "Both at the same scale on the same eye line, friendly expressions, plain seamless white studio background, " +
  "soft even lighting, sharp detail, full body from head to boots, no text.";

const DEFAULT_NEGATIVE =
  "extra people, three men, duplicated face, merged bodies, overlapping figures, cropped head, cropped feet, " +
  "colored background, scenery, shadows on backdrop, text, watermark, logo";

const HELP = `execution-code — Unsloth Studio image generation / reference editing (FLUX.3-klein)

Usage:
  ./execution-code.ts --prompt TEXT [options]                              # text-to-image
  ./execution-code.ts --init PATH [--ref PATH ...] --prompt TEXT [options] # reference / edit

Inputs:
  --prompt TEXT          Scene or edit instruction (required)
  --init PATH            Hero image; omit it for plain text-to-image
  --ref, --reference PATH   Reference image; repeat for more. Requires --init.

References / composition:
  --workflow MODE        "reference" (default) composes a new scene from the hero +
                         references; "edit" applies the prompt as an instruction
                         over the hero + references. Ignored for text-to-image.

Output / sampling:
  --output PATH          PNG path (default: ./output/unsloth-<timestamp>.png)
  --width N              Width in px, multiple of 16 (default 1024)
  --height N             Height in px, multiple of 16 (default 1024)
  --steps N              Sampling steps (default 10)
  --seed N               Fixed seed for reproducible runs
  --negative TEXT        Negative prompt

Transport:
  --server HOST          Unsloth Studio host (default ${DEFAULT_SERVER})
  --url URL              Full MCP endpoint; overrides --server
  --token KEY            API key (default $REMOTE_UNSLOTH_API_KEY or ~/.zshrc)
  --max-dim N            Downscale long side for inline payloads (default 1280)
  --quality N            JPEG quality for downscaled payloads (default 90)
  --json                 Print the result and timings as one JSON object
  -h, --help             Show this help
`;

function parseArgs(argv: string[]): Settings {
  const s: Settings = {
    init: null,
    references: [],
    output: null,
    prompt: DEFAULT_PROMPT,
    negative: DEFAULT_NEGATIVE,
    width: 1024,
    height: 1024,
    steps: 10,
    seed: null,
    workflow: "reference",
    server: DEFAULT_SERVER,
    url: null,
    token: undefined,
    maxDim: 1280,
    quality: 90,
    json: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    const value = argv[i + 1];
    switch (key) {
      case "--init": s.init = value; i++; break;
      case "--ref":
      case "--reference": s.references.push(value); i++; break;
      case "--output": s.output = value; i++; break;
      case "--prompt": s.prompt = value; i++; break;
      case "--negative": s.negative = value; i++; break;
      case "--width": s.width = Number(value); i++; break;
      case "--height": s.height = Number(value); i++; break;
      case "--steps": s.steps = Number(value); i++; break;
      case "--seed": s.seed = Number(value); i++; break;
      case "--workflow":
        if (value !== "reference" && value !== "edit") {
          throw new Error('--workflow must be "reference" or "edit"');
        }
        s.workflow = value; i++; break;
      case "--server": s.server = value; i++; break;
      case "--url": s.url = value; i++; break;
      case "--token": s.token = value; i++; break;
      case "--max-dim": s.maxDim = Number(value); i++; break;
      case "--quality": s.quality = Number(value); i++; break;
      case "--json": s.json = true; break;
      case "-h":
      case "--help": console.log(HELP); process.exit(0); break;
      default:
        throw new Error(`Unknown argument: ${key} (use --help)`);
    }
  }
  if (!s.prompt.trim()) throw new Error("Missing --prompt TEXT (use --help)");
  if (s.init === null && s.references.length > 0) {
    throw new Error("--ref requires --init (text-to-image takes prompt only)");
  }
  if (s.init === null && s.workflow !== "reference") {
    throw new Error("--workflow requires --init");
  }
  for (const [name, n] of [["--width", s.width], ["--height", s.height], ["--steps", s.steps]] as const) {
    if (!Number.isFinite(n) || n <= 0) throw new Error(`${name} must be a positive number`);
  }
  if (s.width % 16 !== 0 || s.height % 16 !== 0) {
    throw new Error("--width and --height must be multiples of 16");
  }
  if (s.seed !== null && (!Number.isFinite(s.seed) || s.seed < 0)) {
    throw new Error("--seed must be a non-negative integer");
  }
  return s;
}

async function resolveToken(explicit?: string): Promise<string> {
  if (explicit) return explicit;
  if (process.env.REMOTE_UNSLOTH_API_KEY) return process.env.REMOTE_UNSLOTH_API_KEY;

  const zshrc = await readFile(join(homedir(), ".zshrc"), "utf8");
  const match = zshrc.match(
    /^\s*export\s+REMOTE_UNSLOTH_API_KEY=["']?([^"'\s#]+)/m
  );
  if (!match) {
    throw new Error("REMOTE_UNSLOTH_API_KEY is not set and was not found in ~/.zshrc");
  }
  return match[1];
}

async function* sseEvents(res: Response): AsyncGenerator<string> {
  if (!res.body) return;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const drain = function* (final: boolean): Generator<string> {
    for (; ;) {
      const sep = /\r?\n\r?\n/.exec(buffer);
      if (!sep) {
        if (!final) return;
        const rest = buffer;
        buffer = "";
        if (!rest.trim()) return;
        const data = dataOf(rest);
        if (data.length) yield data;
        return;
      }
      const raw = buffer.slice(0, sep.index);
      buffer = buffer.slice(sep.index + sep[0].length);
      const data = dataOf(raw);
      if (data.length) yield data;
    }
  };

  for (; ;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    yield* drain(false);
  }
  yield* drain(true);
}

function dataOf(rawEvent: string): string {
  return rawEvent
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).replace(/^ /, ""))
    .join("\n");
}

const decileLine = (fraction: number, detail: string) =>
  `[${String(Math.min(100, Math.floor(fraction * 10) * 10)).padStart(3)}%] ${detail}`;

class McpClient {
  private sessionId: string | null = null;
  private readonly url: string;
  private readonly token: string;

  constructor(url: string, token: string) {
    this.url = url;
    this.token = token;
  }

  private headers(): Record<string, string> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.token}`,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2025-06-18",
    };
    if (this.sessionId) headers["Mcp-Session-Id"] = this.sessionId;
    return headers;
  }

  async request(
    method: string,
    params?: Json,
    id?: number,
    onProgress?: (progress: number, total?: number, message?: string) => void
  ): Promise<Json | null> {
    const payload: Json = { jsonrpc: "2.0", method };
    if (id !== undefined) payload.id = id;
    if (params !== undefined) payload.params = params;

    const res = await fetch(this.url, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(45 * 60_000),
    });

    const session = res.headers.get("mcp-session-id");
    if (session) this.sessionId = session;

    if (!res.ok) {
      const body = (await res.text()).slice(0, 500);
      throw new Error(`MCP ${method} failed: HTTP ${res.status} ${body}`);
    }

    const contentType = res.headers.get("content-type") ?? "";
    if (!contentType.includes("text/event-stream")) {
      const text = await res.text();
      return text.trim() ? (JSON.parse(text) as Json) : null;
    }

    let final: Json | null = null;
    for await (const data of sseEvents(res)) {
      let message: Json;
      try {
        message = JSON.parse(data) as Json;
      } catch {
        continue;
      }
      if (id !== undefined && message.id === id) {
        final = message;
      } else if (message.method === "notifications/progress") {
        const p = (message.params ?? {}) as {
          progress?: number;
          total?: number;
          message?: string;
        };
        if (typeof p.progress === "number") {
          onProgress?.(p.progress, p.total, p.message);
        }
      }
    }
    return final;
  }

  async initialize(): Promise<void> {
    const res = await this.request(
      "initialize",
      {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "unsloth-execution-code", version: "1.0.0" },
      },
      1
    );
    if (!res?.result) throw new Error(`initialize failed: ${JSON.stringify(res)}`);
    await this.request("notifications/initialized");
  }

  async callTool<T = Json>(name: string, args: Json, id: number): Promise<T> {
    let lastDecile = -1;
    const res = await this.request(
      "tools/call",
      { name, arguments: args, _meta: { progressToken: `tool-${id}` } },
      id,
      (progress, total, message) => {
        const fraction = total && total > 0 ? progress / total : progress;
        if (!(fraction >= 0 && fraction <= 1)) return;
        const decile = Math.min(100, Math.floor(fraction * 10) * 10);
        if (decile === lastDecile) return;
        lastDecile = decile;
        console.log(decileLine(fraction, message ?? `generating ${Math.round(fraction * 100)}%`));
      }
    );
    const result = res?.result as
      | { isError?: boolean; content?: Array<{ type: string; text?: string }>; structuredContent?: unknown }
      | undefined;
    if (!result) throw new Error(`No result from tool ${name}: ${JSON.stringify(res)}`);
    if (result.isError) {
      const detail = (result.content ?? [])
        .filter((c) => c.type === "text")
        .map((c) => c.text)
        .join("\n");
      throw new Error(`${name} returned an error: ${detail}`);
    }
    if (result.structuredContent) return result.structuredContent as T;
    const text = (result.content ?? [])
      .filter((c) => c.type === "text")
      .map((c) => c.text ?? "")
      .join("\n");
    return (text ? JSON.parse(text) : result) as T;
  }
}

function mimeFor(path: string): string {
  switch (extname(path).toLowerCase()) {
    case ".png": return "image/png";
    case ".webp": return "image/webp";
    default: return "image/jpeg";
  }
}

/**
 * Return an inline data URL for `path`. If the base64 form is over the
 * per-image budget, downscale to a temp JPEG with `sips` and use that.
 */
async function prepareInline(path: string, maxDim: number, quality: number): Promise<InlineImage> {
  const original = await readFile(path);
  const originalB64 = original.toString("base64");
  if (originalB64.length <= MAX_IMAGE_BASE64) {
    return {
      dataUrl: `data:${mimeFor(path)};base64,${originalB64}`,
      tempPath: null,
      bytes: original.length,
    };
  }

  const tempPath = join(
    tmpdir(),
    `unsloth-inline-${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`
  );
  await execFileAsync("sips", [
    "-Z", String(maxDim),
    "-s", "format", "jpeg",
    "-s", "formatOptions", String(quality),
    path,
    "--out", tempPath,
  ]);

  const compressed = await readFile(tempPath);
  const b64 = compressed.toString("base64");
  if (b64.length > MAX_IMAGE_BASE64) {
    await unlink(tempPath).catch(() => { });
    throw new Error(
      `${path} is still too large after compression (${(b64.length / 1_048_576).toFixed(2)} MiB base64).`
    );
  }
  console.log(
    `  preprocessed ${path} → ${(compressed.length / 1024).toFixed(0)} KiB ` +
    `(was ${(original.length / 1024).toFixed(0)} KiB)`
  );
  return { dataUrl: `data:image/jpeg;base64,${b64}`, tempPath, bytes: compressed.length };
}

function timestampName(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `unsloth-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-` +
    `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.png`;
}

const secs = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

async function main(): Promise<void> {
  const s = parseArgs(process.argv.slice(2));
  const started = performance.now();
  const outputPath = s.output ?? join(process.cwd(), "output", timestampName());
  const token = await resolveToken(s.token);
  const endpoint = s.url ?? `http://${s.server}:${DEFAULT_PORT}${MCP_PATH}`;
  console.log(`Endpoint: ${endpoint}`);
  const client = new McpClient(endpoint, token);
  await client.initialize();

  const status = await client.callTool<{
    image?: { loaded?: boolean; model?: string; generating?: boolean };
  }>("studio_status", {}, 2);
  const imageModel = status.image ?? {};
  if (!imageModel.loaded) {
    throw new Error(
      "No image model is loaded in Unsloth Studio. Load one first, e.g. " +
      'load_model(kind="image", model="unsloth/flux-3-image-klein-GGUF").'
    );
  }
  if (!/flux[-.]?3/i.test(imageModel.model ?? "")) {
    console.warn(`Warning: loaded image model is ${imageModel.model}, not FLUX 3.`);
  } else {
    console.log(`Image model: ${imageModel.model}`);
  }
  if (imageModel.generating) {
    throw new Error('Unsloth Studio is already generating an image; cancel it first (cancel kind="image").');
  }

  const temps: string[] = [];
  try {
    const prepStart = performance.now();
    const textToImage = s.init === null;
    let init: InlineImage | null = null;
    if (s.init !== null) {
      init = await prepareInline(s.init, s.maxDim, s.quality);
      if (init.tempPath) temps.push(init.tempPath);
    }

    const refs: InlineImage[] = [];
    for (const ref of s.references) {
      const prepared = await prepareInline(ref, s.maxDim, s.quality);
      if (prepared.tempPath) temps.push(prepared.tempPath);
      refs.push(prepared);
    }

    const totalBase64 = (init?.dataUrl.length ?? 0) + refs.reduce((n, r) => n + r.dataUrl.length, 0);
    if (totalBase64 > MAX_TOTAL_BASE64) {
      throw new Error(
        `Inline payload is ${(totalBase64 / 1_048_576).toFixed(2)} MiB (limit ~4 MiB). ` +
        `Lower --max-dim or --quality.`
      );
    }
    const preprocessMs = performance.now() - prepStart;

    console.log(
      `Scene: ${s.width}x${s.height}, ${s.steps} steps, ` +
      (textToImage
        ? "text-to-image"
        : `workflow=${s.workflow}, ${refs.length} reference image(s)`) +
      (s.seed !== null ? `, seed=${s.seed}` : "")
    );

    const generateStart = performance.now();
    const args: Json = {
      prompt: s.prompt,
      negative_prompt: s.negative,
      width: s.width,
      height: s.height,
      steps: s.steps,
      return_media: "inline",
    };
    if (s.seed !== null) args.seed = s.seed;
    if (init !== null) {
      args.workflow = s.workflow;
      args.init_image = { data_url: init.dataUrl };
      if (refs.length > 0) {
        args.reference_images = refs.map((r) => ({ data_url: r.dataUrl }));
      }
    }

    const output = await client.callTool<{ images: ImageItem[] }>("generate_image", args, 3);
    const generateMs = performance.now() - generateStart;

    const image = output.images?.[0];
    if (!image) throw new Error(`No image returned: ${JSON.stringify(output)}`);
    console.log(
      `Generated ${image.width ?? "?"}x${image.height ?? "?"} (seed ${image.seed ?? "?"}, id ${image.id})`
    );

    const downloadStart = performance.now();
    const download = image.download_url ?? image.url;
    const res = await fetch(download, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(120_000),
    });
    if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
    const data = new Uint8Array(await res.arrayBuffer());

    const isPng =
      data.length > 8 &&
      data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47;
    if (!isPng) console.warn("Warning: downloaded file is not a PNG (saving anyway).");

    await mkdir(dirname(outputPath), { recursive: true });
    await writeFile(outputPath, data);
    const downloadMs = performance.now() - downloadStart;
    const totalMs = performance.now() - started;

    const timings: Timings = { preprocessMs, generateMs, downloadMs, totalMs };
    console.log(`Saved ${outputPath} (${(data.length / 1_048_576).toFixed(2)} MiB)`);
    console.log(
      `Timing: preprocess ${secs(preprocessMs)} | generate ${secs(generateMs)} | ` +
      `download ${secs(downloadMs)} | total ${secs(totalMs)}`
    );
    if (s.json) {
      console.log(JSON.stringify({ output: outputPath, image, timings }, null, 0));
    }
  } finally {
    await Promise.all(temps.map((p) => unlink(p).catch(() => { })));
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
