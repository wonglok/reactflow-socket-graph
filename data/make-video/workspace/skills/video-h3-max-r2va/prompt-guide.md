# MiniMax-H3 Reference-to-Video (R2VA) Prompting Guide

MiniMax-H3 is MiniMax's open omni-modal video model: it generates **video and native 32 kHz stereo audio together** in one pass, with no separate audio switch. This guide is for the **References mode** (`ref2va` / `ref2va_pruned`), where uploaded reference images and audio *guide* generation without acting as frame anchors. Use R2VA whenever you have identity photos, product/location stills, voice clips, or a music clip to carry into a new shot. Clips run **5.2–14.4 s at 24 fps** (124–345 frames in steps of 17). If you need a strict first or last frame, that belongs to the keyframe (`fl2va`) path; text-to-video and first-frame animation live in the sibling `video-ltx2.5` skill. You must **name every reference by tag in the prompt text** — uploading a file alone does not bind it.

---

## 1. Quick Rules

| Tag | What it refers to | Limit (Unsloth MCP) |
| :--- | :--- | :--- |
| `<Picture N>` | Reference image (identity, wardrobe, location, product, style) | Up to **9** (`<Picture 1>` … `<Picture 9>`); aspect ratio between **1:4 and 4:1** |
| `<Audio N>` | Reference audio: voice or score (WAV or MP3) | Up to **3** (`<Audio 1>` … `<Audio 3>`); requires at least one reference image — audio cannot be the only reference |
| `<Subject N>` | A reusable subject you define in the prompt (person, object, place, sound) | As many as needed — never renumber once assigned |

* **Numbering is independent per category and follows upload order within that category.** Picture and Audio counts do not share an index: `<Picture 1>` and `<Audio 1>` are separate first items.
* Tag syntax uses a **space before the index**: `<Picture 1>`, not `<Picture1>`. Same for `<Subject 1>`, `<Audio 1>`.
* **No `<Video N>` tags here.** Unsloth MCP R2VA does not accept reference videos, so video-editing and video-continuation setups are not available in this environment (the fixed edit sentence `The target video is an edited version of <Video 1>.` is context only).
* **Keyframes and references cannot be combined.** In R2VA, treat every image as a reference — never assume an uploaded photo becomes the opening frame.
* Headings are **not required** for the model to understand a prompt — plain natural language works. The six-part structure below is a reliable authoring checklist, especially when you have multiple references.
* No negative prompt is needed for basic use (a `--negative` exists for special cases).
* Start at **20 steps, 864 × 480**, guidance is distilled (about 1.0; do not crank it like CFG), any seed. Larger sizes: 1344 × 768, 1536 × 672; portrait 480 × 864, 544 × 960, 768 × 1344; square 1024 × 1024.

---

## 2. The Six-Part Authoring Structure

Write your prompt as these six labelled blocks. Each block is short; the guide below shows one excerpt per part.

1. **`subject_definitions:`** — Name every reusable subject and audio reference before describing action. Give each picture/audio tag exactly one job.

   > `<Subject 1> is the night-shift editor whose facial identity, short dark hair, navy overshirt, and body proportions come from <Picture 1>. <Audio 1> is the voice-timbre reference for <Subject 1> (S1); it provides vocal tone and pacing only; do not copy its words.`

2. **`summary:`** — A production brief, not a plot synopsis. State the deliverable and assign each asset one clear job. **Open with a bracketed task-type prefix** (see Section 3); combine with `+` if needed, never repeat a type.

   > `[reference generation] A single continuous shot of <Subject 1> in the rainy office from <Picture 2>, speaking one line in the voice timbre of <Audio 1>.`

3. **`retention_analysis:`** — Separate hard constraints from soft references. Use the exact enum for each modality (see Section 4), list which shots each subject appears in, and write the concrete features to keep or allow to change.

   > `<Subject 1> (appears in [Shot 1]): fully_preserved - retain facial identity, short dark hair, navy overshirt, body proportions.`

