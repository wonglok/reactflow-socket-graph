# Lessons Learned — Videos (LTX-2.5)

Model: `unsloth/LTX-2.5-GGUF` via Unsloth Studio MCP.
Default: 576 x 1024 portrait, 10 steps, 5 s, 24 fps, MP4 with generated 48 kHz
stereo audio. One render at a time on the server.

Segment settings for this project: generate at ~1.5 s then trim to 1.25 s before
stitching in ffmpeg.

## Accepted patterns
- Write a single flowing present-tense paragraph (4–8 sentences) covering the
  6 elements: establish the shot (real cinematography terms + lens) → set the
  scene (one coherent light logic, palette, texture) → describe the action with
  strong present-tense verbs → define the character (age/hair/clothing/emotion
  via physical cues) → identify camera movement (and how the subject looks after
  the move) → describe the audio (ambience, foley, music or "no music",
  dialogue in quotes).
- One continuous shot per generation; LTX will not honor cuts/montage inside a
  single clip.
- Image-to-video: pass `--first-frame`; prompt ONLY what changes (subject motion
  and micro-expressions, camera movement, environmental shifts, synchronized
  audio). Do not re-describe what is already visible.
- Match clip size to the first frame's aspect ratio; use trained portrait size
  704x1280 when best quality matters (576x1024 works but warns).
- Keep guidance at the distilled default 1 (higher stiffens motion); for
  troubleshooting keep CFG ~3.0–4.2 and one camera move per shot.
- "Show, don't label": observable details (golden rim light on dust motes,
  shoulders slumping) over vague adjectives (beautiful, sad, chaotic).
- Pace beats explicitly ("she pauses for a beat", "a moment of silence").
- Prevent unwanted generic score by naming room tone/foley or stating "no music".
- Keep on-screen text short; complex spelling is added in post-production.
- Validate with `ffprobe` (codec h264, aac audio, size, fps, duration) AND look
  at extracted frames (identity, motion, hands, faces, background stability,
  flicker) before reporting success.
- Use unique per-segment slugs; update segment-video/index.html as you go.

## Rejected patterns
- Comma-separated tag lists ("cinematic, 4k, masterpiece") and numbered bullet
  shot lists ("1. Wide shot, 2. Close-up") — they confuse the model.
- Multiple cuts / scene changes / montage instructions inside one generation.
- Conflicting camera directions or mixed lighting logic in one shot (causes
  jitter/warp).
- `--last-frame` on LTX-2.5 — it only takes a first frame.
- `--ref` / `--reference` on LTX-2.5 — it does not support reference images.
- Passing both `--seconds` and `--frames`; frame counts must be 8n+1.
- Width/height not multiples of 64.
- CFG set too high (stiff motion / warping).
- Reporting success without playing/looking at the clip.
