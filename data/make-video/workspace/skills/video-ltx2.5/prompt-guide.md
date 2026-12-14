# LTX-2.5 Video & Audio Prompting Guide

LTX-2.5 is a unified audio-visual generation model. Unlike older video models that rely on comma-separated tag lists (`cinematic, 4k, masterpiece`), LTX-2.5 reads prompts like a film director reads a script—performing best with **a single flowing paragraph written in the present tense**.

---

## 1. The 6-Element Prompt Formula

Structure your prompt as **4 to 8 descriptive sentences** covering these six elements in roughly this order:

1. **Establish the Shot:** Use real cinematography terms, shot scale, and lens choices (e.g., *a low-angle medium close-up on a 35mm anamorphic lens*, *macro shot*, *FPV drone flythrough*).
2. **Set the Scene:** Define lighting conditions, color palette, surface textures, and atmosphere. Stick to **one coherent light source/logic** per shot—mixed lighting confuses the model.
3. **Describe the Action:** Write the core action chronologically using strong **present-tense verbs** (*walks, exhales, reaches, tilts*). Static descriptions give the model nothing to animate.
4. **Define the Character(s):** Specify age, hairstyle, clothing, and distinguishing features. Show emotion through **physical cues** (*his jaw tightens and he looks away*) rather than abstract labels (*he is angry*).
5. **Identify Camera Movement:** Specify how and when the camera moves relative to the subject, and describe how the subject appears *after* the move so the model completes the motion cleanly.
6. **Describe the Audio:** LTX-2.5 generates synchronized sound in the same pass as video. Explicitly detail ambient noise, foley, music (or *"no music"*), and spoken dialogue.

---

## 2. Core Prompting Rules

* **Show, Don't Label:** Replace vague adjectives (*beautiful, sad, chaotic*) with observable details (*golden rim light catching dust motes*, *shoulders slumping as she exhales*).
* **Pace Your Beats Explicitly:** LTX-2.5's duration predictor times the clip to the actions you write. If you want stillness or comedic timing, write *"she pauses for a beat"* or *"a moment of silence"* directly into the prose.
* **Dialogue & Lip-Sync:** Put spoken lines inside `"quotation marks"`, keep them short enough to fit the clip's duration naturally, and specify vocal tone, language, or accent.
* **Prevent Unwanted Music:** If you do not specify ambient sound, the model often defaults to generating a generic background score. Explicitly name the room tone, foley, or state *"no music"*.
* **Text & Signage:** Keep on-screen text short and prominent; complex spelling across frames is still best added in post-production.

---

## 3. Specialized Workflows

### Image-to-Video (I2V)
When animating a reference image, **do not re-describe what is already visible in the frame**. Prompt *only* what changes:
* Subject motion and micro-expressions
* Camera movement
* Environmental shifts (wind, drifting smoke, flickering light)
* Synchronized audio and dialogue

### Multi-Shot Sequences (2–4 Cuts)
LTX-2.5 can generate multiple camera cuts in a single pass. Avoid numbered bullet lists (`1. Wide shot, 2. Close-up`), which confuse the model. Instead:
* Write the cuts chronologically in prose using explicit transitions (*"Cut to a close-up of..."*).
* Re-establish framing and **re-identify characters** after every cut so their appearance survives the edit.
* State whether the audio continues across the cut or shifts to new foley.
* End with a consistency anchor: *"Preserve character facial structure, outfit, lighting direction, and color palette across all cuts."*

### Dub-It (Voice / Lip-Sync Replacement)
* Provide the complete dialogue in the **native script** of the target language (e.g., Chinese characters, Cyrillic, Latin).
* Match the syllable count and timing closely to the original audio clip (slightly longer is safer than too short).

---

## 4. Cinematography & Audio Vocabulary

| Category | Effective Prompt Terms |
| :--- | :--- |
| **Shot Scales** | Extreme close-up (ECU), medium close-up (MCU), cowboy shot, wide establishing shot, over-the-shoulder (OTS), low-angle, bird's-eye view |
| **Camera Moves** | Slow dolly-in, tracking shot, whip pan, slow tilt up, crane shot, handheld micro-shake, rack focus (foreground to background), locked-off tripod |
| **Lenses & Look** | 35mm anamorphic, 85mm portrait lens, 100mm macro, shallow depth of field, natural film grain, documentary realism, volumetric haze |
| **Lighting** | Single overhead softbox, warm tungsten practicals, cool overcast daylight, golden hour backlighting, neon reflections on wet asphalt |
| **Audio Cues** | Crisp foley, low room tone, muffled city traffic, crackling fire, soft breathy whisper, dry acoustic dialogue, no background music |

---

## 5. Copy-Paste Prompt Templates

### Single-Shot Narrative + Dialogue
> A medium close-up on an 85mm lens inside a dimly lit late-night diner, lit by the warm neon glow of a window sign casting pink and amber highlights across a rain-streaked booth. A woman in her early thirties with damp dark hair tucked behind her ears and a worn leather jacket stares down at a ceramic coffee mug, her fingers tapping nervously against the porcelain. She pauses for a beat, looks up toward the camera with tired eyes, and says quietly in a raspy voice, "I told you not to come back here." The camera executes a slow, subtle dolly-in as she exhales, ending on a tight frame of her face. Audio features the steady patter of rain against glass, the low hum of a refrigerator, the clink of her ring against the mug, and natural, unscripted-sounding speech with no music.

### Commercial Product Reveal
> A macro tracking shot glides smoothly across a matte-black wireless earbud case resting on dark slate in a pitch-black studio. A single overhead softbox creates a crisp white specular highlight rolling across the brushed aluminum hinge as the lid snaps open, revealing soft pulsing blue LEDs inside. The camera pulls back slightly and tilts up to frame the open case centered in shallow depth of field. High-contrast commercial product photography fidelity with fine surface texture. Audio consists of a deep, low ambient synth hum, a sharp mechanical click as the lid opens, and a subtle electronic chime.

### Multi-Shot Action Sequence
> Shot 1: A wide low-angle tracking shot follows a courier in a yellow rain poncho sprinting down a narrow Tokyo alley at night, puddles splashing under his boots beneath buzzing fluorescent signs. Cut to Shot 2: A tight close-up of the courier's wet face as he glances over his shoulder, breathing heavily, water dripping from his hood. Cut to Shot 3: An over-the-shoulder shot as he skids to a halt at a metal door and slams his palm against the keypad. Preserve the courier's appearance, yellow poncho, wet textures, and cool fluorescent lighting direction across all cuts. Audio carries continuous heavy rain and rapid footsteps throughout, shifting to heavy panting in Shot 2 and a loud metallic thud with an electronic beep in Shot 3.

---

## 6. Quick Troubleshooting & Settings

* **Jittery or warped motion:** Usually caused by tag-stacked prompts, conflicting camera directions, or CFG set too high. Keep CFG around **3.0–4.2** and limit each shot to one clear camera movement.
* **Standard Negative Prompt (ComfyUI / Local):** `blurry, distorted anatomy, warped faces, flickering background, unnatural jitter, overexposed, static freeze frame, watermarks, text overlays`
* **Fast Iteration Workflow:** Draft prompts at lower resolution (e.g., 480p or half-target resolution on distilled weights) to lock in timing and audio, then re-render the winning seed at full resolution (720p/1080p).