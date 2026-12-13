---
name: unsloth-flux-3
description: Generate images from text alone or with reference images, and edit existing images, using Unsloth Studio's FLUX.3-klein model over MCP. Defaults to 576x1024 resolution and 10 steps. Use when asked to create a scene from a prompt, compose characters from references, or edit an image.
---

# prompt guide

must read: `./prompt-guide.md` before writing any prompt

# Unsloth FLUX 3 Image Skill

Generate **new** images from **text alone** or from a prompt plus reference
images, or **edit** an existing image, with the FLUX.3-klein model loaded in a
remote Unsloth Studio.
This skill wraps the CLI at:

```
./execution-code.ts
```

All paths in this document are relative to this `image-flux-ai/` directory;
run the commands from here.

## Defaults (use unless the user says otherwise)

| Setting | Value |
|---|---|
| Server | **`lok-macbookpro-m4.tail54627f.ts.net`** (port 8888, `/mcp/`) |
| Resolution | **576 × 1024** (portrait; both multiples of 16) |
| Steps | **10** |
| Mode | text-to-image (no `--init`); `reference` with `--init`; `edit` with `--workflow edit` |
| Output | PNG, default `./output/unsloth-<timestamp>.png` (folder created automatically) |
| Seed | unset (random); pass `--seed N` to reproduce a run |

## Prerequisites

1. **Node >= 23.6** (runs TypeScript natively; no `npm install` needed).
2. **Remote Unsloth Studio MCP** reachable at
   `http://lok-macbookpro-m4.tail54627f.ts.net:8888/mcp/` (Tailscale MagicDNS;
   currently resolves to `100.99.65.17`). Override the host with `--server HOST`
   or the whole endpoint with `--url URL`.
3. **API key in `REMOTE_UNSLOTH_API_KEY`** — the CLI also falls back to the
   export line in `~/.zshrc`. Do **not** use `UNSLOTH_API_KEY`; that key is
   rejected by this remote server as invalid/expired.
4. **FLUX 3 loaded and idle.** The CLI checks `studio_status` and refuses if no
   image model is loaded or if a generation is already running. To load ahead
   of time: `load_model(kind="image", model="unsloth/flux-3-image-klein-GGUF")`.

## Standard invocation

Text-to-image (no `--init`, no references):

```bash
./execution-code.ts \
  --prompt "<full scene description>" \
  --width 576 --height 1024 --steps 10 \
  --output "./output/<name>.png"
```

With references (composition) or an edit:

```bash
./execution-code.ts \
  --init  "./inputs/<hero-or-first-character>.png" \
  --ref   "./inputs/<reference-1>.png" \
  --ref   "./inputs/<reference-2>.png" \
  --prompt "<scene or edit instruction>" \
  --width 576 --height 1024 --steps 10 \
  --output "./output/<name>.png"
```

- `--server` defaults to `lok-macbookpro-m4.tail54627f.ts.net` (port 8888,
  path `/mcp/`); pass `--url` to override the entire endpoint.
- Omit `--init` for **text-to-image**: the prompt alone drives generation.
- `--ref` / `--reference` requires `--init`; it is repeatable, and each adds
  another character, outfit, or style reference. Up to 9 references (10
  condition images including the hero).
- If the user supplies only references, use the first one as `--init`.
- For **editing** an existing image, add `--workflow edit` and put the change
  instruction in `--prompt`.

### Examples

Text-to-image:

```bash
./execution-code.ts \
  --prompt "A cinematic full-body portrait of an explorer in white-and-gold armor standing in a snowy pine forest at dawn, soft rim light, photorealistic, no text" \
  --width 576 --height 1024 --steps 10 \
  --output "./output/explorer.png"
```

Compose a group scene from references:

```bash
./execution-code.ts \
  --init  "./inputs/character-a.jpeg" \
  --ref   "./inputs/character-b.png" \
  --prompt "Two men standing side by side in a row, both facing the camera and waving hello with one raised hand, plain seamless white studio background, soft even lighting, full body, photorealistic, no text" \
  --negative "extra people, duplicated face, merged bodies, cropped feet, colored background, text, watermark" \
  --width 576 --height 1024 --steps 10 \
  --output "./output/group.png"
```