4. **`detailed_description:`** — Shot-by-shot visible and audible plan: shot size and composition; subject position and first-appearance identity cues; **one main action**; a visible change in expression, posture, light, or object state; camera move or explicit static camera; sound and dialogue for that shot. The first shot needs no timestamp; later shots start a new line with `[Shot2] At 00:04.000, cut to …` where the timestamp marks the cut. Keep every action physically possible in its interval.

   > `Medium shot, static camera, slow rain on the window behind <Subject 1>. <Subject 1> (S1) says in a low, tired voice, <d>[English] I thought the rain had stopped.</d> He closes the laptop and the screen light fades from his face.`

5. **`overall_soundscape:`** — Diegetic scene sound only: room tone, rain, footsteps, cloth, props, impacts. Specific sounds beat "cinematic ambience"; keep dialogue out of this block.

   > `Steady rain against glass, low refrigerator hum, a soft laptop-lid click, fabric rustle as he shifts in the chair.`

6. **`non_diegetic_music:`** — Audience-only score: instrument, tempo, emotional direction, mix level, and where it changes. Or write `N/A` / "no non-diegetic music".

   > `Sparse solo piano, slow, melancholic, quiet under the dialogue, fades out after the final word.`

---

## 3. Task-Type Prefix Table

Place one bracketed prefix at the very start of `summary:`. Combine with `+` (e.g. `[reference generation + audio reference]`), never repeat the same type twice. There are exactly six:

| Prefix | Meaning | Typical R2VA use |
| :--- | :--- | :--- |
| `keyframe completion` | An image is a concrete frame anchor (first frame, keyframe, last frame) | Not usable in R2VA — this is the `fl2va` path |
| `reference generation` | The asset guides generation without being a frame or an edited source | Character, product, location, or style stills |
| `video editing` | Edit an existing target video | Requires a reference video — not available via Unsloth MCP R2VA |
| `video continuation` | Continue from existing video | Requires a reference video — not available via Unsloth MCP R2VA |
| `audio reuse` | The same audio signal is reused in full or in part | Exact soundtrack, song segment, or voice dub carried in |
| `audio reference` | Only style, timbre, content, beat, or continuity is referenced; nothing copied | Voice-timbre or music-style guidance |

For an edit, the summary must begin with the fixed sentence `The target video is an edited version of <Video 1>.` — note that this is not usable in Unsloth MCP R2VA because reference video is not accepted.

---

## 4. Retention Analysis Enums

Use the **exact** enum from the matching column. The two sets are distinct: only `weak_reference` is shared between visual and audio.

| Visual marker | What it locks | Audio marker | What it locks |
| :--- | :--- | :--- | :--- |
| `fully_preserved` | Identity, product geometry, clothing, layout, or keyframe stays stable | `fully_copy` | The complete source audio becomes the complete final track (summary must use `audio reuse`) |
| `partially_preserved` | Keep selected features, allow named changes | `partially_copy` | Part of the timeline or certain layers are copied, added, or replaced |
| `attribute_transfer` | Move an action, expression, outfit, or trait to a different target | `reference` | Nothing copied — only timbre, rhythm, music style, dialogue content, or texture (summary must use `audio reference`) |
| `weak_reference` | Only broad mood, palette, framing, or pace | `weak_reference` | Broad similarity of category or atmosphere only |

Always list the shots each subject appears in and spell out the concrete retained or editable features. Example:

> `<Subject 1> (appears in [Shot 1], [Shot 2]): fully_preserved - retain facial identity, short dark hair, navy overshirt, body proportions. <Picture 2> (appears throughout): partially_preserved - keep counter layout and window position; allow lighting to shift to warm evening.`

---

## 5. Shot-Writing Rules & Dialogue

