#!/usr/bin/env node
/**
 * code — a reusable CLI for Unsloth Studio music generation with
 * MiniMax-Music3, driven over its MCP endpoint.
 *
 * Requires Node >= 23.6 (native TypeScript type stripping) and no npm deps.
 *
 * Examples
 *   # A 30-second song with vocals
 *   ./code.ts --prompt "Upbeat synth pop with a catchy chorus" \
 *     --lyrics "[verse]
 * City lights are calling me
 * [chorus]
 * We dance until the morning" \
 *     --duration 30 --output ./output/city-lights.wav
 *
 *   # Read lyrics from a file and make two takes
 *   ./code.ts --prompt "Warm cinematic holiday pop, bells and strings" \
 *     --lyrics-file ./lyrics.txt --duration 30 --variations 2 \
 *     --output ./output/snowtown-song.wav
 *
 * The token comes from REMOTE_UNSLOTH_API_KEY, falling back to the export
 * line in ~/.zshrc.
 */

import { readFile, stat, mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, extname, join } from "node:path";

const DEFAULT_SERVER = "lok-macbookpro-m4.tail54627f.ts.net";
const DEFAULT_PORT = 8888;
const MCP_PATH = "/mcp/";
const DEFAULT_MODEL = "audio-cpp/MiniMax-Music3-GGUF";
const REQUEST_TIMEOUT_MS = 60 * 60_000;

type Json = Record<string, unknown>;

interface Settings {
  prompt: string;
  lyrics: string | null;
  lyricsFile: string | null;
  instrumental: boolean;
  mode: "song" | "sfx";
  duration: number;
  variations: number;
  seed: number | null;
  steps: number | null;
  guidance: number | null;
  arGuidance: number | null;
  topK: number | null;
  model: string | null;
  output: string | null;
  server: string;
  url: string | null;
  token: string | undefined;
  json: boolean;
}

interface AudioClip {
  id?: string;
  url?: string;
  download_url?: string | null;
  file_url?: string | null;
  duration_s?: number | null;
  seed?: number | null;
}

interface MusicModel {
  id: string;
  display_name?: string;
  audio_options?: Array<{
    name: string;
    default?: number | null;
    min?: number | null;
    max?: number | null;
  }>;
  audio_music?: Array<{
    id: string;
    min_s: number;
    max_s: number;
    default_s: number;
  }>;
}

interface Timings {
  generateMs: number;
  downloadMs: number;
  totalMs: number;
}

const HELP = `code — Unsloth Studio music generation (MiniMax-Music3)

Usage:
  ./code.ts --prompt TEXT [--lyrics TEXT | --lyrics-file PATH] [options]
  ./code.ts --prompt TEXT --instrumental [options]
  ./code.ts --mode sfx --prompt TEXT [options]

Inputs:
  --prompt, --text TEXT   Style / scene description (required)
  --lyrics TEXT           Song lyrics, with [verse] / [chorus] tags
  --lyrics-file PATH      Read lyrics from a UTF-8 text file
  --instrumental          No vocals (MiniMax-Music3 refuses this; it always sings)
  --mode MODE             "song" (default); "sfx" needs a model that supports it

Output / sampling:
  --output PATH           WAV path or existing directory
                          (default: ./output/minimax-<timestamp>.wav)
  --duration N            Length in seconds (song: 5–240, default 30)
  --variations N          Number of takes, 1–4 (default 1; MiniMax-Music3: 1)
  --seed N                Fixed seed for reproducible takes
  --steps N               Flow-matching Euler steps (default 30)
  --guidance N            Transformer CFG scale (default 1.7)
  --ar-guidance N         Autoregressive CFG scale (default 1.5)
  --top-k N               Sampling top-k (default 50)
  --model ID              Music model for Studio to switch to
                          (default: the loaded model)

Transport:
  --server HOST           Unsloth Studio host (default ${DEFAULT_SERVER})
  --url URL               Full MCP endpoint; overrides --server
  --token KEY             API key (default $REMOTE_UNSLOTH_API_KEY or ~/.zshrc)
  --json                  Print the result and timings as one JSON object
  -h, --help              Show this help

The loaded model must be music-capable, e.g.
${DEFAULT_MODEL}. Clips are saved as WAV to the Unsloth Studio Audio history
and downloaded to --output.

MiniMax-Music3 always sings: song mode requires --lyrics, and --instrumental
is refused by that model.
`;

