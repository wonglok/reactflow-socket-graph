# MiniMax-Music3-GGUF Prompting Guide

**MiniMax-Music3** is an open-weights latent diffusion music generation model capable of composing, arranging, performing, and mixing complete tracks up to **5 minutes (300 seconds)** in a single pass. When running quantized **GGUF** builds (via `ComfyUI-GGUF`, `audio.cpp`, or `minimaxmusic.cpp`), prompt precision is especially important to prevent harmonic drift, vocal mushiness, or early cutoffs.

---

## 1. Core Architecture: Dual-Input Conditioning

MiniMax-Music3 relies on **two separate text conditioning inputs** working together:

1. **Music Description (Style / Caption):** Controls genre, tempo, key, vocal timbre, instrumentation, arrangement evolution, and mix profile.
2. **Lyrics / Structure Input:** Controls sung words, phrasing, section transitions, and total song duration.

> **Golden Rule:** Keep all musical/production instructions in the **Music Description** and all sung words + structural markers in the **Lyrics** box. Never put lyric lines inside the description.

---

## 2. The 3-Part Structured Caption (Recommended)

While short one-line descriptions work for quick tests, MiniMax-Music3 produces dramatically better lyric intelligibility, stereo separation, and arrangement dynamics when prompted using a **3-Section Structured Caption** (~250–400 words total):

### Section A: `Global Metadata`
* **Genre & Subgenre:** Be specific (e.g., *Synth-driven Indie Pop*, *90s Boom-Bap Hip-Hop*, *Cinematic Hybrid Orchestral*).
* **Tempo & Key:** Only specify exact BPM or Key if you truly need them (e.g., `bpm is 118. key is D, and scale is minor.`). Otherwise, use musical feel descriptors (*"mid-tempo driving groove"*, *"unhurried ballad"*).
* **Emotional Progression:** Describe the narrative arc from intro to outro (tension $\rightarrow$ build $\rightarrow$ release $\rightarrow$ resolution).
* **Listening Scenario & Production Profile:** Anchor the mix with a real-world scene and sonic character (e.g., *"late-night highway drive; warm analog saturation, wide stereo field, punchy low-end, natural uncompressed dynamics"*).

### Section B: `Vocal Details`
* **Vocal Gender & Timbre:** Always state this explicitly—leaving vocals unspecified is the #1 cause of unwanted instrumental drift or voice morphing.
  * *Formula:* `[Voice Type] + [Timbre] + [Delivery] + [Emotion]`
  * *Example:* `Singer A (Female), a warm mezzo-soprano with a slightly breathy low register and clear, resonant upper belt.`
* **Sectional Delivery:** Describe how the performance shifts (e.g., *"intimate and close-miked in the verses, soaring and belted in the chorus"*).
* **Harmonies & Backing Vocals:** Specify doubles, stacked thirds/fifths, or wordless *"ooh/aah"* pads and which sections they enter.
* **Vocal FX:** Keep tasteful—mention plate reverb, slapback delay on line endings, or subtle saturation.
* *(For Instrumentals)*: Explicitly state `"Purely instrumental track, no vocals"` and name which instrument carries the lead melody.

### Section C: `Arrangement`
* **Primary & Secondary Instruments:** List core melodic/harmonic drivers and supporting textures.
* **Section-by-Section Evolution:** Detail what enters and drops out across `[Intro]`, `[Verse]`, `[Chorus]`, `[Bridge]`, and `[Outro]`.
* **Groove, Bass & Percussion:** Define the rhythmic pocket (e.g., *"syncopated hi-hats, crisp snare on 2 and 4, round sub-bass locking with the kick"*).
* **Textures & Spatial FX:** Mention risers, tape hiss, vinyl crackle, reverse cymbals, or panning movements.

---

## 3. Lyrics & Structural Tag Rules

The **Lyrics** field acts as the timeline blueprint for the song. Even for **instrumental tracks**, you should provide a full structural skeleton so the model paces transitions properly.

### Critical Formatting Rules
1. **Every tag MUST sit alone on its own line.**
   * ❌ `[Verse] Walking down the empty street` *(The model will drop the words on that line!)*
   * ✅ 
     ```text
     [Verse]
     Walking down the empty street
     ```
