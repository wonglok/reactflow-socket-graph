# Lessons Learned — Images (FLUX.3 Klein)

Model: `unsloth/flux-3-image-klein-GGUF` via Unsloth Studio MCP.
Default: 576 x 1024 portrait, 10 steps, CFG = 1, PNG output.

Art style (all images): high-end 3D animated feature film still, stylized 3D CG
render; caricatured, appealing proportions; soft rounded sculpted forms; large
expressive eyes with glossy catch-lights; smooth skin with subtle subsurface
scattering; tactile stylized materials with simplified fabric folds and sculpted
hair clumps; rich cinematic lighting with soft global illumination, warm bounce
light, volumetric atmospheric depth, gentle color in the shadows; 35mm cinematic
lens, shallow depth of field, vibrant harmonious palette, clean silhouette
reads, ultra-detailed 8k render.

## Accepted patterns
- Dense descriptive prose (100–200 words), natural cohesive sentences, one scene.
- Structure the prompt in order: medium & framing → primary subject & placement
  → environment/secondary elements → lighting (source/direction/quality) →
  camera/optical characteristics → quoted text if any.
- Describe scene, pose, framing, lighting and background explicitly
  ("full body from head to boots", "plain seamless white studio background").
- Name each character and its position ("left: ...; right: ...") when composing.
- For references/edit mode: `--init` first image is the hero/base; add `--ref`
  for each extra character/outfit/style; refer to them by selection order
  ("the subject from the first image").
- State exactly what changes AND what must stay unchanged (keep the same face,
  hair, pose and armor design). Physical integration of shadows/reflections/
  color spill to match the base lighting.
- Use the correct resolutions: characters-faces 512x512; characters-clothes,
  segment-frame-image, segment-video 576x1024 (multiples of 16).
- Face portraits follow the high-trust formula: eye-level MCU, Duchenne smile,
  direct eye contact with catchlights, open/relaxed pose, approachable styling
  in muted tones, soft diffused key light, authentic skin texture, 85mm f/2.0.
- Use a unique slug per generated image; update the relevant index.html after
  every generation; save PNGs with descriptive names; never overwrite.
- Validate with `sips -g pixelWidth -g pixelHeight` AND visually read the image
  (identity, pose, hands, background, all requested figures present).

