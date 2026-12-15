# Atlas prompt — seg-06 · A River of Mud

**Atlas file:** `./seg-06-atlas-1024x2048.png` · **canvas:** 1024 × 2048 px · **grid:** 2 columns × 2 rows · **gutter:** 16 px · **outer margins:** 16/16/16/16 px (left/right/top/bottom) · **slots:** 4 used of 4

**Segment:** seg-06 · A River of Mud · Act I — Scene 1: The Desert Ridge · t = 6.25–7.5 s (1.25 s)

## Atlas description

This is a single 1024 × 2048 texture atlas for segment `seg-06` (“A River of Mud”). It packs 4 reference images on one clean grid of 2 columns × 2 rows (4 slots; none left empty). Every reference is a 512 × 512 px still scaled uniformly (aspect ratio preserved) to fit its 488 × 1000 px cell and rendered at 488 × 488 px, centred in that cell — nothing is cropped, stretched, squashed, overlapped or duplicated, and no reference appears twice. Gutters are a constant 16 px of flat dark background (#0b0e15) between neighbouring cells, with outer margins of 16 px left, 16 px right, 16 px top and 16 px bottom, so the grid is centred in the canvas. Slots are numbered from 0 in reading order: the first slot (index 0) is row 1 / column 1, and numbering continues left-to-right, top-to-bottom. To address one reference, read the pixel rectangle listed as “position (x, y)” + “size (w × h)” below; every listed slot is occupied, so all 4 references are addressable.

## Slot map

| slot | ref | row | column | position (x, y) | size (w × h) | cell (x, y, w × h) | source file | depicts |
|---|---|---|---|---|---|---|---|---|
| 0 | `hero-01-precious-holy-spirit-dove` | 1 | 1 | (16, 272) | 488 × 488 | (16, 16, 488 × 1000) | `The Precious Sweet Holy Spirit (as Dove)` | the hero unit: centred full-frame hero shot of a luminous white dove descending with its wings fully spread, rendered as a high-end 3D animated feature film still in a stylized 3D CG style. |
| 1 | `ham-restless-skeptic` | 1 | 2 | (520, 272) | 488 × 488 | (520, 16, 488 × 1000) | `Ham` | the character face: eye-level medium close-up portrait of a broad-shouldered younger son in his late twenties: a restless, handsome face with dark tousled hair, short stubble and sharp, evaluating eyes that carry a spark of impatience. |
| 2 | `clothes-ham-restless-son` | 2 | 1 | (16, 1288) | 488 × 488 | (16, 1032, 488 × 1000) | `Ham — the restless son's outfit` | the character clothes: Ham's outfit: dark charcoal sleeveless linen tunic with raw frayed hem, brown leather cross-strap chest harness with buckles, soft grey neck scarf, leather wrist wraps, pleated brown leather kilt skirt, grey wool trousers with … |
| 3 | `place-02-the-dried-riverbed-and-dry-wells` | 2 | 2 | (520, 1288) | 488 × 488 | (520, 1032, 488 × 1000) | `The Dried Riverbed & Dry Wells` | the place: low documentary-style wide shot looking down the length of a parched riverbed that cuts like a wound through a bleached desert valley, rendered as a high-end 3D animated feature film still in a stylized 3D CG style. |

## References on the grid (slot by slot)

- **slot 0 — row 1, column 1 — (16, 272) 488 × 488 px:** `hero-01-precious-holy-spirit-dove` — The Precious Sweet Holy Spirit (as Dove) (hero unit — promotion sheet). Depicts: the hero unit: centred full-frame hero shot of a luminous white dove descending with its wings fully spread, rendered as a high-end 3D animated feature film still in a stylized 3D CG style. In-segment role: hero unit — the white dove circling above the parched valley. Cell rect (16, 16) 488 × 1000 px; image rect (16, 272) 488 × 488 px.
- **slot 1 — row 1, column 2 — (520, 272) 488 × 488 px:** `ham-restless-skeptic` — Ham (character — characters/faces). Depicts: the character face: eye-level medium close-up portrait of a broad-shouldered younger son in his late twenties: a restless, handsome face with dark tousled hair, short stubble and sharp, evaluating eyes that carry a spark of impatience. In-segment role: character face — Ham at the dry riverbed. Cell rect (520, 16) 488 × 1000 px; image rect (520, 272) 488 × 488 px.
- **slot 2 — row 2, column 1 — (16, 1288) 488 × 488 px:** `clothes-ham-restless-son` — Ham — the restless son's outfit (character clothes — characters/clothes). Depicts: the character clothes: Ham's outfit: dark charcoal sleeveless linen tunic with raw frayed hem, brown leather cross-strap chest harness with buckles, soft grey neck scarf, leather wrist wraps, pleated brown leather kilt skirt, grey wool trousers with … In-segment role: character clothes — charcoal tunic, harness, neck scarf. Cell rect (16, 1032) 488 × 1000 px; image rect (16, 1288) 488 × 488 px.
- **slot 3 — row 2, column 2 — (520, 1288) 488 × 488 px:** `place-02-the-dried-riverbed-and-dry-wells` — The Dried Riverbed & Dry Wells (place — places). Depicts: the place: low documentary-style wide shot looking down the length of a parched riverbed that cuts like a wound through a bleached desert valley, rendered as a high-end 3D animated feature film still in a stylized 3D CG style. In-segment role: place — the parched riverbed, dry wells and heat shimmer. Cell rect (520, 1032) 488 × 1000 px; image rect (520, 1288) 488 × 488 px.

## How to use this atlas

For segment `seg-06` use this atlas as the reference sheet for the start-frame image: read each listed rectangle exactly as given, keep the grid intact, and do not resample across cell boundaries. Point-sampling inside a slot rect returns that reference alone because the 16 px gutters separate every cell.