* **Show, don't label.** Replace vague adjectives with what is visible or audible: "her jaw tightens and she looks down" rather than "she is sad".
* **One main action per shot.** Match the amount of action to the clip duration. Four seconds is enough to cross a small room and sit — not to enter, remove a coat, make tea, answer a call, cross the room, sit, speak, and react.
* **State must-keep constraints positively**: "camera stays fixed", "identical face and wardrobe", "lips closed", "product label faces camera".
* **Every shot needs a camera instruction** — a named move ("slow dolly-in to a medium close-up") or an explicit "static camera".
* **First shot:** no timestamp needed; establish shot size, subject position, and identity cues on first appearance.
* **Later shots:** `[Shot2] At 00:04.000, cut to a close-up of …` — the timestamp marks the cut. Re-establish framing and re-identify subjects after each cut.
* **Dialogue convention:** attach a consistent speaker ID `(S1)`, `(S2)` to each speaking subject and wrap the line in `<d>...</d>` with a language tag. These wrappers are conventions, not API requirements, but they keep multi-speaker clips clean.

  > `<Subject 1> (S1) says in a low, tired voice, <d>[English] I thought the rain had stopped.</d>`

* **Audio drives lip-sync.** H3 generates audio jointly, so dialogue timing, ambient sound, and music written in the prompt steer lip movement and sound design. Give a speaking line enough shot time to finish naturally.

---

## 6. Soundscape vs Non-Diegetic Music

| Block | Contains | Does not contain |
| :--- | :--- | :--- |
| `overall_soundscape:` | Diegetic sound from the scene — room tone, weather, footsteps, cloth, props, impacts, non-verbal effort | Dialogue lines (put those in `detailed_description:`) |
| `non_diegetic_music:` | Audience-only score — instrument, tempo, emotional direction, mix level, where it enters/stops; or `N/A` | Scene sounds |

Be specific: "distant traffic through a single-pane window and a dripping tap" beats "cinematic ambience". If you want no score, say "no non-diegetic music" explicitly.

---

## 7. Copy-Paste Templates & Examples

### Template: Six-Part Skeleton (images + audio)

```text
subject_definitions: <Subject 1> is the [role] whose [identity features, hair, wardrobe, body proportions] come from <Picture 1>. <Audio 1> is the [voice-timbre / music] reference for [subject or scene]; it provides [timbre and pacing / style and tempo] only; do not copy its words.
summary: [reference generation + audio reference] A [duration]-second [shot type] of <Subject 1> [main event] in the [place from <Picture N>], with [audio job].
retention_analysis: <Subject 1> (appears in [Shot 1]): fully_preserved - retain [face, hair, outfit, proportions]. <Picture 2> (appears throughout): partially_preserved - keep [layout, key features]; allow [named change]. <Audio 1>: reference - [timbre only / style only], nothing copied.
detailed_description: [Shot 1] [Shot size], [camera]. <Subject 1> [position and identity cue]. [One main action with a visible change]. [Sound/dialogue in this shot].
overall_soundscape: [Room tone], [specific foley], [weather or props].
non_diegetic_music: [Instrument, tempo, mood, mix] or N/A.
```

### Example A: Character Identity + Voice Reference

> `subject_definitions:` `<Subject 1> is the night-shift editor whose facial identity, short dark hair, navy overshirt, and body proportions come from <Picture 1>. <Audio 1> is the voice-timbre reference for <Subject 1> (S1); it provides vocal tone and pacing only; do not copy its words.`
>
> `summary:` `[reference generation + audio reference] A 6-second continuous shot of <Subject 1> at a cluttered editing desk at night, speaking one short line in the voice timbre of <Audio 1>.`
>
> `retention_analysis:` `<Subject 1> (appears in [Shot 1]): fully_preserved - retain facial identity, short dark hair, navy overshirt, body proportions. <Audio 1>: reference - vocal timbre and pacing only; no words copied.`
>
> `detailed_description:` Medium close-up, slightly low angle, camera slowly dollies in from chest height to a tight frame. <Subject 1> sits at a desk lit by a single cool monitor, face half-lit from screen glow, shoulders slumped. He rubs his eyes, then looks toward the camera and says in a low, tired voice, `<d>[English] I thought the rain had stopped.</d>` His lips close, he exhales, and his gaze drops back to the screen. Camera comes to rest with his face centered.
>
> `overall_soundscape:` Steady rain against glass, low computer-fan hum, a soft chair creak as he shifts, quiet fabric rustle.
>
> `non_diegetic_music:` No non-diegetic music.

