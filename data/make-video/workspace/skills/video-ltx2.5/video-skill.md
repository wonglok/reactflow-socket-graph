---
name: unsloth-ltx-2-5
description: Generate videos from text or animate a still image with Unsloth Studio's LTX-2.5 model over MCP. Defaults to 576x1024, 10 steps, 5 seconds, with generated audio. Use when asked to create a text-to-video clip, animate an image (image-to-video), or reproduce a take with a seed.
---

# Prompt guide

must read this [prompt-guide](./prompt-guide.md) before writing any prompt.

# Unsloth LTX-2.5 Video Skill

Generate **new** clips from **text alone**, or animate a still image with
**image-to-video**, using the LTX-2.5 model loaded in a remote Unsloth Studio.
Every clip is an MP4 with generated 48 kHz stereo audio.
The skill name is **`unsloth-ltx-2-5`**; it wraps the CLI at:

```
./code.ts
```

All paths in this document are relative to this `video-ltx2.5/` directory;
run the commands from here.

## Defaults (use unless the user says otherwise)

| Setting | Value |
|---|---|
| Server | **`lok-macbookpro-m4.tail54627f.ts.net`** (port 8888, `/mcp/`) |
| Resolution | **576 × 1024** (portrait; a multiple of 64) |
| Steps | **10** (LTX-2.5's own distilled default is 8) |
| Length | **5 seconds** (`--seconds 5`) |
| Frame rate | model default, **24 fps** |
| Guidance | model default, **1** (distilled) |
| Mode | text-to-video; **image-to-video** with `--first-frame` |
| Audio | generated automatically (48 kHz stereo AAC) |
| Output | MP4, default `./output/ltx-<timestamp>.mp4` (folder created automatically) |
| Seed | unset (random); the used seed is printed; pass `--seed N` to reproduce |

LTX-2.5's *trained* sizes are **1280×704, 704×1280, 960×512, 768×512**
(portrait: 704×1280). The project default 576×1024 renders correctly but is not
a trained size, so `code.ts` prints a warning; use `--size 704x1280` when the
best portrait quality matters.

## Prerequisites

1. **Node >= 23.6** (runs TypeScript natively; no `npm install` needed).
2. **Remote Unsloth Studio MCP** reachable at
   `http://lok-macbookpro-m4.tail54627f.ts.net:8888/mcp/` (Tailscale MagicDNS;
   currently resolves to `100.99.65.17`). Override the host with `--server HOST`
   or the whole endpoint with `--url URL`.
3. **API key in `REMOTE_UNSLOTH_API_KEY`** — the CLI also falls back to the
   export line in `~/.zshrc`. Do **not** use `UNSLOTH_API_KEY`; that key is
   rejected by this remote server as invalid/expired.
4. **LTX-2.5 loaded and idle.** The CLI checks `studio_status` and refuses if no
   video model is loaded or if a video is already rendering. Load ahead of time:
   `load_model(kind="video", model="unsloth/LTX-2.5-GGUF")`.
   Unsloth Studio renders **one video at a time**.

## Standard invocation

Text-to-video:

```bash
./code.ts \
  --prompt "<scene, action and camera description>" \
  --width 576 --height 1024 --steps 10 --seconds 5 \
  --output "./output/<name>.mp4"
```

Image-to-video (animate a still):

```bash
./code.ts \
  --first-frame "./inputs/<frame>.png" \
  --prompt "<what moves and how the shot evolves>" \
  --width 576 --height 1024 --steps 10 --seconds 5 \
  --output "./output/<name>.mp4"
```

- `--first-frame` also accepts the aliases `--image` and `--init`.
- `--size WxH` is a shorthand for `--width` + `--height`; it wins if both are
  given.
- `--seconds` and `--frames` are mutually exclusive. LTX frame counts follow
  **8n+1**; the CLI warns when `--frames` is not 8n+1.
- `--model ID` asks Unsloth Studio to switch video models (only when automatic
  model switching is enabled); otherwise the loaded model runs.
- Press **Ctrl-C** to cancel the render on the server.

### Examples

Text-to-video:

```bash
./code.ts \
  --prompt "A lone explorer in white-and-gold armor walks through a snowy pine forest at dawn, breath visible in the cold air, slow tracking shot, soft rim light, photorealistic, no text" \
  --width 576 --height 1024 --steps 10 --seconds 5 \
  --output "./output/explorer.mp4"
```

Image-to-video:

```bash
./code.ts \
  --first-frame "./inputs/hero.png" \
  --prompt "The soldier slowly turns his head toward the camera, the flag ripples behind him, gentle wind, camera holds steady" \
  --width 576 --height 1024 --steps 10 --seconds 5 \
  --output "./output/hero-animated.mp4"
```

Use the model's trained portrait size:

```bash
./code.ts --prompt "..." --size 704x1280 --seconds 5 --output "./output/portrait.mp4"
```

Reproduce a take exactly:

```bash
# use the seed printed in the "Rendered ... seed N" line
./code.ts --prompt "<same prompt>" --seconds 5 --seed 7628712753081610 \
  --output "./output/retake.mp4"
```

Machine-readable result:

```bash
./code.ts --prompt "..." --json
# prints { output, jobId, video, seed, timings } on completion
```

## Options

| Option | Meaning |
|---|---|
| `--prompt TEXT` | Scene / motion instruction (required) |
| `--first-frame PATH` | Image the clip starts from (`--image`, `--init`) |
| `--last-frame PATH` | Image the clip ends on (`--end`); LTX-2.5 does **not** support this |
| `--ref`, `--reference PATH` | Reference image; LTX-2.5 does **not** support these |
| `--output PATH` | MP4 path (default `./output/ltx-<timestamp>.mp4`) |
| `--size WxH` | e.g. `704x1280`; overrides width/height |
| `--width N`, `--height N` | Pixels, multiples of 64 (default 576 × 1024) |
| `--seconds N` | Clip length (default 5; the model may snap to supported lengths) |
| `--frames N` | Frame count instead of seconds (1–1024; 8n+1) |
| `--fps N` | Playback frame rate (1–120; default model's 24) |
| `--steps N` | Denoising steps (1–100; default 10) |
| `--guidance N` | Guidance scale (0–20; default model's 1) |
| `--seed N` | Fixed seed; `-1` picks a random one |
| `--negative TEXT` | Negative prompt |
| `--model ID` | Video model for Unsloth Studio to switch to |
| `--server HOST` | Studio host (default `lok-macbookpro-m4.tail54627f.ts.net`) |
| `--url URL` | Full MCP endpoint; overrides `--server` |
| `--token KEY` | API key (default `$REMOTE_UNSLOTH_API_KEY` or `~/.zshrc`) |
| `--max-dim N` | Downscale long side for inline inputs (default 1280) |
| `--quality N` | JPEG quality for downscaled inputs (default 90) |
| `--json` | Print the result and timings as one JSON object |

## Prompt guidance

- Describe **subject + action + camera + environment + lighting** in one or two
  sentences. Motion is the point: say what moves and how ("slow dolly-in",
  "turns toward camera", "wind moves the coat").
- Keep each clip to **one continuous shot**. LTX will not honor cuts, scene
  changes or montage instructions inside a single generation.
- For image-to-video, describe how the shot **starts from the given frame** and
  what changes from there; keep identity, wardrobe and framing consistent with
  the image.
- Match the clip size to the first frame's aspect ratio to avoid reframing.
- LTX-2.5 generates **audio**: mention desired ambience, music or dialogue in the
  prompt when it matters. There is no separate audio switch.
- Put unwanted artifacts in `--negative` (text, watermark, logo, extra limbs,
  warped faces, flicker).
- The model's distilled guidance is **1**; higher values can make motion stiff.
- Seeds give comparable variants with the same settings; change the seed for
  diversity, reuse it to repeat a take.

## How it works (from `code.ts`)

1. Reads `REMOTE_UNSLOTH_API_KEY` (env, then `~/.zshrc`) and builds the endpoint
   as `http://<--server>:8888/mcp/` (default server
   `lok-macbookpro-m4.tail54627f.ts.net`), unless `--url` is given.
2. MCP over streamable HTTP: `initialize` (protocol `2025-06-18`) →
   `notifications/initialized` → `studio_status` preflight.
3. Preflight checks that a video model is loaded and idle, warns when it is not
   LTX-2.5, refuses `--last-frame` / `--ref` when the model reports no support,
   and warns when the requested size is not one of its trained sizes.
4. Encodes first/last frames and references as inline `data_url` base64. Inputs
   over budget are downscaled to a temporary JPEG with macOS `sips` (long side
   `--max-dim`, default 1280; `--quality`, default 90) to stay under the **4 MiB**
   MCP request limit. The total inline payload is checked (≤ ~3.9 MB).
5. Calls `generate_video` with `prompt`, `size`, `steps`, `seconds` or
   `num_frames`, and any optional `fps`, `guidance`, `seed`, `negative_prompt`,
   `model`, `first_frame`, `last_frame` and `reference_images`. The call returns
   a job immediately.
6. Polls `get_job(kind="video", id, wait_s=30, return_media="link")`, printing
   one progress line per **10%** milestone plus queue position and ETA. Brief
   network drops are retried (up to 60 attempts) because the render keeps going
   on the server; a job the server no longer knows is reported instead of
   polling forever.
7. Downloads `video.download_url` (the full MP4, signed URL) with the bearer
   token and writes `--output`.
8. Prints the result and per-phase timing:
   `Timing: preprocess Xs | submit Xs | render Xs | download Xs | total Xs`.

## Validate the result

```bash
ffprobe -v error \
  -show_entries format=duration,size:stream=codec_type,codec_name,width,height,r_frame_rate \
  -of compact "./output/out.mp4"
```

Expect an `h264` video stream at the requested size and fps, an `aac` audio
stream, and the requested duration (LTX often returns one extra frame, e.g.
1.04 s for a 1 s request). **Look at the clip** before reporting success:
extract a few frames and Read them.

```bash
mkdir -p "./output/frames"
ffmpeg -v error -i "./output/out.mp4" -vf "fps=1/2" "./output/frames/frame-%02d.png"
```

Check identity, motion, hands and faces, background stability, flicker, and
that the requested action actually happens.

## Common failures

| Symptom | Fix |
|---|---|
| `HTTP 401 Invalid or expired API key` | Use `REMOTE_UNSLOTH_API_KEY`; restart Claude Code from a fresh terminal so the MCP header expands. |
| `No video model is loaded` | `load_model(kind="video", model="unsloth/LTX-2.5-GGUF")`. |
| `already generating a video` | Wait for the current render, or `cancel(kind="video")`. |
| `does not take a last frame` | Drop `--last-frame`; LTX-2.5 only takes a first frame. |
| `does not take reference images` | Drop `--ref`; use `--first-frame` for image-to-video. |
| `--width and --height must be multiples of 64` | Use 576×1024, 704×1280, 1280×704, 960×512 or 768×512. |
| `Pass --seconds or --frames, not both` | Send one length control. |
| `Warning: LTX frame counts follow 8n+1` | Use 97, 121, 161, 257, … or switch to `--seconds`. |
| `Inline payload is ... MiB` | Lower `--max-dim` or `--quality`. |
| `Lost contact with Unsloth Studio while polling job <id>` | The host went offline; the render may still finish. Reconnect Tailscale, then check `get_job(kind="video", id="<id>")` or the Video gallery — the MP4 remains there. |
| `Job <id> is no longer known` | Unsloth Studio restarted and dropped the job; submit again. |
| Warning that the size is not a trained size | Fine to continue, or switch to `--size 704x1280` for portrait. |
| Hostname does not resolve | Use `--url http://100.99.65.17:8888/mcp/` or check Tailscale/MagicDNS. |

## Timing expectations (measured)

- 576×1024, 1 s, 4 steps: **~137 s** render (text-to-video and image-to-video).
- 5 s at the project default is several times that; expect **5–20 minutes**
  depending on resolution, steps and server load.
- Video renders run on the server and survive a dropped client connection; the
  CLI retries polling. Use a Bash timeout of at least **600 s**, and longer for
  5 s / trained-size renders.

## Output conventions

- Save MP4s with a descriptive name in the user's target folder (ask if not
  specified); never overwrite an existing file unless asked.
- Report the output path, resolution, duration, fps, whether audio is present,
  seed, and elapsed time.
