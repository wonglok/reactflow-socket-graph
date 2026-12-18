---
name: unsloth-minimax-h3-r2va
description: Generate reference-to-video clips with native audio from reference pictures and reference audio using Unsloth Studio's MiniMax-H3 model in References mode (ref2va / R2VA) over MCP. Defaults to 864x480, 20 steps, 124 frames (5.2 s), 24 fps. Use when asked to create a video guided by character, scene, product, or voice references, or to reproduce a take with a seed.
---

# Prompt guide

must read this [prompt-guide](./prompt-guide.md) before writing any prompt.

# Unsloth MiniMax-H3 References-to-Video (R2VA) Skill

Generate a **new** clip from reference pictures (and optional reference audio)
using the MiniMax-H3 model in **References mode (`ref2va`)** loaded in a remote
Unsloth Studio. Every clip is an MP4 with generated 32 kHz stereo audio.
References are **not** first/last frames: they are subject, scene, product,
style, motion, voice, or score references that the prompt binds with tags
like `<Picture 1>` and `<Audio 1>`.
This skill wraps the CLI at:

```
./code.ts
```

All paths in this document are relative to this `video-h3-max-r2va/` directory;
run the commands from here.

## Defaults (use unless the user says otherwise)

| Setting | Value |
|---|---|
| Server | **`lok-macbookpro-m4.tail54627f.ts.net`** (port 8888, `/mcp/`) |
| Model | **`unsloth/MiniMax-H3-GGUF`** loaded with `h3_task="ref2va"` |
| Mode | references-to-video (at least one `--ref`; optional `--audio`) |
| Resolution | **864 × 480** (landscape; multiple of 16) |
| Steps | **20** |
| Length | **124 frames = 5.2 s** (`--frames`, or `--seconds` snapped to the grid) |
| Frame rate | **24 fps** (model default) |
| Guidance | model default; H3 is guidance-distilled (not CFG) |
| Audio | generated automatically with the video (32 kHz stereo) |
| Output | MP4, default `./output/h3-<timestamp>.mp4` (folder created automatically) |
| Seed | unset (random); the used seed is printed; pass `--seed N` to reproduce |

MiniMax-H3's *trained* sizes are **1344×768, 1536×672, 1024×768, 1024×1024,
768×1024, 768×1344, 960×544, 544×960, 864×480, 480×864** (portrait: 768×1344 or
544×960). Clips are **5.2 s to 14.4 s = 124 to 345 frames in steps of 17**
(124, 141, 158, 175, 192, 209, 226, 243, 260, 277, 294, 311, 328, 345) at
24 fps. The CLI warns when a requested size is not a trained preset.

## Prerequisites

1. **Node >= 23.6** (runs TypeScript natively; no `npm install` needed).
2. **Remote Unsloth Studio MCP** reachable at
   `http://lok-macbookpro-m4.tail54627f.ts.net:8888/mcp/` (Tailscale MagicDNS;
   currently resolves to `100.99.65.17`). Override the host with `--server HOST`
   or the whole endpoint with `--url URL`.
3. **API key in `REMOTE_UNSLOTH_API_KEY`** — the CLI also falls back to the
   export line in `~/.zshrc`. Do **not** use `UNSLOTH_API_KEY`; that key is
   rejected by this remote server as invalid/expired.
4. **MiniMax-H3 loaded in References mode and idle.** Text and Frames (`fl2va`)
   and References (`ref2va`) are different denoisers, not a toggle. The CLI
   checks `studio_status` and refuses if no video model is loaded, if the
   loaded model is not H3, if it lacks References support, or if a video is
   already rendering. Load ahead of time with:
   `load_model(kind="video", model="unsloth/MiniMax-H3-GGUF", h3_task="ref2va")`
   — or simply pass `--load` and the CLI loads it for you.
   Unsloth Studio renders **one video at a time**.

## Standard invocation

Reference picture(s) → video:

```bash
./code.ts \
  --ref "./inputs/<picture-1>.png" \
  --prompt "summary: [reference generation] Create a 5.2-second video ... <Picture 1> ..." \
  --width 864 --height 480 --steps 20 --frames 124 \
  --output "./output/<name>.mp4"
```

Pictures + reference voice/score:

```bash
./code.ts \
  --ref   "./inputs/<character>.png" \
  --ref   "./inputs/<scene>.png" \
  --audio "./inputs/<voice>.wav" \
  --prompt "<Picture 1> ... <Picture 2> ... <Audio 1> ..." \
  --size 864x480 --steps 20 --seconds 8 \
  --output "./output/<name>.mp4"
```

