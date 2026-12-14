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
