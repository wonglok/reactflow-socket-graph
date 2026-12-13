---
name: unsloth-minimax-music
description: Generate songs with vocals from a style prompt and lyrics using Unsloth Studio's MiniMax-Music3 model over MCP. Defaults to 30 seconds, one take, 44.1 kHz stereo WAV. Use when asked to create a song, jingle, theme, or other vocal music.
---
# prompt guide

must read this [prompting guide](`./prompt-guide.md`) before writing any prompt.


# Unsloth MiniMax-Music3 Skill

Generate **songs with vocals** from a style prompt and lyrics with the
MiniMax-Music3 model loaded in a remote Unsloth Studio.
The result is a WAV clip (PCM 16-bit, 44.1 kHz, stereo).
This skill wraps the CLI at:


```
./code.ts
```

All paths in this document are relative to this `music-minimax-music/`
directory; run the commands from here.

## Defaults (use unless the user says otherwise)

| Setting | Value |
|---|---|
| Server | **`lok-macbookpro-m4.tail54627f.ts.net`** (port 8888, `/mcp/`) |
| Model | **`audio-cpp/MiniMax-Music3-GGUF`** (the loaded model) |
| Mode | **`song`** (the model always sings) |
| Length | **30 seconds** (range 5–240 s) |
| Takes | **1** (`--variations 1`; this model makes one at a time) |
| Flow steps | model default **30** |
| Guidance | model default **1.7** |
| AR guidance | model default **1.5** |
| Top-k | model default **50** |
| Output | WAV, default `./output/minimax-<timestamp>.wav` |
| Seed | unset (random); the used seed is printed; pass `--seed N` to repeat |

**MiniMax-Music3 always sings.** Song mode requires `--lyrics`, and
`--instrumental` is refused by this model. There is no instrumental or sfx mode
on this model; use a different audio model for underscore or sound effects.

## Prerequisites

1. **Node >= 23.6** (runs TypeScript natively; no `npm install` needed).
2. **Remote Unsloth Studio MCP** reachable at
   `http://lok-macbookpro-m4.tail54627f.ts.net:8888/mcp/` (Tailscale MagicDNS;
   currently resolves to `100.99.65.17`). Override the host with `--server HOST`
   or the whole endpoint with `--url URL`.
3. **API key in `REMOTE_UNSLOTH_API_KEY`** — the CLI also falls back to the
   export line in `~/.zshrc`. Do **not** use `UNSLOTH_API_KEY`; that key is
   rejected by this remote server as invalid/expired.
4. **A music-capable model loaded and idle.** Load ahead of time:
   `load_model(kind="audio", model="audio-cpp/MiniMax-Music3-GGUF")`.
   Unsloth Studio lists the model under `chat.loaded` with an `audio_music`
   entry (`song`, 5–240 s, default 30 s). The CLI refuses when no model supports
   the requested mode.

## Standard invocation

```bash
./code.ts \
  --prompt "<genre, instrumentation, tempo, mood and vocal style>" \
  --lyrics "[verse]
<line>
<line>
[chorus]
<line>
<line>" \
  --duration 30 \
  --output "./output/<name>.wav"
```

- `--prompt` describes the **sound**, not the words.
- `--lyrics` carries the words, with `[verse]`, `[chorus]`, `[bridge]` and
  `[outro]` section tags. `--lyrics-file PATH` reads a UTF-8 file instead.
- `--duration` is seconds, 5–240; the model default is 30.
- `--output` accepts a WAV path or an existing directory.
- `--seed N` reproduces a take; the seed is printed with the saved file.
- Press **Ctrl-C** to cancel the run on the server.

### Examples

A 30-second holiday song:

```bash
./code.ts \
  --prompt "Warm cinematic holiday pop, bells, strings, soft synths, bright female vocal" \
  --lyrics "[verse]
Snow is falling on the town
Lights are glowing all around
[chorus]
Welcome to the Snowtown show
Where the winter colors glow" \
  --duration 30 \
  --output "./output/snowtown-song.wav"
```

Lyrics from a file, 60 seconds:

```bash
./code.ts \
  --prompt "Upbeat synth pop with a catchy chorus and warm lead vocal" \
  --lyrics-file "./lyrics.txt" \
  --duration 60 \
  --output "./output/city-lights.wav"
```

Repeat a take exactly:

```bash
# use the seed printed in the "Saved ... seed N" line
./code.ts \
  --prompt "<same style prompt>" --lyrics-file "./lyrics.txt" \
  --duration 30 --seed 42 --output "./output/retake.wav"
```

Tune the sampler (model-specific defaults are 30 / 1.7 / 1.5 / 50):

```bash
./code.ts --prompt "..." --lyrics "..." --duration 30 \
  --steps 40 --guidance 2.0 --ar-guidance 1.5 --top-k 50 \
  --output "./output/tuned.wav"
```

Machine-readable result:

```bash
./code.ts --prompt "..." --lyrics "..." --json
# prints { outputs, clips, group_id, cancel_id, timings }
```

## Options