### Example B: Character + Scene + Wardrobe References (3 Pictures, Multi-Cut)

> `subject_definitions:` `<Subject 1> is the cyclist whose facial identity, build, and hair come from <Picture 1>. <Picture 2> is the location reference for the rain-slick alley; keep its narrow passage, overhead cables, and neon sign positions. <Picture 3> is the wardrobe reference for <Subject 1>'s mustard rain jacket and black messenger bag, worn over the outfit in <Picture 1>.`
>
> `summary:` `[reference generation] A 9-second two-shot sequence of <Subject 1> stopping in the alley from <Picture 2>, wearing the jacket from <Picture 3>, and meeting a second rider.`
>
> `retention_analysis:` `<Subject 1> (appears in [Shot 1], [Shot 2]): fully_preserved - retain facial identity, build, hair; partially_preserved - wardrobe replaced by the mustard rain jacket from <Picture 3>. <Picture 2> (appears throughout): fully_preserved - keep alley layout, overhead cables, neon sign positions, wet ground.`
>
> `detailed_description:` `[Shot 1]` Wide tracking shot from behind as <Subject 1> rides a bicycle into the narrow alley, rain streaking through neon reflections, and brakes to a stop beside a shuttered doorway. Static camera holds on the alley as the bike skids to a halt and <Subject 1> plants one boot on the wet asphalt. `[Shot2] At 00:04.000, cut to a` medium close-up of <Subject 1> face and shoulders in the mustard rain jacket, rain dripping from the hood; <Subject 1> wipes rain from his eyes and turns his head toward an approaching headlight. A second rider in a dark helmet rolls into frame behind him and stops.
>
> `overall_soundscape:` Steady rain on metal awnings, bicycle tire hiss on wet asphalt, a brake squeak, chain rattle, water draining from a gutter.
>
> `non_diegetic_music:` Low, pulsing synth drone, 90 BPM, tense but restrained, enters under Shot 1 and holds steady through the cut.

### Example C: Music / Score Reference (Audio Reuse or Audio Reference)

> `subject_definitions:` `<Subject 1> is the dancer in the white linen shirt whose facial identity, hairstyle, and proportions come from <Picture 1>. <Picture 2> is the studio reference: pale concrete walls, tall window on the left, bare wooden floor. <Audio 1> is the music reference; its beat, tempo, and arrangement are used for on-screen movement timing.`
>
> `summary:` `[reference generation + audio reference] An 8-second single continuous shot of <Subject 1> dancing alone in the studio from <Picture 2>, movements timed to the rhythm of <Audio 1> without copying its audio signal.`
>
> `retention_analysis:` `<Subject 1> (appears in [Shot 1]): fully_preserved - retain facial identity, hairstyle, white linen shirt, proportions. <Picture 2> (appears throughout): fully_preserved - keep concrete walls, tall left window, bare wooden floor. <Audio 1>: reference - rhythm, tempo, and energy only; a new instrumental track is generated in the same style.`
>
> `detailed_description:` Medium-wide shot, static camera at floor level. <Subject 1> stands centered in the light from the tall window, shoulders relaxed, then steps right and lifts one arm in time with the beat. On the next accent, <Subject 1> pivots across the floor, shirt hem swinging, and settles into a loose stance facing the window as dust drifts through the sunbeam. Camera stays fixed throughout; no other people enter.
>
> `overall_soundscape:` Quiet room tone, bare feet sliding and tapping on wooden floor, soft cloth rustle with each turn.
>
> `non_diegetic_music:` Upbeat melodic house, 118 BPM, warm synth chords and a light clap on beats two and four, mixed loud and clear as the main track, building slightly in the second half.

