#!/usr/bin/env node
/**
 * code — a reusable CLI for Unsloth Studio reference-to-video generation with
 * MiniMax-H3 in References mode (ref2va / R2VA), driven over its MCP endpoint.
 *
 * Requires Node >= 23.6 (native TypeScript type stripping) and no npm deps.
 *
 * Examples
 *   # Reference image -> video (character from a picture)
 *   ./code.ts --ref ./inputs/hero.png \
 *     --prompt "summary: [reference generation] Create a 5.2-second video ... <Picture 1> ..." \
 *     --output ./output/hero.mp4
 *
 *   # Character + scene + voice reference
 *   ./code.ts --ref ./inputs/hero.png --ref ./inputs/bridge.png --audio ./inputs/voice.wav \
 *     --prompt "<Picture 1> ... <Picture 2> ... <Audio 1> ..." \
 *     --size 864x480 --steps 20 --frames 124 --output ./output/scene.mp4
 *
 * The token comes from REMOTE_UNSLOTH_API_KEY, falling back to the export
 * line in ~/.zshrc. Inputs are sent inline; oversized images are downscaled
 * to a temporary JPEG with macOS `sips` to stay under the 4 MiB MCP limit.
 */

import { execFile } from "node:child_process";
import { readFile, mkdir, unlink, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, extname, join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const DEFAULT_SERVER = "lok-macbookpro-m4.tail54627f.ts.net";
const DEFAULT_PORT = 8888;
const MCP_PATH = "/mcp/";
const MAX_TOTAL_BASE64 = 3_900_000;
const MAX_IMAGE_BASE64 = 1_800_000;
const DEFAULT_MODEL = "unsloth/MiniMax-H3-GGUF";
const H3_TASK = "ref2va";

// MiniMax-H3 trained sizes are multiples of 16.
const SIZE_MULTIPLE = 16;

// MiniMax-H3 reference clip grid: 124–345 frames in 17-frame steps at 24 fps
// (5.2 s to 14.4 s).
const H3_FPS = 24;
const H3_MIN_FRAMES = 124;
const H3_MAX_FRAMES = 345;
const H3_FRAME_STEP = 17;
const H3_FRAME_GRID: number[] = [];
for (let f = H3_MIN_FRAMES; f <= H3_MAX_FRAMES; f += H3_FRAME_STEP) H3_FRAME_GRID.push(f);

// MiniMax-H3 references mode accepts up to 9 pictures and up to 3 audios.
const MAX_REFS = 9;
const MAX_AUDIOS = 3;

type Json = Record<string, unknown>;

interface Settings {
  prompt: string;
  negative: string | null;
  references: string[];
  audios: string[];
  output: string | null;
  width: number;
  height: number;
  seconds: number | null;
  frames: number | null;
  fps: number | null;
  steps: number;
  guidance: number | null;
  seed: number | null;
  model: string | null;
  load: boolean;
  dryRun: boolean;
  server: string;
  url: string | null;
  token: string | undefined;
  maxDim: number;
  quality: number;
  json: boolean;
}

interface VideoItem {
  id?: string;
  url?: string;
  download_url?: string | null;
  file_url?: string | null;
  mp4_url?: string | null;
  width?: number | null;
  height?: number | null;
  duration_s?: number | null;
  fps?: number | null;
  seed?: number | null;
}

interface Job {
  id?: string | null;
  status?: string | null;
  progress_percent?: number | null;
  poll_after_s?: number | null;
  queue_position?: number | null;
  eta_s?: number | null;
  error?: string | null;
  error_code?: string | null;
  seed?: number | null;
  video?: VideoItem | null;
  job?: { id?: string | null; status?: string | null } | null;
}

interface Timings {
  preprocessMs: number;
  submitMs: number;
  renderMs: number;
  downloadMs: number;
  totalMs: number;
}

interface InlineImage {
  dataUrl: string;
  tempPath: string | null;
  bytes: number;
}

interface InlineAudio {
  base64: string;
  filename: string;
  bytes: number;
}

const HELP = `code — Unsloth Studio reference-to-video with MiniMax-H3 (References mode, ref2va)

Usage:
  ./code.ts --ref PATH --prompt TEXT [options]                      # reference image -> video
  ./code.ts --ref A --ref B --audio VOICE.wav --prompt TEXT ...     # character + scene + voice

Inputs:
  --prompt TEXT          What happens in the clip (required). Name each reference by its
                         tag: <Picture 1>, <Picture 2>, ... and <Audio 1>, ...
  --ref, --reference PATH   Reference picture; repeatable (up to ${MAX_REFS}). Aliases: --picture, --image
  --audio, --ref-audio PATH Reference audio (WAV or MP3, voice or score); repeatable
                         (up to ${MAX_AUDIOS}). Needs at least one --ref.

Output / sampling:
  --output PATH          MP4 path (default: ./output/h3-<timestamp>.mp4)
  --size WxH             e.g. 864x480, 768x1344; overrides --width/--height
  --width N              Width in px, multiple of ${SIZE_MULTIPLE} (default 864)
  --height N             Height in px, multiple of ${SIZE_MULTIPLE} (default 480)
  --seconds N            Clip length in seconds; snapped to the H3 grid (5.2–14.4)
  --frames N             Frame count instead of --seconds (default ${H3_MIN_FRAMES}; grid 124 + 17n)
  --fps N                Playback frame rate (default: model's, ${H3_FPS})
  --steps N              Denoising steps (default 20)
  --guidance N           Guidance scale (default: model's; H3 is guidance-distilled)
  --seed N               Fixed seed for reproducible runs (-1 = random)
  --negative TEXT        Negative prompt
  --model ID             Video model for Unsloth Studio to switch to (default: loaded)
  --load                 Load ${DEFAULT_MODEL} in References mode first if needed

Transport / testing:
  --server HOST          Unsloth Studio host (default ${DEFAULT_SERVER})
  --url URL              Full MCP endpoint; overrides --server
  --token KEY            API key (default $REMOTE_UNSLOTH_API_KEY or ~/.zshrc)
  --max-dim N            Downscale long side for inline image payloads (default 1280)
  --quality N            JPEG quality for downscaled payloads (default 90)
  --dry-run              Validate inputs and print the request without rendering
  --json                 Print the result and timings as one JSON object
  -h, --help             Show this help

MiniMax-H3 references mode (ref2va) generates video with native 32 kHz stereo audio.
Clips are 24 fps, 124–345 frames in 17-frame steps (5.2–14.4 s). Recommended
settings: 20 steps, 864x480 to start (trained presets: 1344x768, 1536x672,
1024x768, 1024x1024, 768x1024, 768x1344, 960x544, 544x960, 864x480, 480x864).
First/last frames belong to the separate Text and Frames mode (fl2va) and cannot
be combined with references; use the video-ltx2.5 skill for first-frame animation.
`;

function parseSize(text: string): { width: number; height: number } {
  const match = /^(\d+)x(\d+)$/i.exec(text.trim());
  if (!match) throw new Error("--size must look like WIDTHxHEIGHT, e.g. 864x480");
  return { width: Number(match[1]), height: Number(match[2]) };
}

function snapSecondsToFrames(seconds: number): number {
  const wanted = seconds * H3_FPS;
  let best = H3_FRAME_GRID[0];
  for (const frames of H3_FRAME_GRID) {
    if (Math.abs(frames - wanted) < Math.abs(best - wanted)) best = frames;
  }
  return best;
}

function tagIndexes(prompt: string, kind: string): Set<number> {
  const found = new Set<number>();
  const re = new RegExp(`<${kind}\\s+(\\d+)>`, "gi");
  for (const match of prompt.matchAll(re)) found.add(Number(match[1]));
  return found;
}

function checkPromptTags(prompt: string, refCount: number, audioCount: number): void {
  const pictures = tagIndexes(prompt, "Picture");
  if (refCount > 0) {
    if (pictures.size === 0) {
      console.warn(
        "Warning: prompt never mentions <Picture 1>. MiniMax-H3 only binds a reference " +
        "when the prompt names its tag; the pictures may be ignored."
      );
    }
    for (let i = 1; i <= refCount; i++) {
      if (!pictures.has(i)) {
        console.warn(`Warning: prompt does not mention <Picture ${i}>; that reference may be ignored.`);
      }
    }
    for (const i of pictures) {
      if (i < 1 || i > refCount) {
        console.warn(`Warning: prompt mentions <Picture ${i}> but only ${refCount} reference picture(s) were passed.`);
      }
    }
  }
  const audios = tagIndexes(prompt, "Audio");
  if (audioCount > 0) {
    if (audios.size === 0) {
      console.warn(
        "Warning: prompt never mentions <Audio 1>. MiniMax-H3 only binds a reference " +
        "when the prompt names its tag; the audio may be ignored."
      );
    }
    for (let i = 1; i <= audioCount; i++) {
      if (!audios.has(i)) {
        console.warn(`Warning: prompt does not mention <Audio ${i}>; that reference may be ignored.`);
      }
    }
    for (const i of audios) {
      if (i < 1 || i > audioCount) {
        console.warn(`Warning: prompt mentions <Audio ${i}> but only ${audioCount} reference audio(s) were passed.`);
      }
    }
  }
  if (/<Video\s+\d+>/i.test(prompt)) {
    console.warn(
      "Warning: reference videos are not available through Unsloth Studio's generate_video; " +
      "<Video N> tags have no input to bind to."
    );
  }
}

function parseArgs(argv: string[]): Settings {
  const s: Settings = {
    prompt: "",
    negative: null,
    references: [],
    audios: [],
    output: null,
    width: 864,
    height: 480,
    seconds: null,
    frames: H3_MIN_FRAMES,
    fps: null,
    steps: 20,
    guidance: null,
    seed: null,
    model: null,
    load: false,
    dryRun: false,
    server: DEFAULT_SERVER,
    url: null,
    token: undefined,
    maxDim: 1280,
    quality: 90,
    json: false,
  };
  let size: { width: number; height: number } | null = null;
  let secondsSet = false;
  let framesSet = false;
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    const value = argv[i + 1];
    switch (key) {
      case "--prompt": s.prompt = value; i++; break;
      case "--negative": s.negative = value; i++; break;
      case "--ref":
      case "--reference":
      case "--picture":
      case "--image": s.references.push(value); i++; break;
      case "--audio":
      case "--ref-audio":
      case "--reference-audio": s.audios.push(value); i++; break;
      case "--output": s.output = value; i++; break;
      case "--size": size = parseSize(value); i++; break;
      case "--width": s.width = Number(value); i++; break;
      case "--height": s.height = Number(value); i++; break;
      case "--seconds": s.seconds = Number(value); secondsSet = true; i++; break;
      case "--frames": s.frames = Number(value); framesSet = true; i++; break;
      case "--fps": s.fps = Number(value); i++; break;
      case "--steps": s.steps = Number(value); i++; break;
      case "--guidance": s.guidance = Number(value); i++; break;
      case "--seed": s.seed = Number(value); i++; break;
      case "--model": s.model = value; i++; break;
      case "--load": s.load = true; break;
      case "--dry-run": s.dryRun = true; break;
      case "--server": s.server = value; i++; break;
      case "--url": s.url = value; i++; break;
      case "--token": s.token = value; i++; break;
      case "--max-dim": s.maxDim = Number(value); i++; break;
      case "--quality": s.quality = Number(value); i++; break;
      case "--json": s.json = true; break;
      case "--first-frame":
      case "--last-frame":
      case "--init":
      case "--end":
        throw new Error(
          `MiniMax-H3 references mode (ref2va) does not take ${key}. ` +
          `Pass reference pictures with --ref; first/last frames belong to the ` +
          `separate Text and Frames mode (fl2va) and cannot be mixed with references.`
        );
      case "-h":
      case "--help": console.log(HELP); process.exit(0); break;
      default:
        throw new Error(`Unknown argument: ${key} (use --help)`);
    }
  }
  if (size !== null) {
    s.width = size.width;
    s.height = size.height;
  }
  if (!s.prompt.trim()) throw new Error("Missing --prompt TEXT (use --help)");
  if (secondsSet && framesSet) {
    throw new Error("Pass --seconds or --frames, not both");
  }
  if (s.references.length === 0) {
    throw new Error(
      "Missing --ref PATH: MiniMax-H3 references mode needs at least one reference picture. " +
      "For text-to-video or first-frame animation use the video-ltx2.5 skill."
    );
  }
  if (s.references.length > MAX_REFS) {
    throw new Error(`At most ${MAX_REFS} reference pictures are supported (got ${s.references.length})`);
  }
  if (s.audios.length > MAX_AUDIOS) {
    throw new Error(`At most ${MAX_AUDIOS} reference audios are supported (got ${s.audios.length})`);
  }
  if (s.audios.length > 0 && s.references.length === 0) {
    throw new Error("Reference audio needs at least one reference picture (--ref)");
  }
  for (const [name, n] of [
    ["--width", s.width],
    ["--height", s.height],
    ["--steps", s.steps],
    ["--max-dim", s.maxDim],
  ] as const) {
    if (!Number.isInteger(n) || n <= 0) throw new Error(`${name} must be a positive integer`);
  }
  if (!Number.isInteger(s.quality) || s.quality < 1 || s.quality > 100) {
    throw new Error("--quality must be an integer between 1 and 100");
  }
  if (s.width % SIZE_MULTIPLE !== 0 || s.height % SIZE_MULTIPLE !== 0) {
    throw new Error(
      `--width and --height must be multiples of ${SIZE_MULTIPLE} for MiniMax-H3 ` +
      `(e.g. 864x480, 1344x768, 768x1344)`
    );
  }
  if (secondsSet) {
    if (s.seconds === null || !Number.isFinite(s.seconds) || s.seconds <= 0) {
      throw new Error("--seconds must be a positive number");
    }
    const snapped = snapSecondsToFrames(s.seconds);
    if (s.seconds < H3_MIN_FRAMES / H3_FPS - 0.05 || s.seconds > H3_MAX_FRAMES / H3_FPS + 0.05) {
      console.warn(
        `Warning: MiniMax-H3 clips are 5.2–14.4 s; snapping ${s.seconds}s to ` +
        `${snapped} frames (${(snapped / H3_FPS).toFixed(2)}s).`
      );
    } else if (snapped !== s.seconds * H3_FPS) {
      console.log(
        `Note: H3 durations follow 17-frame steps at ${H3_FPS} fps; ` +
        `${s.seconds}s → ${snapped} frames (${(snapped / H3_FPS).toFixed(2)}s).`
      );
    }
    s.frames = snapped;
  } else {
    if (s.frames === null || !Number.isInteger(s.frames) || s.frames < 1 || s.frames > 1024) {
      throw new Error("--frames must be an integer between 1 and 1024");
    }
    if (s.frames < H3_MIN_FRAMES || s.frames > H3_MAX_FRAMES) {
      throw new Error(
        `--frames must be between ${H3_MIN_FRAMES} and ${H3_MAX_FRAMES} for MiniMax-H3 ` +
        `(5.2–14.4 s at ${H3_FPS} fps)`
      );
    }
    if ((s.frames - H3_MIN_FRAMES) % H3_FRAME_STEP !== 0) {
      console.warn(
        `Warning: MiniMax-H3 frame counts follow ${H3_MIN_FRAMES} + ${H3_FRAME_STEP}n ` +
        `(124, 141, ..., 345); ${s.frames} may be snapped.`
      );
    }
  }
  if (s.fps !== null && (!Number.isInteger(s.fps) || s.fps < 1 || s.fps > 120)) {
    throw new Error("--fps must be an integer between 1 and 120");
  }
  if (s.guidance !== null && (!Number.isFinite(s.guidance) || s.guidance < 0 || s.guidance > 20)) {
    throw new Error("--guidance must be between 0 and 20");
  }
  if (s.steps < 1) throw new Error("--steps must be between 1 and 100");
  if (s.steps > 100) throw new Error("--steps must be at most 100");
  if (s.seed !== null && (!Number.isInteger(s.seed) || s.seed < -1)) {
    throw new Error("--seed must be an integer (-1 for random)");
  }
  checkPromptTags(s.prompt, s.references.length, s.audios.length);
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
  const match =
    zshrc.match(/^\s*export\s+REMOTE_UNSLOTH_API_KEY=["']?([^"'\s#]+)/m) ??
    // Some shells export the key under a variable whose name itself contains
    // "unsloth" (e.g. `export sk-unsloth-…="sk-unsloth-…"`); take its value.
    zshrc.match(/^\s*export\s+\S*unsloth\S*=["']?([^"'\s#]+)/im);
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
      signal: AbortSignal.timeout(15 * 60_000),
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
        clientInfo: { name: "unsloth-video-h3-r2va-code", version: "1.0.0" },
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
    `unsloth-h3-inline-${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`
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

/**
 * Read a reference audio as base64. MiniMax-H3 takes WAV or MP3 reference
 * audio; other containers must be converted first.
 */
async function prepareAudio(path: string): Promise<InlineAudio> {
  const ext = extname(path).toLowerCase();
  if (ext !== ".wav" && ext !== ".mp3") {
    throw new Error(
      `Reference audio ${path} must be WAV or MP3 (got ${ext || "no extension"}). ` +
      `Convert it first, e.g. ffmpeg -i "${path}" -ar 32000 -ac 2 "${path}.wav"`
    );
  }
  const data = await readFile(path);
  return {
    base64: data.toString("base64"),
    filename: basename(path),
    bytes: data.length,
  };
}

function timestampName(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `h3-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-` +
    `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.mp4`;
}

const secs = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function jobIdOf(job: Job): string | null {
  return job.id ?? job.job?.id ?? null;
}

function videoUrlOf(job: Job): string | null {
  const v = job.video ?? {};
  return v.download_url ?? v.url ?? v.file_url ?? v.mp4_url ?? null;
}

function statusOf(job: Job): string {
  return String(job.status ?? job.job?.status ?? "").toLowerCase();
}

const TERMINAL_OK = new Set(["completed", "complete", "succeeded", "success", "done"]);
const TERMINAL_FAIL = new Set(["failed", "error", "cancelled", "canceled", "stopped"]);

function isTransientNetworkError(error: unknown): boolean {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return /fetch failed|ECONNRESET|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|socket hang up|network|TimeoutError|aborted|HTTP (502|503|504)/i.test(
    message
  );
}

/**
 * Poll a video job, surviving brief MCP/network drops (a render keeps going
 * on the server even when the client loses the connection).
 */
async function pollVideoJob(
  client: McpClient,
  id: string,
  requestId: () => number
): Promise<Job> {
  const maxAttempts = 60;
  for (let attempt = 0; ; attempt++) {
    try {
      return await client.callTool<Job>(
        "get_job",
        { kind: "video", id, wait_s: 30, return_media: "link" },
        requestId(),
        false
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!isTransientNetworkError(error) || attempt >= maxAttempts) {
        throw new Error(
          `Lost contact with Unsloth Studio while polling job ${id}: ${message}. ` +
          `The render may still finish on the server; job id ${id}.`
        );
      }
      const delay = Math.min(15, 4 + attempt);
      console.warn(
        `Connection lost while polling job ${id} ` +
        `(retry ${attempt + 1}/${maxAttempts} in ${delay}s)…`
      );
      await sleep(delay * 1000);
    }
  }
}

/**
 * Load MiniMax-H3 in References mode (h3_task="ref2va") via Unsloth Studio and
 * follow the load job until it settles.
 */
async function loadH3References(
  client: McpClient,
  model: string,
  requestId: () => number
): Promise<void> {
  console.log(`Loading ${model} in References mode (h3_task="${H3_TASK}")…`);
  let res = await client.callTool<Json>(
    "load_model",
    { model, kind: "video", h3_task: H3_TASK, wait_s: 240 },
    requestId(),
    false
  );
  const idOf = (r: Json): string | null => {
    if (typeof r.job_id === "string") return r.job_id;
    if (typeof r.id === "string") return r.id;
    const nested = r.job as Json | undefined;
    if (nested && typeof nested.id === "string") return nested.id;
    return null;
  };
  let loadJobId = idOf(res);
  let lastDecile = -1;
  for (let attempt = 0; attempt < 120; attempt++) {
    const nested = (res.job ?? {}) as Json;
    const status = String(res.status ?? nested.status ?? "").toLowerCase();
    if (res.loaded === true || TERMINAL_OK.has(status) || res.load) {
      console.log(`Loaded ${model} (ref2va)`);
      return;
    }
    if (TERMINAL_FAIL.has(status) || res.error) {
      throw new Error(`load_model failed: ${String(res.error ?? status)}`);
    }
    const pct = Number(res.progress_percent ?? nested.progress_percent);
    if (Number.isFinite(pct)) {
      const decile = Math.min(100, Math.floor((pct / 100) * 10) * 10);
      if (decile !== lastDecile) {
        lastDecile = decile;
        console.log(decileLine(pct / 100, `loading model ${Math.round(pct)}%`));
      }
    }
    if (!loadJobId) loadJobId = idOf(res);
    if (!loadJobId) throw new Error(`load_model did not finish: ${JSON.stringify(res).slice(0, 300)}`);
    await sleep(3000);
    try {
      res = await client.callTool<Json>(
        "get_job",
        { kind: "load", id: loadJobId, wait_s: 30 },
        requestId(),
        false
      );
      if (!idOf(res)) res = { ...res, job_id: loadJobId };
    } catch (error) {
      if (!isTransientNetworkError(error)) throw error;
    }
  }
  throw new Error(`Timed out waiting for ${model} to load in References mode.`);
}

async function readStudioStatus(client: McpClient, requestId: () => number): Promise<{
  loaded: boolean;
  model: string;
  generating: boolean;
  references: boolean | undefined;
  size_presets: string[];
  prompt_hint: string | null;
}> {
  const status = await client.callTool<{
    video?: {
      loaded?: boolean;
      model?: string | null;
      generating?: boolean;
      supports_last_frame?: boolean;
      references?: boolean;
      size_presets?: string[];
      prompt_hint?: string | null;
    };
  }>("studio_status", {}, requestId(), false);
  const v = status.video ?? {};
  return {
    loaded: v.loaded === true,
    model: String(v.model ?? ""),
    generating: v.generating === true,
    references: v.references,
    size_presets: v.size_presets ?? [],
    prompt_hint: v.prompt_hint ?? null,
  };
}

async function main(): Promise<void> {
  const s = parseArgs(process.argv.slice(2));
  const started = performance.now();
  const outputPath = s.output ?? join(process.cwd(), "output", timestampName());
  const token = await resolveToken(s.token);
  const endpoint = s.url ?? `http://${s.server}:${DEFAULT_PORT}${MCP_PATH}`;
  console.log(`Endpoint: ${endpoint}`);
  const client = new McpClient(endpoint, token);
  await client.initialize();

  let reqId = 2;
  const nextId = () => ++reqId;

  let videoModel = await readStudioStatus(client, nextId);
  if (videoModel.generating) {
    throw new Error('Unsloth Studio is already generating a video; cancel it first (cancel kind="video").');
  }
  const loadModelId = DEFAULT_MODEL;
  const isH3 = /minimax[-_ ]?h3/i.test(videoModel.model);
  const needsLoad = !videoModel.loaded || !isH3 || videoModel.references === false;

  if (needsLoad && !s.load) {
    if (!videoModel.loaded) {
      throw new Error(
        "No video model is loaded in Unsloth Studio. Load MiniMax-H3 in References mode first: " +
        `load_model(kind="video", model="${loadModelId}", h3_task="${H3_TASK}") ` +
        "or pass --load."
      );
    }
    if (!isH3) {
      throw new Error(
        `Loaded video model is ${videoModel.model}, not MiniMax-H3. ` +
        `Load it first: load_model(kind="video", model="${loadModelId}", h3_task="${H3_TASK}") ` +
        "or pass --load."
      );
    }
    throw new Error(
      `${videoModel.model} is loaded without References support ` +
      "(it may be in Text and Frames mode). Reload it in References mode: " +
      `load_model(kind="video", model="${loadModelId}", h3_task="${H3_TASK}") ` +
      "or pass --load."
    );
  }
  if (needsLoad && s.load) {
    await loadH3References(client, loadModelId, nextId);
    videoModel = await readStudioStatus(client, nextId);
    if (videoModel.generating) {
      throw new Error('Unsloth Studio is already generating a video; cancel it first (cancel kind="video").');
    }
    if (!videoModel.loaded || !/minimax[-_ ]?h3/i.test(videoModel.model) || videoModel.references === false) {
      throw new Error(
        `load_model finished but MiniMax-H3 References mode is not active ` +
        `(loaded: ${videoModel.model || "none"}, references: ${String(videoModel.references)}).`
      );
    }
  }
  console.log(`Video model: ${videoModel.model}`);
  if (videoModel.prompt_hint) console.log(`Prompt hint: ${videoModel.prompt_hint}`);

  const presets = videoModel.size_presets;
  const size = `${s.width}x${s.height}`;
  if (presets.length > 0 && !presets.includes(size)) {
    console.warn(
      `Warning: ${size} is not a trained size for ${videoModel.model} ` +
      `(${presets.join(", ")}); the clip may drift or be resized.`
    );
  }

  const temps: string[] = [];
  let activeJobId: string | null = null;
  let interrupted = false;
  const onSigint = () => {
    if (interrupted) process.exit(130);
    interrupted = true;
    if (!activeJobId) {
      process.exit(130);
    }
    console.error("\nCancelling video job…");
    const bail = setTimeout(() => process.exit(130), 5000);
    bail.unref();
    client
      .callTool("cancel", { kind: "video", id: activeJobId }, 9001)
      .catch(() => { })
      .finally(() => process.exit(130));
  };
  process.on("SIGINT", onSigint);

  try {
    const prepStart = performance.now();
    const refs: InlineImage[] = [];
    for (const ref of s.references) {
      const prepared = await prepareInline(ref, s.maxDim, s.quality);
      if (prepared.tempPath) temps.push(prepared.tempPath);
      refs.push(prepared);
    }
    const audios: InlineAudio[] = [];
    for (const audio of s.audios) {
      audios.push(await prepareAudio(audio));
    }

    const totalBase64 =
      refs.reduce((n, r) => n + r.dataUrl.length, 0) +
      audios.reduce((n, a) => n + a.base64.length, 0);
    if (totalBase64 > MAX_TOTAL_BASE64) {
      throw new Error(
        `Inline payload is ${(totalBase64 / 1_048_576).toFixed(2)} MiB (limit ~4 MiB). ` +
        `Lower --max-dim or --quality, or use shorter MP3/WAV reference audio.`
      );
    }
    const preprocessMs = performance.now() - prepStart;

    console.log(
      `Scene: ${size}, ${s.steps} steps, ${s.frames} frames ` +
      `(${(s.frames! / H3_FPS).toFixed(2)}s)` +
      (s.fps !== null ? `, ${s.fps} fps` : "") +
      (s.guidance !== null ? `, guidance ${s.guidance}` : "") +
      (s.seed !== null ? `, seed=${s.seed}` : "") +
      `, ${refs.length} reference picture(s)` +
      (audios.length > 0 ? `, ${audios.length} reference audio(s)` : "")
    );

    const args: Json = {
      prompt: s.prompt,
      size,
      steps: s.steps,
      num_frames: s.frames,
      reference_images: refs.map((r) => ({ data_url: r.dataUrl })),
    };
    if (s.negative) args.negative_prompt = s.negative;
    if (s.fps !== null) args.fps = s.fps;
    if (s.guidance !== null) args.guidance = s.guidance;
    if (s.seed !== null) args.seed = s.seed;
    if (s.model !== null) args.model = s.model;
    if (audios.length > 0) {
      args.reference_audios = audios.map((a) => ({
        data_base64: a.base64,
        filename: a.filename,
      }));
    }

    if (s.dryRun) {
      const preview = {
        ...args,
        reference_images: refs.map((r, i) => ({
          tag: `<Picture ${i + 1}>`,
          path: s.references[i],
          bytes: r.bytes,
          inlineMiB: Number((r.dataUrl.length / 1_048_576).toFixed(2)),
        })),
        reference_audios: audios.length > 0
          ? audios.map((a, i) => ({
            tag: `<Audio ${i + 1}>`,
            filename: a.filename,
            bytes: a.bytes,
            inlineMiB: Number((a.base64.length / 1_048_576).toFixed(2)),
          }))
          : undefined,
      };
      console.log("Dry run — request not submitted:");
      console.log(JSON.stringify(preview, null, 2));
      return;
    }

    const submitStart = performance.now();
    const submitted = await client.callTool<Job>("generate_video", args, nextId(), true);
    const submitMs = performance.now() - submitStart;

    let job: Job = submitted;
    const id = jobIdOf(submitted);
    if (id) {
      activeJobId = id;
      console.log(`Job ${id} submitted` + (statusOf(submitted) ? ` (${statusOf(submitted)})` : ""));
    }

    const renderStart = performance.now();
    let lastDecile = -1;
    let lastQueue: number | null = null;
    let emptyPolls = 0;
    let pollCount = 0;

    for (; ;) {
      const currentStatus = statusOf(job);
      const url = videoUrlOf(job);
      if (TERMINAL_OK.has(currentStatus) || (url && !TERMINAL_FAIL.has(currentStatus))) break;
      if (TERMINAL_FAIL.has(currentStatus) || job.error) {
        const detail = job.error ? `: ${job.error}` : "";
        throw new Error(`Video job ${id ?? ""} ${currentStatus || "failed"}${detail}`.trim());
      }
      if (!id) {
        throw new Error(`generate_video returned no job id: ${JSON.stringify(job)}`);
      }

      const pct = Number(job.progress_percent);
      if (Number.isFinite(pct)) {
        const fraction = Math.max(0, Math.min(1, pct / 100));
        const decile = Math.min(100, Math.floor(fraction * 10) * 10);
        if (decile !== lastDecile) {
          lastDecile = decile;
          const eta = Number(job.eta_s);
          const tail = Number.isFinite(eta) && eta > 0 ? ` — ~${Math.round(eta)}s left` : "";
          console.log(decileLine(fraction, `rendering ${Math.round(pct)}%${tail}`));
        }
      } else if (typeof job.queue_position === "number" && job.queue_position !== lastQueue) {
        lastQueue = job.queue_position;
        console.log(`Queued (position ${job.queue_position})`);
      }

      const wait = Number(job.poll_after_s);
      await sleep((Number.isFinite(wait) && wait > 0 ? wait : 2) * 1000);
      // get_job reports the render's progress in its payload; suppress the
      // generic notification printer so each milestone prints once.
      job = await pollVideoJob(
        client,
        id,
        () => 1000 + pollCount++
      );
      if (!jobIdOf(job) && !statusOf(job) && !videoUrlOf(job) && !job.error) {
        emptyPolls++;
        if (emptyPolls >= 3) {
          throw new Error(
            `Job ${id} is no longer known to Unsloth Studio (the server may have restarted).`
          );
        }
      } else {
        emptyPolls = 0;
      }
    }
    const renderMs = performance.now() - renderStart;
    activeJobId = null;

    const video = job.video ?? {};
    const downloadUrl = videoUrlOf(job);
    if (!downloadUrl) {
      throw new Error(`Video job finished but returned no URL: ${JSON.stringify(job)}`);
    }
    const seed = video.seed ?? job.seed ?? null;
    const width = video.width ?? s.width;
    const height = video.height ?? s.height;
    console.log(
      `Rendered ${width}x${height}` +
      (video.duration_s ? `, ${video.duration_s}s` : "") +
      (video.fps ? `, ${video.fps} fps` : "") +
      (seed !== null ? `, seed ${seed}` : "")
    );

    const downloadStart = performance.now();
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
    if (contentType && !/video|octet-stream/.test(contentType)) {
      console.warn(`Warning: downloaded file has Content-Type ${contentType} (saving anyway).`);
    }

    await mkdir(dirname(outputPath), { recursive: true });
    await writeFile(outputPath, data);
    const downloadMs = performance.now() - downloadStart;
    const totalMs = performance.now() - started;

    const timings: Timings = { preprocessMs, submitMs, renderMs, downloadMs, totalMs };
    console.log(`Saved ${outputPath} (${(data.length / 1_048_576).toFixed(2)} MiB)`);
    console.log(
      `Timing: preprocess ${secs(preprocessMs)} | submit ${secs(submitMs)} | ` +
      `render ${secs(renderMs)} | download ${secs(downloadMs)} | total ${secs(totalMs)}`
    );
    if (s.json) {
      console.log(
        JSON.stringify(
          { output: outputPath, jobId: id, video, seed, timings },
          null,
          0
        )
      );
    }
  } finally {
    process.off("SIGINT", onSigint);
    await Promise.all(temps.map((p) => unlink(p).catch(() => { })));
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
