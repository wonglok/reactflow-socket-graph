// faces-data.mjs — shared character/face definitions for the `characters_faces` node.
// Project: The Covenant of the Rain (video slug: noah-ark)
// Source of truth: video/noah-ark/source/script.md ("## Characters") + source/idea.md
// Prompt method: skills/prompt-guides/face/high-trust.md (framing → subject → expression
// → pose/attire → environment → lighting/optics) written as dense prose for FLUX.3-klein
// per skills/image-flux-ai/prompt-guide.md.

export const VIDEO_SLUG = "noah-ark";

export const STYLE =
  "Rendered as a high-end 3D animated feature film still: a stylized 3D CG render where " +
  "characters carry caricatured, appealing proportions, soft rounded sculpted forms, large " +
  "expressive eyes with glossy catch-lights and smooth skin with subtle subsurface scattering, " +
  "tactile stylized materials, simplified fabric folds and sculpted hair clumps, rich cinematic " +
  "lighting with soft global illumination, warm bounce light, volumetric atmospheric depth and " +
  "gentle color in the shadows, shot on a 35mm cinematic lens with shallow depth of field, " +
  "vibrant harmonious color palette, clean silhouette reads, ultra-detailed, 8k render.";

export const CHARACTERS = [
  {
    slug: "noah",
    name: "Noah",
    role: "Patriarch · the ark builder",
    age: "600",
    group: "family",
    script: "A weathered, resolute man with calloused hands and unwavering eyes.",
    traits: ["weathered", "resolute", "calloused hands", "unwavering eyes"],
    seed: 610600001,
    prompt:
      "Eye-level medium close-up portrait of Noah, a weathered patriarch of six hundred with deep " +
      "sun-etched lines across bronze-olive skin, a broad grizzled silver-grey beard and thick " +
      "swept-back hair, heavy brows, and a builder's calloused hands folded over the head of a " +
      "wooden mallet. His unwavering eyes hold direct, steady contact with the lens, warmed by soft " +
      "crow's-feet from a genuine, relaxed Duchenne smile. He leans slightly forward, shoulders " +
      "loose and angled about twenty degrees toward the camera, dressed in a coarse undyed linen " +
      "tunic beneath a faded indigo wool mantle with hand-stitched seams. Behind him, blurred into " +
      "creamy bokeh, the curved ribs of an unfinished gopher-wood ark rise from a dusty ridge at " +
      "golden hour. Soft diffused late-afternoon sunlight rakes in from the right, warm dust bounce " +
      "fills the shadows and bright catchlights sit in both eyes. Captured on an 85mm portrait lens " +
      "at f/2.0 with natural skin texture and fine fabric weave. " + STYLE,
  },
  {
    slug: "naamah",
    name: "Naamah",
    role: "Noah's wife · the family's spine",
    age: "500s",
    group: "family",
    script: "Noah's pragmatic, fiercely protective wife.",
    traits: ["pragmatic", "fiercely protective"],
    seed: 610600002,
    prompt:
      "Eye-level medium close-up portrait of Naamah, a resilient matriarch in her five hundreds with " +
      "strong cheekbones, warm bronze skin creased by wind and sun, silver-streaked dark hair " +
      "braided and pinned under a linen head wrap, and a single small bronze earring. She looks " +
      "straight into the camera with clear, attentive eye contact and a genuine, relaxed Duchenne " +
      "smile that crinkles the corners of her eyes. Her shoulders are relaxed and angled about " +
      "fifteen degrees, one hand resting on a folded wool shawl, wearing a layered oat-colored linen " +
      "dress with a woven madder-red sash and rolled sleeves. Behind her, softened into creamy " +
      "bokeh, pitch pots and timber scaffolding stand on a dry valley floor. Soft diffused morning " +
      "window light falls from the left, gentle shadow depth, warm bounce from the pale clay ground " +
      "and crisp catchlights in her eyes. Captured on an 85mm portrait lens at f/2.0 with natural " +
      "skin texture, stray hairs and visible fabric weave. " + STYLE,
  },
  {
    slug: "shem",
    name: "Shem",
    role: "Eldest son · master builder",
    age: "90s",
    group: "sons",
    script: "The eldest son; methodical, quiet, a master builder.",
    traits: ["methodical", "quiet", "master builder"],
    seed: 610600003,
    prompt:
      "Eye-level medium close-up portrait of Shem, the eldest son in his nineties, with a calm, " +
      "methodical gaze, close-cropped dark curly hair, a neat short beard and a faint pale scar on " +
      "one forearm from a chisel. Warm bronze skin, angular but softened features, and a quiet, " +
      "genuine Duchenne smile that reaches his eyes as he looks directly into the camera. He leans " +
      "in slightly with relaxed shoulders angled about twenty-five degrees, wearing a practical " +
      "unbleached linen work tunic belted with a leather strap, sleeves pushed up, a carpenter's " +
      "marking cord looped over one shoulder. Behind him, blurred into soft bokeh, stacked " +
      "gopher-wood planks and rope pulleys fill the work yard. Soft diffused daylight from a high " +
      "overcast sky wraps his face, with warm bounce from sawdust and timber and bright catchlights " +
      "in both eyes. Captured on an 85mm portrait lens at f/2.0 with natural skin texture and fine " +
      "fabric weave. " + STYLE,
  },
  {
    slug: "ham",
    name: "Ham",
    role: "Middle son · the skeptic",
    age: "90s",
    group: "sons",
    script: "The middle son; restless, skeptical, deeply attached to the world as it is.",
    traits: ["restless", "skeptical", "attached to the world as it is"],
    seed: 610600004,
    prompt:
      "Eye-level medium close-up portrait of Ham, the middle son in his nineties, restless and " +
      "skeptical, with sharp dark eyes, tousled shoulder-length black hair pushed back, a trimmed " +
      "beard and a small silver nose ring. His bronze skin carries dust and a thin sheen of sweat, " +
      "and his mouth curves into a wry half-smiling grin while he holds direct, challenging eye " +
      "contact with the camera. He stands with his weight on one hip, torso angled about thirty " +
      "degrees, a saw resting on his shoulder, wearing a sleeveless undyed linen tunic over a wool " +
      "vest and a knotted cord belt. Behind him the city wall and distant mudbrick towers blur into " +
      "warm creamy bokeh under a hazy sky. Hard afternoon sun is softened by a diffusion scrim, " +
      "throwing warm rim light along his cheek and a soft fill on the shadow side with sharp " +
      "catchlights in both eyes. Captured on an 85mm portrait lens at f/2.0 with natural skin " +
      "texture. " + STYLE,
  },
  {
    slug: "japheth",
    name: "Japheth",
    role: "Youngest son · gentle with the animals",
    age: "90s",
    group: "sons",
    script: "The youngest son; idealistic, gentle with the animals.",
    traits: ["idealistic", "gentle with animals"],
    seed: 610600005,
    prompt:
      "Eye-level medium close-up portrait of Japheth, the youngest son in his nineties, gentle and " +
      "idealistic, with soft rounded features, light warm-olive skin, wavy dark brown hair tucked " +
      "behind one ear and a sparse youthful beard. His large expressive eyes hold warm, open " +
      "contact with the lens beneath a genuine, relaxed Duchenne smile that crinkles the corners. " +
      "He leans forward slightly, shoulders relaxed, cradling a small kid goat against his chest " +
      "with straw-dusted hands, wearing a soft oatmeal linen tunic and a light olive-green wool " +
      "wrap. Behind him, blurred into creamy bokeh, a straw-lined animal pen and hanging water " +
      "skins sit in the shade of the ark's hull. Soft diffused late-morning light from the left, " +
      "warm bounce off straw, delicate shadow depth and bright catchlights in his eyes. Captured on " +
      "an 85mm portrait lens at f/2.0 with natural skin texture and fine fabric weave. " + STYLE,
  },
  {
    slug: "miriam",
    name: "Miriam",
    role: "Wife · keeper of the household",
    age: "late 20s",
    group: "wives",
    script: "One of the wives: strong, resourceful women who keep the family grounded.",
    traits: ["strong", "resourceful"],
    seed: 610600006,
    prompt:
      "Eye-level medium close-up portrait of Miriam, a strong, resourceful young wife in her late " +
      "twenties, with warm bronze skin, thick dark wavy hair half-braided with a woven linen " +
      "ribbon, defined brows and a small clay bead necklace. She meets the camera with direct, " +
      "confident eye contact and a genuine, relaxed Duchenne smile that reaches her eyes, head " +
      "tilted a few degrees. Her shoulders are relaxed and her torso angled about twenty degrees, " +
      "arms folded loosely over a basket of grain, dressed in a muted indigo linen dress with an " +
      "oatmeal apron and rolled sleeves. Behind her, softened into creamy bokeh, clay storage jars " +
      "and drying herbs line a shaded courtyard wall. Soft diffused daylight from a linen awning " +
      "above wraps her face evenly, with warm bounce from the sunlit ground and crisp catchlights " +
      "in both eyes. Captured on an 85mm portrait lens at f/2.0 with natural skin texture, stray " +
      "hairs and visible fabric weave. " + STYLE,
  },
  {
    slug: "keturah",
    name: "Keturah",
    role: "Wife · steward of the stores",
    age: "early 30s",
    group: "wives",
    script: "One of the wives: strong, resourceful women who keep the family grounded.",
    traits: ["strong", "resourceful"],
    seed: 610600007,
    prompt:
      "Eye-level medium close-up portrait of Keturah, a capable, warm wife in her early thirties, " +
      "with deep bronze skin, tightly coiled black hair wrapped in a madder-red linen cloth, a " +
      "strong jaw and a fine bronze browband. She looks straight into the camera with attentive, " +
      "steady eye contact and a genuine, relaxed Duchenne smile, faint laughter lines at the " +
      "corners of her eyes. She leans slightly forward with relaxed shoulders angled about " +
      "twenty-five degrees, one hand steadying a wooden bowl of figs, wearing a soft charcoal wool " +
      "shawl over an undyed linen dress with a visible hand-stitched hem. Behind her, blurred into " +
      "creamy bokeh, olive branches and stacked firewood stand in warm shade. Soft, diffused " +
      "afternoon light enters from the right, warm bounce from terracotta ground fills the shadows, " +
      "gentle facial depth and bright catchlights in her eyes. Captured on an 85mm portrait lens at " +
      "f/2.0 with natural skin texture and fine fabric weave. " + STYLE,
  },
  {
    slug: "zara",
    name: "Zara",
    role: "Wife · baker of the camp",
    age: "late 20s",
    group: "wives",
    script: "One of the wives: strong, resourceful women who keep the family grounded.",
    traits: ["strong", "resourceful"],
    seed: 610600008,
    prompt:
      "Eye-level medium close-up portrait of Zara, a bright, resourceful wife in her late twenties, " +
      "with warm olive-bronze skin, long dark hair in a loose low plait with a few escaping " +
      "strands, arched brows and a small copper earring. She holds direct, friendly eye contact " +
      "with the lens and a genuine, relaxed Duchenne smile that crinkles the corners of her eyes, " +
      "shoulders relaxed and torso angled about fifteen degrees while she kneads a lump of bread " +
      "dough. She wears a soft sage-green linen tunic with a rolled oatmeal apron and a woven belt. " +
      "Behind her, blurred into creamy bokeh, a clay oven and hanging grain bundles sit against a " +
      "mudbrick wall in soft shade. Diffused daylight from an open doorway glows from the left, " +
      "warm bounce off pale plaster lifts the shadows and bright catchlights sit in both eyes. " +
      "Captured on an 85mm portrait lens at f/2.0 with natural skin texture, stray hairs and " +
      "visible fabric weave. " + STYLE,
  },
  {
    slug: "bala",
    name: "Bala",
    role: "Townsperson · the loud merchant",
    age: "40s",
    group: "townsfolk",
    script: "Townspeople representing a loud, dismissive, and corrupt society.",
    traits: ["loud", "dismissive", "corrupt"],
    seed: 610600009,
    prompt:
      "Eye-level medium close-up portrait of Bala, a loud, self-satisfied town merchant in his " +
      "forties, with a broad fleshy face, warm bronze skin, an oiled black beard shaped into a " +
      "blunt cut, gold rings in both ears and a thick bronze collar at the neck. He grins wide and " +
      "openly at the camera, chin lifted, holding direct and unapologetic eye contact with the easy " +
      "charm of a man who enjoys an audience. His shoulders are broad and relaxed, torso angled " +
      "about twenty degrees, one hand gesturing at a folded bolt of dyed wool, dressed in a striped " +
      "madder-and-indigo wool robe with an embroidered sash. Behind him, blurred into creamy " +
      "bokeh, market awnings and hanging dyed cloths crowd a mudbrick street. Warm late-afternoon " +
      "sun comes in from the right with soft scrim diffusion, gold bounce off fabrics and sharp " +
      "catchlights in both eyes. Captured on an 85mm portrait lens at f/2.0 with natural skin " +
      "texture. " + STYLE,
  },
  {
    slug: "eldad",
    name: "Eldad",
    role: "Townsperson · the dismissive elder",
    age: "50s",
    group: "townsfolk",
    script: "Townspeople representing a loud, dismissive, and corrupt society.",
    traits: ["dismissive", "corrupt", "civic authority"],
    seed: 610600010,
    prompt:
      "Eye-level medium close-up portrait of Eldad, a sleek, dismissive town elder in his fifties, " +
      "with a narrow ascetic face, cool bronze skin, a thin grey-flecked beard and a shaved head " +
      "under a small woven cap. His eyes narrow in a smug, knowing half-smile as he looks straight " +
      "into the camera, one brow faintly raised. He stands upright with a slight backward lean, " +
      "shoulders relaxed, fingers laced over a walking staff, wearing a fine undyed linen robe with " +
      "a deep blue wool mantle and a bronze signet ring on one hand. Behind him, blurred into " +
      "creamy bokeh, the colonnade of a mudbrick courtyard and a carved wooden door fill the " +
      "background. Soft diffused shade light from above with a cool sky fill on one side and warm " +
      "reflected bounce on the other, gentle facial modelling and clear catchlights in both eyes. " +
      "Captured on an 85mm portrait lens at f/2.0 with natural skin texture and fine fabric weave. " +
      STYLE,
  },
];

export const GROUPS = [
  { id: "family", label: "The family of the ark" },
  { id: "sons", label: "The three sons" },
  { id: "wives", label: "The wives" },
  { id: "townsfolk", label: "The valley townsfolk" },
];