Edit a hero using a reference:

```bash
./execution-code.ts \
  --workflow edit \
  --init  "./inputs/hero.jpeg" \
  --ref   "./inputs/material-reference.png" \
  --prompt "Polish every metal surface to showroom-new condition, remove scratches and grime, keep the same face, pose and armor design" \
  --width 576 --height 1024 --steps 10 \
  --output "./output/hero-edited.png"
```

Reproduce a run exactly:

```bash
# use the seed printed in the "Generated ..." line
... --seed 28098092803112
```

## Prompt guidance

- For **text-to-image** there are no references: describe the subject, clothing,
  pose, environment, lighting and camera framing fully.
- Describe the **scene, pose, framing, lighting and background** explicitly
  (e.g. "full body from head to boots", "plain white studio background").
- Name each character and their position ("left: tactical soldier; right:
  white-and-gold power armor").
- For edits, say exactly what changes and what must stay unchanged ("keep the
  same face, hair, pose and armor design").
- Put unwanted artifacts in `--negative` (extra limbs, merged bodies, text,
  watermarks, cropped feet).
- Seed reuse gives comparable variants; change the seed for diversity.

## How it works (from `execution-code.ts`)

1. Reads `REMOTE_UNSLOTH_API_KEY` (env, then `~/.zshrc`) and builds the endpoint
   as `http://<--server>:8888/mcp/` (default server
   `lok-macbookpro-m4.tail54627f.ts.net`), unless `--url` is given.
2. MCP over streamable HTTP: `initialize` (protocol `2025-06-18`) →
   `notifications/initialized` → `studio_status` preflight.
3. Encodes inputs as `data_url` base64 and sends them inline. If an input is
   over budget, it is downscaled to a temporary JPEG with macOS `sips`
   (long side `--max-dim`, default 1280; `--quality`, default 90) to stay under
   the **4 MiB** MCP request limit. Total inline payload is checked (≤ ~3.9 MB).
4. Calls `generate_image`: text-to-image sends only `prompt`, `negative_prompt`,
   `width`, `height`, `steps`, optional `seed`; with `--init` it adds
   `workflow`, `init_image` and any `reference_images`. A progress token rides
   along in both modes.
5. Streams progress notifications and prints one line per **10%** milestone.
6. Downloads `structuredContent.images[0].download_url` (the full PNG, since
   inline returns may be previews) and writes `--output`.
7. Prints the result and per-phase timing:
   `Timing: preprocess Xs | generate Xs | download Xs | total Xs`.

## Validate the result

```bash
sips -g pixelWidth -g pixelHeight "./output/out.png"
```

Expect exactly `576 x 1024` (or the requested size). Also **look at the image**
with the Read tool before reporting success; check identity, pose, hands,
background and that all requested figures are present.

## Common failures

| Symptom | Fix |
|---|---|
| `HTTP 401 Invalid or expired API key` | Use `REMOTE_UNSLOTH_API_KEY`; restart Claude Code from a fresh terminal so the MCP header expands. |
| `needs an Unsloth Studio API key` | The env var expanded to empty — the process was started before it was exported. |
| `No image model is loaded` | `load_model(kind="image", model="unsloth/flux-3-image-klein-GGUF")`. |
| `already generating an image` | `cancel` with `kind="image"`, then retry. |
| `Inline payload is ... MiB` | Lower `--max-dim` or `--quality`. |
| `--ref requires --init` | Text-to-image takes prompt only; add `--init` to use references. |
| `--width and --height must be multiples of 16` | Round to the nearest multiple of 16. |
| Hostname does not resolve | Use `--url http://100.99.65.17:8888/mcp/` or check Tailscale/MagicDNS. |

## Timing expectations (measured, 10 steps)

- 1024×1024: ~290 s generation (~290 s total).
- 2048×1152: ~478 s generation (~478 s total).
- 576×1024 is smaller than both; expect roughly 1–4 minutes depending on
  server load. Use a Bash timeout of at least 600 s for 2048-class sizes.

## Output conventions

- Save PNGs with a descriptive name in the user's target folder (ask if not
  specified); never overwrite an existing file unless asked.
- Report the output path, dimensions, seed, and elapsed time.
