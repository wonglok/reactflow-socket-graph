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
