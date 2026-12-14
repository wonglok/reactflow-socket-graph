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

## Findings — idea-003, step 4.0 (segment plan / video prompts)

Planning only — no clips rendered in this step.

Accepted (worked first try):
- One unique image-to-video prompt per segment, written as a single flowing
  present-tense paragraph that describes **only what changes** from the start
  frame: subject motion and micro-expression, one camera move, one environmental
  shift, plus the audio. The still is never re-described — `--first-frame`
  already carries the set, wardrobe and lighting.
- One continuous shot per clip: no cuts, no montage, one camera direction
  ("slow push-in", "crane up past the crowd", "tilt with the ship"), matching
  the LTX-2.5 rule set.
- Beats are paced explicitly ("pauses for a beat", "two small balancing steps",
  "one slow, deliberate squeeze") because the clips are only ~1.5 s long and a
  single readable action fits — the mallet blow, the bucket rising, the door
  slamming, the dove leaving the hand.
- Every prompt names its audio as room tone and foley and states "no music and
  no spoken words": the step 7.0 song carries all the words, so a generic
  generated score would fight the music bed. Room tone stays diegetic — dry
  wind, creaking planks, drumming rain, hooves on wet earth, lapping water.
- Duration contract: 16 segments × 1.5 s generated, trimmed to 1.25 s each in
  step 9.0 = 20.00 s of finished song, over the 15 s minimum with margin.

Rejected / failure found this run:
- Do not write dialogue into segment prompts. The song covers the audio, so
  spoken lines would be buried and would force odd lip movement in a 1.5 s clip;
  the plan keeps lips closed and lets the lyrics tell the story.
- Do not put two actions or two camera moves in one segment ("he waves and then
  walks away while the camera cranes and pans") — that is the jitter/warp
  pattern the video lessons already warn about. Each segment gets one beat.

### Re-run verification — idea-003, step 4.0 (segment plan)

- Step 4.0 was re-executed after the faces / clothes / places sheets were
  rebuilt. Nothing in the plan had to change: every referenced slug (6 hero
  units, 10 faces, 10 wardrobe sheets, 6 places = 32 files) still exists on
  disk, all 16 start-frame prompts and all 16 video prompts are unique, and
  re-rendering `build/_temp/build-segment-plan.mjs` produced a byte-identical
  `build/segment-plan/index.html` (shared nav kept, 16 cards).
- Rule: keep the plan in `build/_temp/segment-plan.json` and render the sheet
  from it — a re-run is then a cheap idempotent diff instead of a rewrite, and
  steps 5.0–9.0 keep consuming stable slugs.
- Rule: before publishing the plan, validate every reference path on disk
  (hero → place → face → wardrobe) and assert unique segment slugs; a missing
  wardrobe PNG is the easiest way to break step 5.0 silently.
- Rule (automated): `build/_temp/verify-segment-plan.mjs` runs the whole gate in
  one pass — inputs exist, all 32 reference paths resolve, start-frame and video
  prompts are present and unique, trimmed total ≥ 15 s, cards == segments, shared
  nav ≥ 12 links — then re-renders the sheet from the JSON and logs every 10%.
  It is idempotent: a clean re-run leaves `segment-plan/index.html` unchanged.