*(For an exact soundtrack match instead, change the prefix to `audio reuse`, set `<Audio 1>: fully_copy - complete source audio becomes the final track`, and write `non_diegetic_music: The track from <Audio 1> plays unaltered at full mix, synced to the movement timing.`)*

---

## 8. Common Mistakes & Troubleshooting

1. **Uploading without tagging.** A reference that is never named in the prompt is not bound. Every uploaded `<Picture N>` and `<Audio N>` must appear in the text.
2. **Letting one asset do everything.** "Use Picture 1 as reference for everything" gives an unlimited job. Name the feature each asset supplies: face, outfit, room layout, product geometry, motion, voice timbre.
3. **Mismatched summary prefix and retention enum.** `fully_copy` requires `audio reuse`; `reference` requires `audio reference`. Make the prefix and the audio marker agree.
4. **Treating a reference image as a keyframe.** R2VA cannot combine first/last frames; an identity photo is reference, not an opening frame. Use the `fl2va` path for actual keyframes.
5. **Piling on actions.** Three or four beats crammed into 5 seconds break down. Trim to one main action per shot and match the action amount to duration.
6. **Renumbering labels.** Assign `<Subject 1>`, `(S1)`, `<Picture 1>` once and keep them consistent across all six blocks.
7. **Leaving unused definitions.** A prompt with one image does not need fake `<Audio 1>` lines or empty `<Subject 2>` blocks. Delete anything you do not use.
8. **Vague or negative instructions.** "Cinematic ambience", "not blurry", "don't move the camera" underperform compared with specific sounds and positive state: "distant traffic and a dripping tap", "camera stays fixed".

| Symptom | Likely cause | Fix |
| :--- | :--- | :--- |
| Reference identity drifts | Picture not tagged, or job unclear | Tag `<Picture N>` in `subject_definitions:` and retention; use `fully_preserved` and name face/hair/wardrobe explicitly |
| Wrong reference drives the scene | Too many assets with overlapping jobs | Give each `<Picture N>` exactly one job; move style or wardrobe to a separate picture |
| Mouth moves but no speech | Dialogue missing from the shot or too long for the shot | Put the line in `<d>...</d>` inside that shot's description with a `(S1)` speaker ID; shorten the line |
| Audio copied when you only wanted style | Marker/prefix mismatch | Use `reference` + `audio reference`; write "do not copy its words / audio signal" in definitions |
| Wanted exact music, got a new track | Used `reference` instead of `fully_copy` | Switch to `fully_copy` + `audio reuse` |
| Action never completes | Too many beats inside one shot | Keep one main action per shot; add a cut or lengthen within the 124–345 frame range |
| Motion feels chaotic | Multiple camera moves or conflicting directions in one shot | One camera instruction per shot, or explicit "static camera" |
| No sound / generic ambience | Empty soundscape or vague wording | Name specific diegetic sounds; state `non_diegetic_music:` explicitly as a cue or `N/A` |

**Settings & iteration.** Keep **steps 20**, guidance at the distilled default (**~1.0**; H3 is not a CFG model — do not crank guidance), **24 fps**, and duration as **124–345 frames in 17-frame steps** (124, 141, 158, 175, 192, 209, 226, 243, 260, 277, 294, 311, 328, 345). Draft at **864 × 480** and iterate **one constraint at a time**. Before accepting a clip, check identity, action completion, dialogue timing, and what the final frame looks like if you plan to cut from it. Once the prompt is settled, re-render the winner at a larger size (up to 1344 × 768 or 1536 × 672; portrait 480 × 864, 544 × 960, 768 × 1344; square 1024 × 1024) or with the chosen seed.