2. **Keep lines concise (6–12 syllables):** Long run-on sentences get compressed into rushed, unnatural vocal phrasing.
3. **Use `##` for major energy lifts:** Place `##` on the line immediately before a high-energy section (like a `[Chorus]` or `[Drop]`) to trigger a dynamic swell. Do not overuse it.
4. **Duration is an upper bound:** Setting Duration to `240s` sets a *ceiling*. If your lyrics only contain two short verses, the model will emit a stop token and end the song naturally around `75s`. Write a full song's worth of sections for a 3–5 minute track.

### Supported Structural Tags
* `[Intro]` — Sets atmosphere and establishes primary motif.
* `[Verse]` — Narrative storytelling, stripped-back or rhythmic groove.
* `[Pre-Chorus]` — Rising harmonic tension leading into the hook.
* `[Chorus]` — Full arrangement, peak emotional energy, layered vocals.
* `[Post-Chorus]` — Catchy instrumental riff or vocal chant after the hook.
* `[Bridge]` — Contrasting chord progression, stripped-down breakdown, or key shift.
* `[Solo]` / `[Instrumental]` — Dedicated instrumental spotlight (specify instrument in the caption).
* `[Outro]` — Fade-out, final refrain, or ambient resolution.

---

## 4. Complete Ready-to-Use Templates

### Template 1: Full Vocal Track (Indie Synth-Pop)

**Music Description:**
```text
Global Metadata:
Genre: Indie Pop / Synth-Driven Bedroom Pop. bpm is 108. key is A, and scale is major.
Emotional progression: Wistful and nostalgic in the opening verse, building anticipation through the pre-chorus, bursting into a euphoric, open chorus, dropping to a hushed, vulnerable bridge, and resolving in a soaring final chorus.
Listening scenario: A late-night drive through neon-lit city streets after rain.
Production profile: Warm analog synth textures, tight modern pop mix, wide stereo pads, punchy low-mid warmth, and crisp transient clarity.

Vocal Details:
Vocal gender & timbre: Singer A (Female), a clear, airy soprano with a slightly breathy, intimate tone in the lower register.
Vocal style: Close-miked, conversational, and delicate in the verses; rising in intensity during the pre-chorus; powerful, open-throated, and belted in the choruses.
Harmony & backing vocals: Soft, airy "ooh" backing pads in the pre-chorus; lush, wide-panned two-part self-harmonies stacked in thirds during the choruses.
Vocal FX: Warm plate reverb, subtle stereo doubling in the chorus, and gentle quarter-note delay throws on final line endings.

Arrangement:
Primary instruments: Warm analog poly-synth pads and vintage electric piano.
Secondary instruments: Chorus-drenched clean electric guitar, melodic synth lead, round analog synth bass.
Section progression: The intro opens with filtered synth pads and subtle tape hiss. Verse 1 introduces a muted kick pulse and electric piano. The pre-chorus adds a palm-muted electric guitar arpeggio and rising snare roll. The chorus explodes with a full acoustic-electronic hybrid drum kit, open hi-hats, wide pads, and driving synth bass. The bridge strips back to solo electric piano and dry vocals before the final chorus returns with an added high synth counter-melody.
Groove & percussion: Steady four-on-the-floor kick with crisp snare claps on beats 2 and 4 and syncopated 16th-note hi-hats.
```

**Lyrics:**
```text
[Intro]

[Verse]
Static humming on the dashboard glass
Counting every streetlight as we pass
You said nothing stays the same for long
Hummed the ending to our favorite song

[Pre-Chorus]
And the skyline blurs in shades of blue
Every mile pulls me back to you

##
[Chorus]
We are chasing echoes in the dark
Holding onto every fading spark
Even if the morning breaks the spell
We knew this night too well

[Verse]
Rearview mirror full of amber light
Shadows stretching out across the night
Hands resting on the steering wheel
Trying to remember how to feel

##
[Chorus]
We are chasing echoes in the dark
Holding onto every fading spark
Even if the morning breaks the spell
We knew this night too well

[Bridge]
No maps, no signs
Just silver lines
Fading out behind us

##
[Chorus]
We are chasing echoes in the dark
Holding onto every fading spark
Even if the morning breaks the spell
We knew this night too well

[Outro]
```

---