| Option | Meaning |
|---|---|
| `--prompt`, `--text TEXT` | Style / production description (required) |
| `--lyrics TEXT` | Song lyrics with section tags |
| `--lyrics-file PATH` | Read lyrics from a UTF-8 text file |
| `--instrumental` | No vocals; **refused by MiniMax-Music3** |
| `--mode MODE` | `song` (default); `sfx` needs an sfx-capable model |
| `--output PATH` | WAV path or existing directory |
| `--duration N` | Seconds, 5–240 (default 30) |
| `--variations N` | Takes, 1–4; **MiniMax-Music3 only supports 1** |
| `--seed N` | Fixed seed (0–2147483647) |
| `--steps N` | Flow-matching Euler steps (default 30) |
| `--guidance N` | Transformer CFG scale (default 1.7) |
| `--ar-guidance N` | Autoregressive CFG scale (default 1.5) |
| `--top-k N` | Sampling top-k (default 50) |
| `--model ID` | Music model for Studio to switch to |
| `--server HOST` | Studio host (default `lok-macbookpro-m4.tail54627f.ts.net`) |
| `--url URL` | Full MCP endpoint; overrides `--server` |
| `--token KEY` | API key (default `$REMOTE_UNSLOTH_API_KEY` or `~/.zshrc`) |
| `--json` | Print the result and timings as one JSON object |

## Prompt and lyrics guidance

- **Style prompt:** name the genre, instruments, tempo/energy, mood and vocal
  type ("warm female vocal", "breathy male vocal", "choir"). Keep it to a
  sentence or two.
- **Lyrics:** use short, singable lines; tag sections with `[verse]`,
  `[chorus]`, `[bridge]`, `[outro]`. Put each line on its own line.
- Match the lyric length to `--duration`. A 5–15 s jingle needs one or two
  lines; 30 s fits a verse and a chorus.
- The model always sings, so every run needs lyrics. For an instrumental bed,
  use a different audio model rather than fighting this one.
- One take per run: change `--seed` (or rerun without a seed) for alternatives.
- Write lyrics in the language you want sung; mention the language in
  `--prompt` if it matters.
- Keep proper nouns and brand names simple; the model sings what it is given.

## How it works (from `code.ts`)

1. Reads `REMOTE_UNSLOTH_API_KEY` (env, then `~/.zshrc`) and builds the endpoint
   as `http://<--server>:8888/mcp/` (default server
   `lok-macbookpro-m4.tail54627f.ts.net`), unless `--url` is given.
2. MCP over streamable HTTP: `initialize` (protocol `2025-06-18`) →
   `notifications/initialized` → `studio_status` preflight.
3. Finds a loaded model whose `audio_music` supports the requested mode
   (`song` for MiniMax-Music3), refuses when none is loaded, validates the
   duration against the model's range, and enforces this model's limits
   (lyrics required, no instrumental, one take).
4. Calls `generate_audio` with `workflow: "music"`, `mode`, `text`, `lyrics`,
   `duration_s`, `variations`, `return_media: "link"`, a `cancel_id`, plus
   optional `seed`, `model` and sampler `options`. The Studio reports progress
   every ~2 s; the CLI prints one line per 10% milestone.
5. Downloads each returned clip from `download_url` (the full WAV) with the
   bearer token and writes it to `--output`. Multiple takes become
   `<stem>-1.wav`, `<stem>-2.wav`, ….
6. Prints the saved paths, durations, seeds and per-phase timing:
   `Timing: generate Xs | download Xs | total Xs`.
   With `--json`, also prints `outputs`, `clips`, `group_id`, `cancel_id` and
   `timings`.

The clips also remain in Unsloth Studio's **Audio history**, keyed by clip id.

## Validate the result

```bash
ffprobe -v error \
  -show_entries format=duration:stream=codec_name,sample_rate,channels \
  -of compact "./output/song.wav"
```

Expect `pcm_s16le`, `44100` Hz, 2 channels, and the requested duration
(MiniMax may return a few milliseconds under, e.g. 4.99 s for 5 s).
**Listen to it** before reporting success:

```bash
afplay "./output/song.wav"
```

Check that the vocals are intelligible, the lyrics are the requested ones, the
style matches the prompt, and there is no clipping or long silence.

## Common failures

| Symptom | Fix |
|---|---|
| `HTTP 401 Invalid or expired API key` | Use `REMOTE_UNSLOTH_API_KEY`; restart Claude Code from a fresh terminal so the MCP header expands. |
| `No song-capable audio model is loaded` | `load_model(kind="audio", model="audio-cpp/MiniMax-Music3-GGUF")`. |
| `… always sings; drop --instrumental` | Remove `--instrumental` and add `--lyrics`. |
| `Song mode needs --lyrics` | Add `--lyrics` or `--lyrics-file`. |
| `… makes one take at a time; set --variations 1` | Use one take, or rerun with a new seed. |
| `--duration Ns is outside this model's song range (5–240s)` | Pick a duration in range. |
| `[runtime_stopped]` | Retry once; if it repeats, reload the model. |
| `[out_of_memory]` | Free the GPU or use a smaller/CPU variant. |
| `generate_audio returned an error: … (HTTP 400)` | Read the model's message; it usually names the unsupported setting. |
| Hostname does not resolve | Use `--url http://100.99.65.17:8888/mcp/` or check Tailscale/MagicDNS. |

## Timing expectations (measured)

- 5 s song: **~21 s** total (20.8 s generation, 0.2 s download).
- 30 s default: expect **~1–3 minutes** depending on load.
- 240 s maximum: several minutes; use a Bash timeout of at least **600 s**.

Generation runs on the server; Ctrl-C sends `cancel(kind="audio", id=cancel_id)`.
A model can only run one audio generation at a time.

## Output conventions

- Save WAVs with a descriptive name in the user's target folder (ask if not
  specified); never overwrite an existing file unless asked.
- The CLI forces a `.wav` extension because the server returns WAV; passing
  `.mp3` prints a warning and writes `.wav`.
- Report the output path, duration, seed, and elapsed time.
- Do not use this model for instrumental background music or sfx; it always
  sings. Choose a different audio model for those workflows.