- `--ref` (aliases `--reference`, `--picture`, `--image`) is repeatable, up to
  **9 reference pictures**. Pictures must be between **1:4 and 4:1** aspect
  ratio. They are numbered in the order given: `<Picture 1>`, `<Picture 2>`, …
- `--audio` (aliases `--ref-audio`, `--reference-audio`) is repeatable, up to
  **3 reference audios** (voice or score; **WAV or MP3** only). They are
  numbered separately in the order given: `<Audio 1>`, `<Audio 2>`, …
  Audio needs at least one `--ref`; audio alone is refused by the model.
- **Every reference must be named by its tag in `--prompt`** — uploading alone
  does not bind it. The CLI warns about missing or dangling `<Picture N>` /
  `<Audio N>` tags and about `<Video N>` tags (reference videos are not exposed
  through Unsloth Studio's `generate_video`).
- `--size WxH` is shorthand for `--width` + `--height`; it wins if both are given.
- `--seconds` and `--frames` are mutually exclusive. `--seconds` is snapped to
  the nearest 124 + 17n frame count (5.2–14.4 s) and sent as `num_frames`.
- `--load` loads `unsloth/MiniMax-H3-GGUF` with `h3_task="ref2va"` when it is
  not already loaded in References mode.
- `--dry-run` runs the MCP preflight, loads/validates inputs and prints the
  request (tags, sizes, inline payload) without rendering anything.
- Press **Ctrl-C** to cancel the render on the server.

### Examples

Character from a picture, one continuous shot:

```bash
./code.ts \
  --ref "./inputs/mira-portrait.png" \
  --prompt "subject_definitions:
<Subject 1> is the woman from <Picture 1>, retaining her face, loose dark curls, and mustard knit sweater.
summary:
[reference generation] Create a 5.2-second video of <Subject 1> standing at a rainy bus-stop window and turning to smile at the camera. <Picture 1> supplies identity and wardrobe only.
retention_analysis:
<Subject 1> (appears in [Shot 1]): fully_preserved - retain facial identity, dark curls, mustard sweater, and body proportions.
detailed_description:
[Shot 1] A medium close-up shows <Subject 1> at a rain-streaked glass shelter at dusk, warm street-lamp light on her skin. She rests a paper cup in both hands, then turns her head toward the camera and smiles softly. The camera makes a slow push-in. Rain patters on the shelter roof and wet tyres hiss past.
overall_soundscape:
Steady rain on glass, distant traffic wash, the soft crumple of the paper cup.
non_diegetic_music:
N/A" \
  --size 864x480 --steps 20 --frames 124 \
  --output "./output/bus-stop-mira.mp4"
```

Character + scene + voice reference:

```bash
./code.ts \
  --ref   "./inputs/hero.png" \
  --ref   "./inputs/old-bridge.png" \
  --audio "./inputs/voice-timbre.wav" \
  --prompt "<Picture 1> is the hero; <Picture 2> is the stone bridge; <Audio 1> is the voice reference, timbre only. Use them in a 6-second [reference generation] shot..." \
  --size 864x480 --steps 20 --frames 141 \
  --output "./output/hero-bridge.mp4"
```

Reproduce a take exactly:

```bash
# use the seed printed in the "Rendered ... seed N" line
./code.ts --ref "./inputs/hero.png" --prompt "<same prompt>" \
  --frames 124 --seed 7628712753081610 \
  --output "./output/retake.mp4"
```

Machine-readable result:

```bash
./code.ts --ref "./inputs/hero.png" --prompt "..." --json
# prints { output, jobId, video, seed, timings } on completion
```

## Options

| Option | Meaning |
|---|---|
| `--prompt TEXT` | Scene / shot / audio instruction (required); bind references with `<Picture N>` / `<Audio N>` |
| `--ref PATH` | Reference picture (`--reference`, `--picture`, `--image`); repeat up to 9 |
| `--audio PATH` | Reference audio WAV/MP3 (`--ref-audio`, `--reference-audio`); repeat up to 3 |
| `--output PATH` | MP4 path (default `./output/h3-<timestamp>.mp4`) |
| `--size WxH` | e.g. `864x480`, `768x1344`; overrides width/height |
| `--width N`, `--height N` | Pixels, multiples of 16 (default 864 × 480) |
| `--seconds N` | Clip length in seconds; snapped to 124 + 17n frames (5.2–14.4) |
| `--frames N` | Frame count instead of seconds (124–345, 124 + 17n; default 124) |
| `--fps N` | Playback frame rate (1–120; default model's 24) |
| `--steps N` | Denoising steps (1–100; default 20) |
| `--guidance N` | Guidance scale (0–20; default model's — H3 is guidance-distilled) |
| `--seed N` | Fixed seed; `-1` picks a random one |
| `--negative TEXT` | Negative prompt |
| `--model ID` | Video model for Unsloth Studio to switch to |
| `--load` | Load MiniMax-H3 in References mode if needed |
| `--dry-run` | Validate and print the request without rendering |
| `--server HOST` | Studio host (default `lok-macbookpro-m4.tail54627f.ts.net`) |
| `--url URL` | Full MCP endpoint; overrides `--server` |
| `--token KEY` | API key (default `$REMOTE_UNSLOTH_API_KEY` or `~/.zshrc`) |
| `--max-dim N` | Downscale long side for inline image inputs (default 1280) |
| `--quality N` | JPEG quality for downscaled inputs (default 90) |
| `--json` | Print the result and timings as one JSON object |

`--first-frame`, `--last-frame`, `--init` and `--end` are refused: first/last
frames belong to the separate Text and Frames mode (`fl2va`) and cannot be
combined with references. Use the sibling `video-ltx2.5` skill when you need
first-frame animation or text-to-video with no references.

## Prompt guidance

- Read [prompt-guide.md](./prompt-guide.md) first. Short version: use the
  six-part structure (`subject_definitions`, `summary`, `retention_analysis`,
  `detailed_description`, `overall_soundscape`, `non_diegetic_music`) when
  there are multiple references; name every asset by its tag; give each
  reference one clear job; keep one main action per shot; and keep scene sound
  separate from non-diegetic music.
- H3 generates **audio jointly with video** (32 kHz stereo): describe dialogue
  in the shot where it happens (with `(S1)` speaker IDs and `<d>[English]
  Line.</d>`), diegetic ambience in `overall_soundscape`, and any score in
  `non_diegetic_music` (or `N/A`). Reference audio is bound with `<Audio N>`.
- References are **not keyframes**: an identity photo is a reference, not the
  opening frame. Describe the shot and action you want from that identity.
- Match the clip size to the intended aspect ratio (864×480 landscape starts,
  768×1344 / 544×960 portrait, 1024×1024 square).
- Put unwanted artifacts in `--negative` (text, watermark, logo, extra limbs,
  warped faces, flicker, distorted speech).
- H3 is **guidance-distilled**: leave `--guidance` unset for normal use; do not
  raise it like a classic CFG model.
- Seeds give comparable variants with the same settings; change the seed for
  diversity, reuse it to repeat a take.

## How it works (from `code.ts`)

1. Reads `REMOTE_UNSLOTH_API_KEY` (env, then `~/.zshrc`) and builds the endpoint
   as `http://<--server>:8888/mcp/` (default server
   `lok-macbookpro-m4.tail54627f.ts.net`), unless `--url` is given.
2. MCP over streamable HTTP: `initialize` (protocol `2025-06-18`) →
   `notifications/initialized` → `studio_status` preflight.
3. Preflight checks that a video model is loaded, is MiniMax-H3, is not already
   generating, and reports `references` support. If not in References mode it
   refuses with the exact `load_model(..., h3_task="ref2va")` call, or loads it
   when `--load` is passed (loads can take a while and return early with a
   `job_id`; the CLI follows them with `get_job(kind="load", id, wait_s=…)`).
4. Encodes reference pictures as inline `data_url` base64 (PNG/JPEG/WEBP).
   Images over budget are downscaled to a temporary JPEG with macOS `sips`
   (long side `--max-dim`, default 1280; `--quality`, default 90) to stay under
   the **4 MiB** MCP request limit. Reference audio (WAV/MP3) is sent as
   `{ data_base64, filename }`. The total inline payload is checked (≤ ~3.9 MB).
5. Warns if the size is not in `studio_status` `size_presets`, if `--frames` is
   off the 124 + 17n grid, and if prompt tags `<Picture N>` / `<Audio N>` do not
   match the given references.
6. Calls `generate_video` with `prompt`, `size`, `steps`, `num_frames` and
   `reference_images` / `reference_audios`, plus optional `fps`, `guidance`,
   `seed`, `negative_prompt` and `model`. The call returns a job immediately.
7. Polls `get_job(kind="video", id, wait_s=30, return_media="link")`, printing
   one progress line per **10%** milestone plus queue position and ETA. Brief
   network drops are retried (up to 60 attempts) because the render keeps going
   on the server; a job the server no longer knows is reported instead of
   polling forever.
8. Downloads `video.download_url` (the full MP4, signed URL) with the bearer
   token and writes `--output`.
9. Prints the result and per-phase timing:
   `Timing: preprocess Xs | submit Xs | render Xs | download Xs | total Xs`.

## Validate the result

```bash
ffprobe -v error \
  -show_entries format=duration,size:stream=codec_type,codec_name,width,height,r_frame_rate \
  -of compact "./output/out.mp4"
```

Expect an `h264` video stream at the requested size and fps, an audio stream
(H3 generates audio natively), and a duration matching 124 + 17n frames at
24 fps (e.g. 124 frames ≈ 5.17 s). **Look at the clip** before reporting
success: extract a few frames and Read them.

```bash
mkdir -p "./output/frames"
ffmpeg -v error -i "./output/out.mp4" -vf "fps=1/2" "./output/frames/frame-%02d.png"
```

Check identity against the reference pictures, motion, hands and faces,
background stability, flicker, that the requested action actually happens, and
that dialogue / ambience / music match the prompt.

## Common failures

| Symptom | Fix |
|---|---|
| `HTTP 401 Invalid or expired API key` | Use `REMOTE_UNSLOTH_API_KEY`; restart Claude Code from a fresh terminal so the MCP header expands. |
| `No video model is loaded` | `load_model(kind="video", model="unsloth/MiniMax-H3-GGUF", h3_task="ref2va")` or pass `--load`. |
| `is loaded without References support` / `references: false` | The model is in Text and Frames mode (`fl2va`); reload with `h3_task="ref2va"` or pass `--load`. |
| `Loaded video model is …, not MiniMax-H3` | Load `unsloth/MiniMax-H3-GGUF` with `h3_task="ref2va"`, or pass `--load`. |
| `already generating a video` | Wait for the current render, or `cancel(kind="video")`. |
| `does not take --first-frame` / `--last-frame` | References mode cannot mix keyframes with references; use `--ref` for reference pictures or the `video-ltx2.5` skill for first-frame animation. |
| `Missing --ref PATH` | Pass at least one reference picture; H3 references mode needs a picture, and audio alone is refused. |
| `At most 9 reference pictures` / `At most 3 reference audios` | Trim the reference list to the model limits. |
| `must be WAV or MP3` | Convert the audio first: `ffmpeg -i voice.m4a -ar 32000 -ac 2 voice.wav`. |
| `Prompt does not mention <Picture 1>` warning | Name each reference in the prompt: `<Picture 1>`, `<Picture 2>`, … `<Audio 1>`; otherwise it is not bound. |
| `reference videos are not available` warning | Unsloth Studio's `generate_video` accepts pictures and audio only; remove `<Video N>` instructions. |
| `--width and --height must be multiples of 16` | Use a trained preset such as 864×480, 1344×768, 768×1344, 960×544, 1024×1024. |
| `Warning: … is not a trained size` | Fine to continue, or pick a preset from `studio_status` `size_presets`. |
| `--frames must be between 124 and 345` | H3 clips are 5.2–14.4 s; use 124 (or more up to 345). |
| `Warning: MiniMax-H3 frame counts follow 124 + 17n` | Use 124, 141, 158, …, 345, or `--seconds` and let the CLI snap. |
| `Pass --seconds or --frames, not both` | Send one length control. |
| `Inline payload is ... MiB` | Lower `--max-dim` or `--quality`, or use shorter MP3 reference audio. |
| `Lost contact with Unsloth Studio while polling job <id>` | The host went offline; the render may still finish. Reconnect Tailscale, then check `get_job(kind="video", id="<id>")` or the Video gallery — the MP4 remains there. |
| `Job <id> is no longer known` | Unsloth Studio restarted and dropped the job; submit again. |
| Hostname does not resolve | Use `--url http://100.99.65.17:8888/mcp/` or check Tailscale/MagicDNS. |

## Timing expectations

- H3 default 864×480, 20 steps, 124 frames (5.2 s): on a fast GPU about
  **30 s**, but the first render after loading also compiles the model and can
  take a few minutes; the remote Mac Studio server (MLX) is slower than a
  dedicated RTX card.
- Expect **several minutes per clip**; longer durations (up to 345 frames),
  higher resolutions (1344×768) and more steps take proportionally longer.
- Video renders run on the server and survive a dropped client connection; the
  CLI retries polling. Use a Bash timeout of at least **600 s**, and longer for
  10–14 s or trained-size renders. Use `--dry-run` to test inputs without
  paying the render time.

## Output conventions

- Save MP4s with a descriptive name in the user's target folder (ask if not
  specified); never overwrite an existing file unless asked.
- Report the output path, resolution, duration, fps, whether audio is present,
  seed, and elapsed time.