### Template 2: Cinematic Instrumental Underscore

**Music Description:**
```text
Global Metadata:
Genre: Cinematic Hybrid Film Score / Modern Classical. bpm is 84. key is D, and scale is minor.
Emotional progression: Begins in tense, mysterious stillness, gradually builds urgent momentum through pulsing strings, reaches a triumphant, sweeping orchestral climax, and resolves into a quiet, haunting piano echo.
Listening scenario: A dramatic sci-fi film sequence overlooking an uncharted horizon.
Production profile: Wide concert-hall acoustics, deep sub-bass weight, natural dynamic range with dramatic crescendos and detailed string articulation.

Vocal Details:
Purely instrumental composition with no lead vocals. A solo cello carries the main melancholic theme in the opening, handing off the melody to soaring French horns and high violins in the climax. Subtle wordless cinematic choir textures enter only in the final peak for atmospheric depth.

Arrangement:
Primary instruments: Solo cello, staccato string ostinato (violas and cellos), concert grand piano, and brass ensemble (French horns, trombones).
Secondary instruments: Modular sub-bass pulse, taiko drums, metallic percussion, and atmospheric synth drones.
Section progression: Intro features a sparse felt-piano motif over a low synth drone. Verse introduces a rhythmic 16th-note staccato string ostinato and solo cello melody. Pre-chorus layers ticking percussion and swelling low brass. Chorus unleashes full orchestral strings, heroic French horns, and thunderous taiko impacts. Outro drops abruptly to a single resonant piano chord and fading room tail.
```

**Lyrics (Structural Timeline):**
```text
[Intro]

[Verse]

[Pre-Chorus]

##
[Chorus]

[Bridge]

##
[Chorus]

[Outro]
```

---

## 5. GGUF Quantization & Inference Tips

When running **MiniMax-Music3-GGUF** locally (e.g., via `ComfyUI-GGUF` or `audio.cpp`):

| Quantization | Approx. Size | Audio & Prompt Behavior |
| :--- | :--- | :--- |
| **`Q8_0`** *(Recommended)* | ~2.70 GB | Virtually indistinguishable from `BF16`; preserves high-frequency cymbal shimmer, vocal air, and tight stereo imaging. |
| **`Q6_K`** | ~2.12 GB | Great balance of speed and fidelity; minimal softening on dense mixes. |
| **`Q5_K_M` / `Q4_K_M`** | 1.5–1.8 GB | Ideal for 8 GB–10 GB VRAM cards. Keep prompts explicit about vocal clarity and avoid overly crowded multi-genre tags. |
| **`Q3_K_M`** | ~1.16 GB | Ultra-low VRAM fallback; may soften high-end transients and reverb tails. |

### Recommended Sampler Settings
* **Inference Steps:** `30` (default) to `40` (flow-matching steps per 8-second audio chunk). Higher values improve vocal crispness at the cost of linear generation time.
* **Guidance Scale (CFG):** `1.5` – `2.2` (default `1.7`). Pushing guidance above `3.5` can introduce metallic artifacts or harsh vocal distortion, especially on `Q4`/`Q5` quantizations.
* **Companion Precision:** Always keep the **Text Encoder** (`minimax_music3_text_encoder_bf16`) and **DAV VAE** (`minimax_music3_dav`) unquantized (`BF16`/`FP16`)—quantizing only the DiT UNet to GGUF preserves full prompt comprehension and clean waveform decoding.

---

## 6. Quick Troubleshooting Checklist

* **Garbled or skipped lyrics?** Check that every `[Section]` tag is on its own line, shorten lines to under 12 syllables, and expand your **Music Description** from a one-liner into the full 3-section structured caption.
* **Vocals turn into a saxophone/synth mid-song?** Explicitly define `Vocal gender & timbre` in `Vocal Details` and reiterate vocal presence in the `Chorus` arrangement notes.
* **Song ends too early (e.g., 45s instead of 180s)?** Add more `[Verse]`, `[Chorus]`, and `[Bridge]` blocks to the Lyrics input. The model stops once it finishes performing all provided sections.
* **Too muddy or cluttered?** Remove conflicting genre keywords (e.g., don't combine *dubstep, jazz, metal, and bossa nova* in one prompt) and specify clear frequency separation in `Production profile`.