function parseArgs(argv: string[]): Settings {
  const s: Settings = {
    prompt: "",
    lyrics: null,
    lyricsFile: null,
    instrumental: false,
    mode: "song",
    duration: 30,
    variations: 1,
    seed: null,
    steps: null,
    guidance: null,
    arGuidance: null,
    topK: null,
    model: null,
    output: null,
    server: DEFAULT_SERVER,
    url: null,
    token: undefined,
    json: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    const value = argv[i + 1];
    switch (key) {
      case "--prompt":
      case "--text": s.prompt = value; i++; break;
      case "--lyrics": s.lyrics = value; i++; break;
      case "--lyrics-file": s.lyricsFile = value; i++; break;
      case "--instrumental": s.instrumental = true; break;
      case "--mode":
        if (value !== "song" && value !== "sfx") {
          throw new Error('--mode must be "song" or "sfx"');
        }
        s.mode = value; i++; break;
      case "--output": s.output = value; i++; break;
      case "--duration": s.duration = Number(value); i++; break;
      case "--variations": s.variations = Number(value); i++; break;
      case "--seed": s.seed = Number(value); i++; break;
      case "--steps": s.steps = Number(value); i++; break;
      case "--guidance": s.guidance = Number(value); i++; break;
      case "--ar-guidance": s.arGuidance = Number(value); i++; break;
      case "--top-k": s.topK = Number(value); i++; break;
      case "--model": s.model = value; i++; break;
      case "--server": s.server = value; i++; break;
      case "--url": s.url = value; i++; break;
      case "--token": s.token = value; i++; break;
      case "--json": s.json = true; break;
      case "-h":
      case "--help": console.log(HELP); process.exit(0); break;
      default:
        throw new Error(`Unknown argument: ${key} (use --help)`);
    }
  }
  if (!s.prompt.trim()) throw new Error("Missing --prompt TEXT (use --help)");
  if (s.lyrics !== null && s.lyricsFile !== null) {
    throw new Error("Pass --lyrics or --lyrics-file, not both");
  }
  if (!Number.isFinite(s.duration) || s.duration <= 0) {
    throw new Error("--duration must be a positive number of seconds");
  }
  if (!Number.isInteger(s.variations) || s.variations < 1 || s.variations > 4) {
    throw new Error("--variations must be an integer from 1 to 4");
  }
  if (s.seed !== null && (!Number.isInteger(s.seed) || s.seed < 0 || s.seed > 2_147_483_647)) {
    throw new Error("--seed must be an integer between 0 and 2147483647");
  }
  if (s.steps !== null && (!Number.isInteger(s.steps) || s.steps < 1)) {
    throw new Error("--steps must be a positive integer");
  }
  if (s.guidance !== null && (!Number.isFinite(s.guidance) || s.guidance < 0)) {
    throw new Error("--guidance must be a non-negative number");
  }
  if (s.arGuidance !== null && (!Number.isFinite(s.arGuidance) || s.arGuidance < 0)) {
    throw new Error("--ar-guidance must be a non-negative number");
  }
  if (s.topK !== null && (!Number.isInteger(s.topK) || s.topK < 1)) {
    throw new Error("--top-k must be a positive integer");
  }
  return s;
}

