# Atlas prompt — seg-04 · The Skeptic in the Shade

**Atlas file:** `./seg-04-atlas-1024x2048.png` · **canvas:** 1024 × 2048 px · **grid:** 2 columns × 3 rows · **gutter:** 16 px · **outer margins:** 16/16/16/17 px (left/right/top/bottom) · **slots:** 5 used of 6

**Segment:** seg-04 · The Skeptic in the Shade · Act I — Scene 1: The Desert Ridge · t = 3.75–5.0 s (1.25 s)

## Atlas description

This is a single 1024 × 2048 texture atlas for segment `seg-04` (“The Skeptic in the Shade”). It packs 5 reference images on one clean grid of 2 columns × 3 rows (6 slots; 1 left empty at the bottom-right of reading order). Every reference is a 512 × 512 px still scaled uniformly (aspect ratio preserved) to fit its 488 × 661 px cell and rendered at 488 × 488 px, centred in that cell — nothing is cropped, stretched, squashed, overlapped or duplicated, and no reference appears twice. Gutters are a constant 16 px of flat dark background (#0b0e15) between neighbouring cells, with outer margins of 16 px left, 16 px right, 16 px top and 17 px bottom, so the grid is centred in the canvas. Slots are numbered from 0 in reading order: the first slot (index 0) is row 1 / column 1, and numbering continues left-to-right, top-to-bottom. To address one reference, read the pixel rectangle listed as “position (x, y)” + “size (w × h)” below; every listed slot is occupied, so all 5 references are addressable.

## Slot map

| slot | ref | row | column | position (x, y) | size (w × h) | cell (x, y, w × h) | source file | depicts |
|---|---|---|---|---|---|---|---|---|
| 0 | `hero-02-the-ark-on-the-desert-ridge` | 1 | 1 | (16, 102) | 488 × 488 | (16, 16, 488 × 661) | `The Ark — A Sleeping Leviathan of Wood` | the hero unit: wide three-quarter establishing shot of a colossal gopher-wood ark resting on the floor of an arid valley, rendered as a high-end 3D animated feature film still in a stylized 3D CG style. |
| 1 | `ham-restless-skeptic` | 1 | 2 | (520, 102) | 488 × 488 | (520, 16, 488 × 661) | `Ham` | the character face: eye-level medium close-up portrait of a broad-shouldered younger son in his late twenties: a restless, handsome face with dark tousled hair, short stubble and sharp, evaluating eyes that carry a spark of impatience. |
| 2 | `clothes-ham-restless-son` | 2 | 1 | (16, 779) | 488 × 488 | (16, 693, 488 × 661) | `Ham — the restless son's outfit` | the character clothes: Ham's outfit: dark charcoal sleeveless linen tunic with raw frayed hem, brown leather cross-strap chest harness with buckles, soft grey neck scarf, leather wrist wraps, pleated brown leather kilt skirt, grey wool trousers with … |
| 3 | `place-01-arid-valley-the-desert-ridge` | 2 | 2 | (520, 779) | 488 × 488 | (520, 693, 488 × 661) | `The Desert Ridge — The Arid Valley` | the place: sweeping wide establishing shot of a vast arid valley, rendered as a high-end 3D animated feature film still in a stylized 3D CG style. |
| 4 | `place-03-the-distant-city-walls` | 3 | 1 | (16, 1456) | 488 × 488 | (16, 1370, 488 × 661) | `The Distant City Walls of the Valley` | the place: wide atmospheric establishing shot of an ancient fortified city rising from the dusty plain, rendered as a high-end 3D animated feature film still in a stylized 3D CG style. |

## References on the grid (slot by slot)

- **slot 0 — row 1, column 1 — (16, 102) 488 × 488 px:** `hero-02-the-ark-on-the-desert-ridge` — The Ark — A Sleeping Leviathan of Wood (hero unit — promotion sheet). Depicts: the hero unit: wide three-quarter establishing shot of a colossal gopher-wood ark resting on the floor of an arid valley, rendered as a high-end 3D animated feature film still in a stylized 3D CG style. In-segment role: hero unit — the ark ribs casting the shade. Cell rect (16, 16) 488 × 661 px; image rect (16, 102) 488 × 488 px.
- **slot 1 — row 1, column 2 — (520, 102) 488 × 488 px:** `ham-restless-skeptic` — Ham (character — characters/faces). Depicts: the character face: eye-level medium close-up portrait of a broad-shouldered younger son in his late twenties: a restless, handsome face with dark tousled hair, short stubble and sharp, evaluating eyes that carry a spark of impatience. In-segment role: character face — Ham, restless skeptic. Cell rect (520, 16) 488 × 661 px; image rect (520, 102) 488 × 488 px.
- **slot 2 — row 2, column 1 — (16, 779) 488 × 488 px:** `clothes-ham-restless-son` — Ham — the restless son's outfit (character clothes — characters/clothes). Depicts: the character clothes: Ham's outfit: dark charcoal sleeveless linen tunic with raw frayed hem, brown leather cross-strap chest harness with buckles, soft grey neck scarf, leather wrist wraps, pleated brown leather kilt skirt, grey wool trousers with … In-segment role: character clothes — charcoal sleeveless tunic, harness, wraps. Cell rect (16, 693) 488 × 661 px; image rect (16, 779) 488 × 488 px.
- **slot 3 — row 2, column 2 — (520, 779) 488 × 488 px:** `place-01-arid-valley-the-desert-ridge` — The Desert Ridge — The Arid Valley (place — places). Depicts: the place: sweeping wide establishing shot of a vast arid valley, rendered as a high-end 3D animated feature film still in a stylized 3D CG style. In-segment role: place — the ark work site in the valley. Cell rect (520, 693) 488 × 661 px; image rect (520, 779) 488 × 488 px.
- **slot 4 — row 3, column 1 — (16, 1456) 488 × 488 px:** `place-03-the-distant-city-walls` — The Distant City Walls of the Valley (place — places). Depicts: the place: wide atmospheric establishing shot of an ancient fortified city rising from the dusty plain, rendered as a high-end 3D animated feature film still in a stylized 3D CG style. In-segment role: place — the far city walls Ham stares toward. Cell rect (16, 1370) 488 × 661 px; image rect (16, 1456) 488 × 488 px.

## How to use this atlas

For segment `seg-04` use this atlas as the reference sheet for the start-frame image: read each listed rectangle exactly as given, keep the grid intact, and do not resample across cell boundaries. Point-sampling inside a slot rect returns that reference alone because the 16 px gutters separate every cell.