## Rejected patterns
- Comma-separated keyword/tag spam and quality buzzwords ("photorealistic, 8k,
  masterpiece, ultra-detailed, best quality, trending on artstation").
- Negative prompts — FLUX.3 runs at CFG = 1 and does not support them; state
  everything positively ("crisp focus across an empty plaza", not "no blur").
- Artist name-dropping; describe medium/texture/palette instead.
- `--ref` without `--init` (text-to-image takes prompt only).
- Sizes that are not multiples of 16.
- Plastic/airbrushed/overly glossy skin or hard, distracting shadows/patterns.
- Reusing the same file slug for different generations.
- Reporting success without looking at the image.

## Findings — idea-003, step 1.0 (promotion-sheet hero units)

Run: 6 hero-unit stills (dove, ark, gathering, deluge, olive leaf, rainbow
covenant), FLUX.3 Klein text-to-image, 576x1024, 14 steps, CFG 1, server
`lok-macbookpro-m4`. 5/6 accepted on the first render; hero-04 needed a v2.

Accepted (worked first try):
- One hero still per promotional item, each with its own unique slug, saved as
  `promotion-sheet/<slug>.png`; index.html rebuilt after **every** image.
- Ordered prose exactly as in the guide (medium & framing -> subject &
  placement -> environment -> lighting with direction -> camera/optics) gave
  readable compositions and the intended art style with no extra styling words.
- Naming sides explicitly ("two lions left beside two gazelles; wolves right
  beside sheep") produced the requested pairs in the right places with no
  merging — text-only prompts cannot name references, so spatial wording is
  what does the work.
- Describing the background as simple and seamless ("deep warm-gold void of
  drifting light motes", "clean post-storm sky") keeps attention on the hero and
  avoids clutter in the portrait crop.
- Portrait 576x1024 at 14 steps is the right size for a promotional sheet; all
  six files verified with `sips` at exactly 576x1024 and read visually.
- Generation is ~30-48 s per still when the server is free; one render at a
  time means a retry loop that waits on "already generating" is required when
  other nodes also share the model.

Completion pass (step 1.0 re-run, promotion-sheet):
- The node re-ran with 5 of 6 hero stills already on disk. The driver's
  "skip <slug> (already present)" branch is correct behaviour — do not
  re-render an accepted image just because the node ran again; re-read and
  re-QA the existing PNGs instead.
- An interrupted run leaves the sheet at a partial count (5/6, progress 83%)
  with a pending card and no PNG. Restarting the driver for the single missing
  slug (`node driver.mjs <slug>`) regenerates only that item and rebuilds the
  index, so the sheet self-heals without touching accepted work.
- All six hero units verified with `sips` at exactly 576x1024 and read visually
  before the sheet was declared complete; hero-06 (rainbow covenant) rendered
  correctly first try with the family of eight, the arching rainbow, the dove
  on the tallest figure's shoulder and no on-screen lettering.

Rejected / failure found this run:
- **FLUX.3 paints cinematic noun phrases as literal on-screen text.** The
  hero-04 prompt contained "an enormous shaft of storm light breaks through the
  churning overcast"; the model rendered a title card reading **"STORM LIGHT"**
  across the top of the frame. Fix: keep short evocative noun phrases out of the
  prompt when they could read as a title, describe the light physically instead
  ("an enormous shaft of pale daylight", "cold blue daylight striking from
  behind the vessel"), and state the desired state positively ("the sky, sea and
  hull carry only texture and light, unlettered and clean").
- Never overwrite a rejected render to hide a defect: the fix was saved under a
  new slug (`hero-04b-the-deluge-v2`) and the bad v1 was marked in the sheet.
- Do not trust the driver's exit for QA — the "STORM LIGHT" defect only appeared
  when the PNG was actually opened and looked at.
- A running driver from another node holds the single image slot; a fixed 20 s
  retry back-off on "already generating" was needed (20 s is enough, shorter
  naps just burn attempts).

## Findings — idea-003, step 2.2 (characters-clothes wardrobe)

Run: 10 wardrobe stills (Noah, Naamah, Shem, Ham, Japheth, Miriam, Keturah,
Zara, Bala, Eldad), FLUX.3 Klein text-to-image, 576x1024, 14 steps, CFG 1,
server `lok-macbookpro-m4` (fallback `m1max64g-lok`). 10/10 accepted.

Accepted (worked first try):
- A wardrobe prompt is its own medium: state the framing first ("full-length
  wardrobe reference still, portrait framing"), then the pose that clears the
  garment ("arms held slightly clear of his sides so the entire outfit reads
  from head to sandals"), then every garment layer in the order it is worn
  (underlayer -> tunic/dress -> belt -> outer layer -> footwear), then the
  background and light.
- "Plain seamless warm sandstone studio backdrop" + soft even key light keeps
  the read on the fabric and prevents the backdrop from competing with the
  costume; a "gentle shadow beneath his hem" grounds the figure.
- Keeping the same closing style sentence (caricatured proportions, sculpted
  fabric folds, 35mm shallow depth of field, "unlettered and clean") across all
  ten files is what makes the wardrobe sheet look like one production.
- Distinct silhouettes and palettes per character (undyed wool + pitch apron,
  grey apron over clay linen, indigo work tunic, plum dress + chevron mantle,
  crimson robe with gold hems, teal stripe robe) keep the family and the
  townsfolk instantly readable even at thumbnail size.
- One generation per file with a unique slug (`clothes-<name>-<trait>`); the
  index sheet was rebuilt after every single image and the shared nav stayed at
  the top.

Rejected / failure found this run:
- **A second driver (or a stale request) holds the single image slot.** Noah's
  first eight attempts all returned "already generating an image" every ~20 s;
  the run only progressed once the slot freed. Fix: keep the retry loop at
  ~20 s back-off with up to 40 attempts and never treat the busy message as a
  prompt failure.
- Do not regenerate a good file: an existing slug is skipped unless `--force`,
  so a re-run of the driver is idempotent and cannot silently replace a QA'd
  wardrobe still.
- QA is `sips` **plus** opening every PNG. This run all ten were re-opened and
  read: full body head-to-feet, outfit matching the script, no extra limbs or
  merged figures, no stray on-screen text, style consistent. Recorded in the
  QA block of `build/characters/clothes/index.html`.

## Findings — idea-003, step 2.1 (character faces)

Run: 10 face portraits (Noah, Naamah, Shem, Ham, Japheth, Miriam, Keturah,
Zara, Bala, Eldad), FLUX.3 Klein text-to-image, **512x512**, 14 steps, CFG 1,
server `lok-macbookpro-m4` (fallback `m1max64g-lok`). 10/10 accepted (Shem
needed one extra attempt).

Accepted (worked first try):
- A face prompt is the high-trust formula plus the project art style, in order:
  eye-level medium close-up -> demographics and distinct features -> genuine
  Duchenne smile with direct eye contact -> relaxed, angled pose with muted
  attire -> softly blurred background -> soft diffused key light with glossy
  catch-lights. Nine of ten files landed on the first completed render.
- Faces are **512x512**, unlike the 576x1024 wardrobe and frame stills; using
  the portrait default here would break the identity-reference size contract.
- Unique slug per character (`<name>-<trait>`, e.g.
  `ham-restless-skeptic`), one PNG each, `faces/index.html` rebuilt after
  **every** image with the shared nav pinned at the top.
- Distinct silhouette cues make the cast readable at thumbnail size: Naamah's
  oatmeal head-wrap, Shem's sawdust cheek and mallet, Japheth's dove on the
  shoulder, Bala's earring and indigo mantle, Eldad's striped olive-and-ochre
  mantle. Faces alone are not enough for a family of lookalikes.
- Prompts stay free of short cinematic noun phrases, so no portrait rendered
  stray on-screen lettering (the step-1.0 "STORM LIGHT" failure did not recur).

Rejected / failure found this run:
- Shem returned no usable file on the first attempt (busy slot / transport) and
  was retried; the retry loop, not a prompt change, is what fixed it — keep the
  ~20 s back-off and never treat `already generating an image` as a prompt fault.
- **A defect can be visible only at print scale.** Eldad's raised gesturing hand
  looked fused and blobby in the 512x512 card; cropping the region with
  `sips -c 220 220 --cropOffset 292 292` and upscaling with `sips -z 440 440`
  showed a correct thumb plus curled fingers with the index raised. Verdict:
  accept — do not regenerate a good file to chase a thumbnail artefact.

Completion pass (step 2.1 re-run):
- All ten accepted PNGs were re-checked with `sips` (exactly 512x512) and
  re-opened and read. The idempotent driver logged `skip <slug> (already ok)`
  for all ten, so nothing was re-rendered or overwritten and the index rebuilt
  to 10/10.
- **Keep manual QA notes in the index template, not the generated HTML.**
  The QA block lives in `build/_temp/build-faces-index.mjs`; anything written
  directly into `faces/index.html` disappears the next time the index is rebuilt.
- Monitor progress was logged at each 10% milestone; a re-run logs the re-QA
  pass rather than pretending new renders happened.

## Findings — idea-003, step 3.0 (places)

Run: 6 location stills extracted from `source/script.md` — `arid-valley-ark-yard-day`,
`ark-boarding-ramp-dusk`, `ark-lower-deck-night`, `ark-upper-deck-drift-storm-day`,
`ark-dove-window-golden-day`, `mount-ararat-new-world-day`. FLUX.3 Klein
text-to-image, 576x1024, 14 steps, CFG 1, server `lok-macbookpro-m4`
(fallback `m1max64g-lok`). 6/6 accepted.

Accepted (worked first try):
- A place prompt is an **establishing-shot brief**, ordered: framing & lens →
  architecture / terrain → props and secondary life → light with its direction →
  shared style sentence → "unlettered and clean". Every one of the six rendered
  on the first attempt that found the server free.
- Naming the set-defining props explicitly is what makes the still usable later
  as a segment reference: "curved ribs and half-planked hull", "scaffold towers
  and rope ladders", "pitch bucket on a pulley block", "low mud-brick city walls
  in the heat haze" (valley); "long boarding ramp", "pairs of lions beside
  gazelles, wolves beside sheep" (dusk); "two rows of boxy wooden stalls, heaps
  of pale hay, wide open threshold" (lower deck); "tilted planked floor, sliding
  hay trough, lanterns swinging on chains, latched slatted window" (upper deck);
  "open square window, single golden shaft, white dove on the sill" (dove
  window); "great door lowered onto wet earth, torrent of animals, broad
  sweeping rainbow" (Ararat).
- Interiors read best with one dominant light direction plus one accent: torches
  warm-orange against cool rain-blue at the doorway; grey slatted storm light
  against warm swinging lantern flames; a single golden shaft with visible dust
  motes against dim cedar shadow.
- Spatial wording ("left", "right", "middle distance", "low foreground") keeps
  the compositions legible in the portrait crop and prevents animal pairs from
  merging.
- Unique slug per place (`<place>-<moment>-<timeofday>`), manifest entry written
  after each render, `places/index.html` rebuilt after **every** accepted image,
  shared nav kept at the top.

Rejected / failure found this run:
- **Interrupted runs leave a partially generated sheet.** This pass resumed with
  2 of 6 PNGs on disk and all six manifest entries still marked `pending`. Fix:
  re-read and re-QA the existing PNGs (do not re-render), recover the missing
  seed from `gen-places.log` (`seed <n>` on the OK line), mark the entry
  accepted, then render only the missing slugs.
- **Shared-server contention is normal, not a prompt failure.** The driver
  returned "Unsloth Studio is already generating an image; cancel it first" for
  consecutive attempts; a 20 s back-off loop with up to 30 attempts absorbed it,
  and each slug completed on the first attempt that found the slot free.
- Do not trust a driver exit code for QA. All six PNGs were opened and read
  (`sips` confirms 576x1024): ark + ramp + animal pairs at dusk, torch-lit stall
  deck with rain at the threshold, tilted storm deck with dragging lantern
  flames, dove in the golden shaft, and the lowered door with lions, bears,
  doves and the rainbow arch. No stray on-screen text on any frame.
- A `gen-.log` left behind by a previous pass was an empty-prompt failure
  (`Missing --prompt TEXT`) caused by an unquoted variable; prompts are therefore
  always passed to the driver as a **file path**, never as an inline argument.
- **Re-running step 3.0 must be a QA pass, not a re-render.** The second pass of
  this node found all six PNGs already present and accepted, so it re-opened
  every file instead of spending ~2 min per slug on the shared server: `sips`
  for the exact size, then a visual read for subject, silhouette and stray
  lettering. Manifest `generatedAt` is refreshed from the file mtime, each QA
  list is rewritten by the pass, and `places/index.html` is rebuilt from the
  manifest — never hand-edited — so the sheet and the manifest cannot drift.
  Idempotency rule: a slug that already exists on disk is never overwritten.
- Re-run QA result: 6/6 accepted (576x1024, unlettered, shared art style); no
  slug queued for re-render.

Completion pass (step 3.0 re-run, places):
- Re-ran the node with all six PNGs already accepted. No pixels were regenerated
  and no slug was overwritten; the pass only re-opened each file (`sips` size +
  visual read) and confirmed subject, framing, art style and a clean,
  unlettered frame: valley ark skeleton at noon, dusk boarding ramp with lion /
  gazelle / wolf / sheep pairs, torch-lit stall deck with rain at the threshold,
  tilted storm deck with dragging lantern flames, dove in the golden shaft, and
  the lowered door onto the rainbow-greened slope.
- `qa-places-pass.mjs` refreshed `generatedAt` from each file mtime and rewrote
  every QA list; `build-places.mjs` then rebuilt `build/places/index.html` from
  the manifest (6/6, 100%) with the shared navigation menu intact — the sheet is
  never hand-edited, so it cannot drift from the manifest.
- Monitor lines were posted at each 10% milestone (0→100%) recording the QA
  pass rather than pretending fresh renders happened.
- Idempotency rule holds: a slug already on disk is never re-rendered or
  overwritten; a re-run of step 3.0 is a QA pass.

## Findings — idea-003, step 4.0 (segment plan / start-frame prompts)

Planning only — no pixels generated in this step.

Accepted (worked first try):
- One start-frame prompt per segment, written as ordered prose: reference
  mapping → medium and framing → subject and placement → environment → lighting
  with direction → camera and optics → the shared art style → "unlettered and
  clean". Same shape as the promotion/place prompts, so the frames will match the
  sheets they are composed from.
- The reference list is the command-line order: the first image is `--init` (the
  hero unit, or the place still when the segment has no hero), then `--ref` in
  slot order — remaining hero units → places → faces → clothes. Prompts address
  the references by that order ("the man from the third image, dressed as in the
  fourth image"), which is how FLUX reference mode is actually steered.
- Keep the condition-image count at 10 or fewer (1 init + 9 refs). The busiest
  segments are the four-wife crate loading (10) and the dove-return shot (10);
  anything wider has to drop a reference rather than crowd the model.
- **Wardrobe slugs are not the face slugs.** `shem-methodical-firstborn` wears
  `clothes-shem-master-builder`; `bala-mocking-townsman` wears
  `clothes-bala-townsman`; `eldad-jeering-townsman` wears
  `clothes-eldad-townsmann`. Store the face→wardrobe map in the plan data and
  check every path on disk before the sheet is published — a guessed
  `clothes-<face-slug>.png` path silently breaks step 5.0.
- Short cinematic noun phrases stay out of every prompt (the step-1.0 "STORM
  LIGHT" title-card failure); light is described physically and each prompt ends
  with "unlettered and clean".

Rejected / failure found this run:
- Do not derive wardrobe filenames from face filenames. The first draft of the
  plan referenced 26 files that do not exist; validation against the filesystem
  caught all of them before the page was written.
- Do not scrape the segment plan out of HTML later. The plan is authored as
  `build/_temp/segment-plan.json` and rendered by
  `build/_temp/build-segment-plan.mjs`, so steps 5.0 and 6.0 read the data.

## Findings — idea-003, step 1.0 (promotion sheet, second completion re-run)

Re-run with all six hero stills already accepted on disk. No pixels were
regenerated; this pass was pure QA plus an index rebuild.

Accepted:
- All six PNGs (`hero-01-precious-holy-spirit-dove`,
  `hero-02-the-ark-on-the-desert-ridge`, `hero-03-the-gathering-at-dusk`,
  `hero-04b-the-deluge-v2`, `hero-05-the-dove-and-the-olive-leaf`,
  `hero-06-the-rainbow-covenant`) verified with `sips` at exactly 576x1024 and
  re-opened and read one by one: dove descending in a warm-gold void; the
  gopher-wood hull in the cracked valley; the dusk procession (lions + gazelles
  left, wolves + sheep right, lantern glow at the ark door); the sealed door
  with rain, torches and the silhouetted family; the dove on Noah's forearm with
  the olive leaf; the family of eight beneath the rainbow on Ararat.
- No stray on-screen text on any frame — the step-1.0 "STORM LIGHT" title-card
  defect did not recur, confirming that physical light wording plus
  "unlettered and clean" holds.
- `node sheet.mjs` rebuilt `build/promotion-sheet/index.html` to 6/6 with the
  shared navigation menu intact; the driver's `skip <slug> (already present)`
  branch means a re-run can never silently replace an accepted still.

Rejected / avoided this run:
- Do not re-render an accepted hero unit just because the node ran again; the
  idempotent driver plus a manual read of every PNG is the correct QA path.
- Do not trust the run log for QA — the six files were opened and looked at
  before the sheet was declared complete, and monitor lines were posted at each
  10% milestone of the QA pass.

## Findings — idea-003, step 1.0 (promotion sheet, third completion re-run)

Third pass of the node: 6/6 hero stills already accepted on disk, so this run was
a QA + index rebuild pass and rendered **zero** pixels.

Accepted:
- `source/promotion/` does not exist in this project; the promotional items are
extracted from `source/idea.md` (hero unit + duration) cross-read with
`source/script.md` (the six story beats). Do not fail the node on the missing
folder — the idea and script are the source of record.
- All six PNGs re-verified with `sips` at exactly 576x1024 and re-opened and read:
hero-01 dove in the warm-gold void; hero-02 gopher-wood hull in the cracked
valley; hero-03 twilight procession with the lit ark door; hero-04b iron-banded
door sealing with the silhouetted family; hero-05 dove + glossy olive leaf on
Noah's forearm; hero-06 the family of eight under the rainbow on Ararat.
- No stray on-screen lettering on any frame — the step-1.0 "STORM LIGHT"
title-card defect has not recurred across three passes.
- `node sheet.mjs` rebuilt `build/promotion-sheet/index.html` to 6/6 with the
shared navigation menu intact; the index is generated from `prompts.json` +
the PNGs on disk, so sheet and files cannot drift.

Rejected / avoided this run:
- Do not re-render an accepted hero unit because the node ran again. The driver's
`skip <slug> (already present)` branch plus a manual read of every PNG is the
correct QA path; a re-render would burn ~40-140 s per slug on a shared server.
- Do not trust the run log for QA — the six PNGs were opened and looked at
before the sheet was declared complete, and monitor lines were posted at each
10% milestone of the QA pass.
- Never hand-edit `promotion-sheet/index.html`: it is rebuilt from
`_temp/promotion-sheet/sheet.mjs` (template + `prompts.json`) on every run.

## Findings — idea-003, step 8.0 (overlays, HTML + CSS → PNG)

Step 8.0 renders no FLUX frames: the 24 overlays are HTML + CSS documents
rasterised to transparent PNGs by headless Chrome. The image-QA habits carry
over unchanged, because the failure modes are the same ones — a file that looks
fine in a log and wrong on screen.

What shipped:

- 24 accepted overlays at exactly 576x1024 with alpha — 1 title card, 3 act
  cards, 16 segment lower thirds, 1 hero-unit motif, 1 pull quote, 1 end card,
  1 corner brand bug. One unique slug per file, `build/overlays/index.html`
  rebuilt after every render with the shared navigation menu on top.
- Brand kit: ink `#0f1115`, dove `#f4f7fb`, gold `#ffd166`, sky `#7cc4ff`,
  leaf `#3ddc97`, teal `#16323f`; serif display face for the film's voice, the
  shared system sans for interface metadata, hairline gold rules.
- The art style is applied to the overlays as light and texture: warm key from
  the upper left, cool teal in the shadows, a volumetric light shaft, 35mm grain
  at 7%, a deep vignette and clean silhouette reads.

Accepted patterns:

- Rasterise at 2x (`--force-device-scale-factor=2`) and resample back with
  `sips --resampleWidth 576`: crisp type at video size, alpha preserved.
- `--default-background-color=00000000` plus `background:transparent` on
  `html,body` is what keeps the PNG transparent; without it Chrome paints white.
- Full-frame cards (title, act, motif, quote, end) carry the scrim and the grain
  across the whole canvas by design — alpha coverage 100%, mean alpha ~174, and
  the still reads through them.
- Interface elements (lower thirds, corner brand bug) scope their scrim and
  grain to their own panel/corner: lower thirds 14.8% coverage in a 26 px inset
  panel 96 px off the bottom, brand bug 2.3% in the top-right corner. The shot
  outside those boxes is pixel-identical to the source still.
- QA in two passes: automated (576x1024, alpha present, coverage inside the
  per-kind window, ink bbox inside the safe area) and visual (the PNG composited
  over the real still with `ffmpeg overlay`, plus a contact sheet of all 24).

Rejected / avoided this run:

- The v1 lower thirds washed the entire canvas (100% coverage, mean alpha 114) —
  the shared `.grain` layer and the card scrim were applied full-frame. Every
  segment would have been dimmed for its whole 1.25 s. Superseded by the inset
  panel revision; the v1 PNGs are archived, not overwritten.
- A soft outer `box-shadow` on that panel bleeds 48 px past its edges and pushed
  the ink bbox to 0,748 -> 575,1023. Overlay chrome uses inset hairlines only.
- The v1 end card's `conic-gradient` rainbow read as a colour-wheel blob over
  the lower half of the shot; a stroked SVG arc replaced it. Both revisions
  passed automated QA — only the visual read caught the defect.
- The hero motif's vector dove sat on top of the dove in the still (v1), then
  left its caption washed out across the bird's head (v2). v3 places the mark in
  the light shaft and gives the text stack its own soft radial scrim.
- The shared `alphaStats()` helper decoded the raw `ffmpeg alphaextract` plane
  as utf8 (garbage coverage/bbox) and shelled out to `/usr/bin/cp`, which does
  not exist on this host. Fixed in `_shared/build/_temp/html-to-png.ts`: spawn
  without an encoding, and copy with `copyFileSync`.
- Do not re-render an accepted overlay when the node runs again: the renderer
  re-QAs every PNG already on disk and skips what still passes, so the
  interrupted 70% run finished without duplicating a slug.

## Findings — idea-003, step 2.1 (character faces, completion re-run)

Re-ran step 2.1 with all ten face PNGs already accepted on disk. Zero pixels
were generated and no slug was overwritten; this pass was QA + index rebuild.

Accepted:
- The character list is fully covered: NOAH, NAAMAH, SHEM, HAM, JAPHETH,
  MIRIAM, KETURAH, ZARA (family) plus BALA and ELDAD (townspeople) — the cast
  block of `source/script.md`, one 512x512 portrait each, ten unique slugs.
- All ten files verified with `sips` at exactly **512x512** and re-opened and
  read one by one: Noah grey-bearded in the beam workshop; Naamah in her oatmeal
  head-wrap with the olive shawl and freckles; Shem with sawdust on the cheek
  and the mallet; Ham with the leather chest strap and saw handle; Japheth with
  the pale dove on his shoulder; Miriam with the copper-threaded braids and
  indigo shawl; Keturah with the curled hair, headband and broad laugh; Zara
  pale-hooded with clasped hands and lantern bokeh; Bala with the gold earring
  and indigo mantle; Eldad with the striped olive-and-ochre mantle and the
  raised gesturing hand.
- High-trust cues hold across the set: eye-level medium close-up, direct eye
  contact with glossy catch-lights, warm smiles that reach the eyes, relaxed
  angled shoulders, muted wardrobe, soft diffused key light, creamy bokeh
  background, and the shared stylized 3D CG feature-film style.
- No stray on-screen lettering on any frame — the step-1.0 "STORM LIGHT"
  title-card defect still has not recurred, confirming that physical light
  wording plus "unlettered and clean" holds.
- `build-faces-index.mjs` rebuilt `build/characters/faces/index.html` to 10/10
  with the shared navigation menu pinned at the top; the sheet is generated from
  `faces-state.json`, never hand-edited, so it cannot drift from the files.

Rejected / avoided this run:
- Do not re-render an accepted face because the node ran again. The driver's
  `skip <slug> (already ok)` branch plus a full-size read of every PNG is the
  correct QA path; a re-render would burn ~30–60 s per slug on the shared
  server for no visual gain.
- Do not trust the log for QA — all ten PNGs were opened and looked at before
  the sheet was declared complete, and monitor lines were posted at each 10%
  milestone of the QA pass.
- Idempotency rule: a slug already on disk is never overwritten; a re-run of
  step 2.1 is a QA pass, recorded as such rather than as fresh renders.

## Completion pass — idea-003, step 2.2 (characters-clothes re-run)

Re-ran step 2.2 with all ten wardrobe stills already accepted on disk. **Zero
pixels were regenerated**; this pass was QA plus an index rebuild, exactly as the
faces/places/promotion re-runs established.

Accepted:
- All ten PNGs re-verified with `sips` at exactly 576x1024 and re-opened and read
  one by one: Noah (undyed wool tunic, braided cord belt, pitch-stained leather
  apron, olive-brown cloak off one shoulder, strapped sandals); Naamah (clay and
  barley layered linen dress, grey pocket apron, barley shawl, madder-red
  headwrap); Shem (dusty indigo rolled-sleeve work tunic, tool belt with mallet
  and measuring cord, forearm bracer, hide boots); Ham (sleeveless charcoal tunic
  with ragged hem, crossed leather straps, paneled leather kilt, wrist bracers,
  open-toed sandals); Japheth (open sage robe over cream tunic, rope belt with
  grain pouch, rolled linen hood, wooden-bead cord); Miriam (terracotta wrap
  dress, cream-and-rust woven sash, hemp shawl, beaded headband, folded cord);
  Keturah (plum gathered-sleeve dress, ochre woven belt, chevron-wool mantle,
  indigo headscarf, brass arm rings, pointed shoes); Zara (rose-lilac brushed
  linen dress, knitted cream shawl crossed at the chest, wool girdle with leather
  herb pouch, pale headwrap, felt slippers); Bala (crimson gold-threaded robe,
  fringed ochre sash on a brass buckle, dark wine cape, tooled shoes); Eldad
  (teal-and-sand striped robe, silver-buckled belt, patterned shawl over one
  shoulder, clay token cord, woven-strap sandals).
- Full body head-to-feet in every frame, plain seamless warm sandstone backdrop,
  consistent stylized 3D CG art style, no extra limbs, no merged figures, no
  stray on-screen lettering.
- `build/_temp/qa-clothes-pass.mjs` refreshed `clothes-qa.json` (per-slug
  `verifiedAt` from the file mtime, bytes, resolution, visual-read note) and
  `build-clothes-index.mjs` rebuilt `build/characters/clothes/index.html` from the
  manifest — 10/10 cards, the 13-link shared nav intact with Clothes active. The
  sheet is never hand-edited, so it cannot drift from the manifest.
- Monitor lines were posted at each 10% milestone of the QA pass, recording the
  re-QA rather than pretending fresh renders happened.

Rejected / avoided this run:
- Do not re-render an accepted wardrobe still because the node ran again; the
  idempotent driver plus a manual read of every PNG is the correct QA path.
- Do not trust the run log for QA — all ten files were opened and looked at
  before the sheet was declared complete.