async function resolveToken(explicit?: string): Promise<string> {
  if (explicit) return explicit;
  if (process.env.REMOTE_UNSLOTH_API_KEY) return process.env.REMOTE_UNSLOTH_API_KEY;

  let zshrc: string;
  try {
    zshrc = await readFile(join(homedir(), ".zshrc"), "utf8");
  } catch {
    throw new Error("REMOTE_UNSLOTH_API_KEY is not set and ~/.zshrc could not be read");
  }
  const match = zshrc.match(/^\s*export\s+REMOTE_UNSLOTH_API_KEY=["']?([^"'\s#]+)/m);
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
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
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
        clientInfo: { name: "unsloth-music-code", version: "1.0.0" },
      },
      1
    );
    if (!res?.result) throw new Error(`initialize failed: ${JSON.stringify(res)}`);
    await this.request("notifications/initialized");
  }

  async callTool<T = Json>(
    name: string,
    args: Json,
    id: number,
    showProgress = true
  ): Promise<T> {
    let lastDecile = -1;
    const onProgress = showProgress
      ? (progress: number, total?: number, message?: string) => {
        const fraction = total && total > 0 ? progress / total : progress;
        if (!(fraction >= 0 && fraction <= 1)) return;
        const decile = Math.min(100, Math.floor(fraction * 10) * 10);
        if (decile === lastDecile) return;
        lastDecile = decile;
        console.log(decileLine(fraction, message ?? `working ${Math.round(fraction * 100)}%`));
      }
      : undefined;
    const res = await this.request(
      "tools/call",
      { name, arguments: args, _meta: { progressToken: `tool-${id}` } },
      id,
      onProgress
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

function timestampName(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `minimax-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-` +
    `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.wav`;
}

const secs = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

function clipsOf(result: Json): AudioClip[] {
  const raw = result.clips ?? result.audio ?? result.results ?? result.items;
  if (Array.isArray(raw)) return raw as AudioClip[];
  const single = result.clip;
  if (single && typeof single === "object") return [single as AudioClip];
  return [];
}

function clipUrlOf(clip: AudioClip): string | null {
  return clip.download_url ?? clip.url ?? clip.file_url ?? null;
}

/** Turn a user path into the final list of WAV paths (one per clip). */
async function outputPaths(base: string, count: number): Promise<string[]> {
  let target = base;
  const existing = await stat(target).catch(() => null);
  if (target.endsWith("/") || existing?.isDirectory()) {
    target = join(target, timestampName());
  }
  const ext = extname(target);
  if (ext.toLowerCase() !== ".wav") {
    if (ext) console.warn(`Warning: music clips are WAV; writing ${target.slice(0, -ext.length)}.wav`);
    target = ext ? `${target.slice(0, -ext.length)}.wav` : `${target}.wav`;
  }
  if (count <= 1) return [target];
  const stem = target.slice(0, -4);
  return Array.from({ length: count }, (_, i) => `${stem}-${i + 1}.wav`);
}

function makeCancelId(): string {
  return `music-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

async function main(): Promise<void> {
  const s = parseArgs(process.argv.slice(2));
  const started = performance.now();
  const token = await resolveToken(s.token);
  const endpoint = s.url ?? `http://${s.server}:${DEFAULT_PORT}${MCP_PATH}`;
  console.log(`Endpoint: ${endpoint}`);
  const client = new McpClient(endpoint, token);
  await client.initialize();

  const status = await client.callTool<{
    chat?: { loaded?: MusicModel[] };
  }>("studio_status", {}, 2);

  const loaded = status.chat?.loaded ?? [];
  const musicModel = loaded.find((m) =>
    (m.audio_music ?? []).some((w) => w.id === s.mode)
  );
  if (!musicModel) {
    throw new Error(
      `No ${s.mode}-capable audio model is loaded in Unsloth Studio. Load one first, e.g. ` +
      `load_model(kind="audio", model="${s.model ?? DEFAULT_MODEL}").`
    );
  }
  console.log(`Music model: ${musicModel.id}`);
  if (s.model !== null && s.model !== musicModel.id) {
    console.log(`Requested model: ${s.model} (Studio may switch when model switching is on)`);
  } else if (!/minimax[-_]?music/i.test(musicModel.id)) {
    console.warn(`Warning: loaded audio model is ${musicModel.id}, not MiniMax-Music3.`);
  }

  const range = (musicModel.audio_music ?? []).find((w) => w.id === s.mode);
  if (range) {
    if (s.duration < range.min_s || s.duration > range.max_s) {
      throw new Error(
        `--duration ${s.duration}s is outside this model's ${s.mode} range ` +
        `(${range.min_s}–${range.max_s}s).`
      );
    }
  }

  let lyrics = s.lyrics;
  if (s.lyricsFile !== null) {
    try {
      lyrics = await readFile(s.lyricsFile, "utf8");
    } catch {
      throw new Error(`Could not read --lyrics-file ${s.lyricsFile}`);
    }
  }
  const instrumental = s.instrumental;
  const alwaysSings = /minimax[-_]?music/i.test(musicModel.id);
  if (alwaysSings && s.variations > 1) {
    throw new Error(`${musicModel.id} makes one take at a time; set --variations 1.`);
  }
  if (s.mode === "song") {
    if (instrumental) {
      if (alwaysSings) {
        throw new Error(
          `${musicModel.id} always sings; drop --instrumental and add --lyrics.`
        );
      }
    } else if (!lyrics?.trim()) {
      throw new Error(
        `Song mode needs --lyrics${alwaysSings ? ` (${musicModel.id} always sings)` : ""}. ` +
        `Add --lyrics "[verse] …" or --lyrics-file PATH.`
      );
    }
  }
  if (s.mode === "sfx" && lyrics?.trim()) {
    console.warn("Warning: --lyrics is ignored in sfx mode.");
    lyrics = null;
  }

  const options: Json = {};
  if (s.steps !== null) options.num_inference_steps = s.steps;
  if (s.guidance !== null) options.guidance_scale = s.guidance;
  if (s.arGuidance !== null) options.ar_guidance_scale = s.arGuidance;
  if (s.topK !== null) options.top_k = s.topK;

  const cancelId = makeCancelId();
  let interrupted = false;
  const onSigint = () => {
    if (interrupted) process.exit(130);
    interrupted = true;
    console.error("\nCancelling music run…");
    const bail = setTimeout(() => process.exit(130), 5000);
    bail.unref();
    client
      .callTool("cancel", { kind: "audio", id: cancelId }, 9001)
      .catch(() => { })
      .finally(() => process.exit(130));
  };
  process.on("SIGINT", onSigint);

  try {
    console.log(
      `Generating ${s.mode}: ${s.duration}s, ${s.variations} take(s)` +
      (instrumental ? ", instrumental" : ", with lyrics") +
      (s.seed !== null ? `, seed=${s.seed}` : "")
    );

    const args: Json = {
      workflow: "music",
      mode: s.mode,
      text: s.prompt,
      duration_s: s.duration,
      variations: s.variations,
      return_media: "link",
      cancel_id: cancelId,
    };
    if (lyrics?.trim() && !instrumental) args.lyrics = lyrics;
    if (instrumental) args.instrumental = true;
    if (s.seed !== null) args.seed = s.seed;
    if (s.model !== null) args.model = s.model;
    if (Object.keys(options).length > 0) args.options = options;

    const generateStart = performance.now();
    const result = await client.callTool<Json>("generate_audio", args, 3);
    const generateMs = performance.now() - generateStart;
    process.off("SIGINT", onSigint);

    const clips = clipsOf(result);
    if (clips.length === 0) {
      throw new Error(`No clips returned: ${JSON.stringify(result)}`);
    }
    for (const clip of clips) {
      if (!clipUrlOf(clip)) {
        throw new Error(`A clip has no download URL: ${JSON.stringify(clip)}`);
      }
    }

    const paths = await outputPaths(
      s.output ?? join(process.cwd(), "output", timestampName()),
      clips.length
    );
    const origin = new URL(endpoint).origin;
    const downloadStart = performance.now();
    const saved: Array<{ output: string; clip: AudioClip }> = [];

    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i];
      const rawUrl = clipUrlOf(clip) as string;
      const downloadUrl = /^https?:\/\//i.test(rawUrl)
        ? rawUrl
        : new URL(rawUrl, origin).toString();
      const res = await fetch(downloadUrl, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(30 * 60_000),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(`Download failed: HTTP ${res.status} ${body.slice(0, 300)}`);
      }
      const data = new Uint8Array(await res.arrayBuffer());
      const contentType = res.headers.get("content-type") ?? "";
      if (contentType && !/audio|octet-stream/.test(contentType)) {
        console.warn(`Warning: downloaded file has Content-Type ${contentType} (saving anyway).`);
      }
      const path = paths[i];
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, data);
      saved.push({ output: path, clip });
      const duration = clip.duration_s ? `, ${clip.duration_s}s` : "";
      const seed = clip.seed ?? s.seed;
      console.log(
        `Saved ${path} (${(data.length / 1_048_576).toFixed(2)} MiB` +
        `${duration}${seed !== null && seed !== undefined ? `, seed ${seed}` : ""})`
      );
    }
    const downloadMs = performance.now() - downloadStart;
    const totalMs = performance.now() - started;

    const timings: Timings = { generateMs, downloadMs, totalMs };
    const group = result.group_id ?? null;
    if (group) console.log(`Group: ${group}`);
    console.log(
      `Timing: generate ${secs(generateMs)} | download ${secs(downloadMs)} | ` +
      `total ${secs(totalMs)}`
    );
    if (s.json) {
      console.log(
        JSON.stringify(
          {
            outputs: saved.map((x) => x.output),
            clips: saved.map((x) => x.clip),
            group_id: group,
            cancel_id: result.cancel_id ?? cancelId,
            timings,
          },
          null,
          0
        )
      );
    }
  } finally {
    process.off("SIGINT", onSigint);
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  const cause =
    error instanceof Error && error.cause instanceof Error
      ? ` (${error.cause.message})`
      : "";
  console.error(`${message}${cause}`);
  process.exit(1);
});
