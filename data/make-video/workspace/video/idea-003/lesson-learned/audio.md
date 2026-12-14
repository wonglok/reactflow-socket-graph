# Lessons Learned — Audio (MiniMax-Music3)

Model: `audio-cpp/MiniMax-Music3-GGUF` via Unsloth Studio MCP.
Default: song mode, 30 s, one take, PCM 16-bit 44.1 kHz stereo WAV.

## Accepted patterns
- Two separate inputs: `--prompt` = the SOUND (genre, instrumentation, tempo,
  mood, vocal type), `--lyrics` = the WORDS with `[verse] [chorus] [bridge]
  [outro]` section tags. Keep musical/production instructions out of the lyrics.
- Prefer the 3-part structured caption (~250–400 words): Global Metadata
  (genre/subgenre, tempo/key or feel, emotional progression, listening scenario,
  production profile) + Vocal Details (gender & timbre, sectional delivery,
  harmonies, vocal FX) + Arrangement (instruments, section-by-section evolution,
  groove/bass/percussion, textures/spatial FX).
- Always state vocal gender & timbre explicitly — unspecified vocals are the #1
  cause of instrumental drift / voice morphing.
- Lyrics: each `[Section]` tag alone on its own line; keep lines 6–12 syllables;
  use `##` on the line before a big energy lift (chorus/drop), sparingly.
- Match lyric length to `--duration`; duration is an upper bound — write a full
  song's worth of sections for longer tracks.
- For this project: sing a happy hook at the beginning of the lyrics.
- Keep proper nouns/brand names simple; state the language in `--prompt` if it
  matters.
- Recommended sampler defaults: steps 30 (to 40), guidance 1.5–2.2 (default
  1.7), top-k 50; keep text encoder (BF16) and VAE unquantized.
- Validate with `ffprobe` (pcm_s16le, 44100 Hz, 2 channels, duration) AND
  listen with `afplay`: intelligible vocals, correct lyrics, matching style, no
  clipping or long silence.
- Save WAVs with descriptive unique slugs; update lyrics/index.html after
  generation.

## Rejected patterns
- `--instrumental` / sfx — refused by MiniMax-Music3; it always sings. Use a
  different audio model for instrumental underscore or sound effects.
- `--variations` > 1 — this model makes one take at a time (rerun with a new
  seed instead).
- Song mode without `--lyrics`.
- Durations outside the 5–240 s range.
- Lyric text on the same line as a `[Section]` tag (model drops those words).
- Run-on lines (>12 syllables) that get compressed into rushed phrasing.
- Conflicting genre keywords (dubstep + jazz + metal + bossa nova) — muddy mix;
  specify frequency separation instead.
- Guidance above ~3.5 — metallic artifacts / harsh vocal distortion.
- Claiming a `.mp3` output — the CLI forces `.wav`.
- Reporting success without listening to the track.

## Findings from step 7.0 (idea-003 — "The Covenant of the Rain", 20.00s cut)

### Accepted (take 02 — `song-covenant-of-the-rain-hook-t02`, seed 187137559)
- **Happy hook first only if you say so.** The take that opened with a 6-line
  `[Chorus]` and a cinematic 118 BPM caption (take 01) spent its first 6.5 s on
  ad-libs ("Ha! Ha!", "Shhh!") and near-silence; the vocal only arrived at
  9.5 s. Adding "132 BPM … the lead vocal enters on the very first bar after a
  one-bar drum and clap pickup — no long instrumental intro, no count-in" plus
  "no ad-libs, no shouts, no laughter, no spoken interjections, no whispering"
  moved the first sung word to **0.00 s**.
- **Singing rate is ~4–5 s per line** at these tempos, so a 20 s bed carries
  roughly two hook lines and a 26 s take finishes about three. Write the hook
  first, keep the sung set short (6 lines here) and never expect a full
  verse-chorus-bridge arc to fit inside the segment-plan length.
- **mlx-whisper read-back is the cheapest objective lyric QA.**
  `mlx_whisper --model mlx-community/whisper-large-v3-turbo --output-format srt
  <cut>` returns the sung words *and* the vocal-entry timestamp, which is what
  the "happy hook first" rule actually needs to be checked against. It caught
  take 01's missing lyrics in one pass.
- **The model output peaks at ~0 dBFS with `Flat factor: 0.00`** — full scale
  but not flat-topped, i.e. no clipped samples. Encode the delivered mp3 with a
  `volume=-1dB` safety gain anyway: lossy encoding overshoots the source peak.
- **Cut to the segment-plan length with a musical fade**: `-t 20 -af
  volume=-1dB,afade=t=out:st=18.5:d=1.5` gives an exactly 20.000 s bed that
  drops onto a 16 x 1.25 s timeline.
- **Generation cost:** 24 s take = 10.2 min while the GPU was shared with an
  image job, 26 s take = 7.2 min. Budget ~5–10 min per take and run it as a
  background task.

### Accepted (Unsloth Studio plumbing)
- One model at a time is the default: `load_model` evicts the other slot and
  **cancels the other node's in-flight generation** (image job dies with
  `Diffusion generation was cancelled (HTTP 409)`, audio job with
  `HTTP 499`).
- Fix: `PUT /api/settings/multi-model {"mode":"fit"}` with the bearer token,
  then `load_model` with `"alongside": true`. From then on the evicted list is
  empty and the image model and the music model run side by side
  (`GET /api/settings/multi-model` reports `enabled/mode`). The setting takes
  effect on the **next** load — one eviction still happens if the other model
  was loaded before it was turned on.
- `m1max64g-lok` (the configured fallback) has Unsloth Studio running but
  bound to localhost with agent access off, so it refuses `:8888` over
  Tailscale — do not wait for it.

### Rejected (take 01 — `song-covenant-of-the-rain-hook-t01`, seed 1377374517)
- Long first `[Chorus]` + cinematic caption → 6.5 s of intro/ad-libs, vocal at
  9.5 s, only 3 of 11 written lines sung inside 24 s. Kept on disk as the
  documented alternate take, never shipped.
