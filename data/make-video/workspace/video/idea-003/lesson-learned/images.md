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
