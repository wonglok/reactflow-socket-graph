# Atlas prompt — seg-02 · The Builder's Mallet

**Atlas file:** `./seg-02-atlas-1024x2048.png` · **canvas:** 1024 × 2048 px · **grid:** 2 columns × 2 rows · **gutter:** 16 px · **outer margins:** 16/16/16/16 px (left/right/top/bottom) · **slots:** 4 used of 4

**Segment:** seg-02 · The Builder's Mallet · Act I — Scene 1: The Desert Ridge · t = 1.25–2.5 s (1.25 s)

## Atlas description

This is a single 1024 × 2048 texture atlas for segment `seg-02` (“The Builder's Mallet”). It packs 4 reference images on one clean grid of 2 columns × 2 rows (4 slots; none left empty). Every reference is a 512 × 512 px still scaled uniformly (aspect ratio preserved) to fit its 488 × 1000 px cell and rendered at 488 × 488 px, centred in that cell — nothing is cropped, stretched, squashed, overlapped or duplicated, and no reference appears twice. Gutters are a constant 16 px of flat dark background (#0b0e15) between neighbouring cells, with outer margins of 16 px left, 16 px right, 16 px top and 16 px bottom, so the grid is centred in the canvas. Slots are numbered from 0 in reading order: the first slot (index 0) is row 1 / column 1, index 1 closes row 1 at column 2, and numbering continues left-to-right, top-to-bottom. To address one reference, read the pixel rectangle listed as “position (x, y)” + “size (w × h)” below; every slot is occupied, so all 4 references are addressable.

## Slot map

| slot | ref | row | column | position (x, y) | size (w × h) | cell (x, y, w × h) | source file | depicts |
|---|---|---|---|---|---|---|---|---|
| 0 | `hero-02-the-ark-on-the-desert-ridge` | 1 | 1 | (16, 272) | 488 × 488 | (16, 16, 488 × 1000) | `The Ark — A Sleeping Leviathan of Wood` | the hero unit: the colossal gopher-wood ark with curved ribs, weathered planks and dark pitch seams resting on the desert ridge |
| 1 | `noah-weathered-patriarch` | 1 | 2 | (520, 272) | 488 × 488 | (520, 16, 488 × 1000) | `Noah` | Noah's face: weathered patriarch, silver-streaked braided beard, deep-set eyes under heavy brows |
| 2 | `clothes-noah-weathered-patriarch` | 2 | 1 | (16, 1288) | 488 × 488 | (16, 1032, 488 × 1000) | `Noah — work clothes` | Noah's work clothes on a headless studio mannequin: oatmeal linen tunic, dark leather apron, olive-green cloak, cross-strap sandals |
| 3 | `place-01-arid-valley-the-desert-ridge` | 2 | 2 | (520, 1288) | 488 × 488 | (520, 1032, 488 × 1000) | `The Desert Ridge — The Arid Valley` | the place: the arid valley of cracked earth with the ribbed ark skeleton and scaffolding |

## References on the grid (slot by slot)

- **slot 0 — row 1, column 1 — (16, 272) 488 × 488 px:** `hero-02-the-ark-on-the-desert-ridge` — The Ark — A Sleeping Leviathan of Wood (hero unit — promotion sheet). Depicts: the hero unit: the colossal gopher-wood ark with curved ribs, weathered planks and dark pitch seams resting on the desert ridge. In-segment role: hero unit — the ark's ribbed hull and scaffolding. Cell rect (16, 16) 488 × 1000 px; image rect (16, 272) 488 × 488 px.
- **slot 1 — row 1, column 2 — (520, 272) 488 × 488 px:** `noah-weathered-patriarch` — Noah (character — characters/faces). Depicts: Noah's face: weathered patriarch, silver-streaked braided beard, deep-set eyes under heavy brows. In-segment role: character face — Noah's weathered patriarch features. Cell rect (520, 16) 488 × 1000 px; image rect (520, 272) 488 × 488 px.
- **slot 2 — row 2, column 1 — (16, 1288) 488 × 488 px:** `clothes-noah-weathered-patriarch` — Noah — work clothes (character clothes — characters/clothes). Depicts: Noah's work clothes on a headless studio mannequin: oatmeal linen tunic, dark leather apron, olive-green cloak, cross-strap sandals. In-segment role: character clothes — oatmeal tunic, leather apron, olive cloak. Cell rect (16, 1032) 488 × 1000 px; image rect (16, 1288) 488 × 488 px.
- **slot 3 — row 2, column 2 — (520, 1288) 488 × 488 px:** `place-01-arid-valley-the-desert-ridge` — The Desert Ridge — The Arid Valley (place — places). Depicts: the place: the arid valley of cracked earth with the ribbed ark skeleton and scaffolding. In-segment role: place — the valley work site. Cell rect (520, 1032) 488 × 1000 px; image rect (520, 1288) 488 × 488 px.

## How to use this atlas

For segment `seg-02` use this atlas as the reference sheet for the start-frame image: read each listed rectangle exactly as given, keep the grid intact, and do not resample across cell boundaries. Hover/point-sampling inside a slot rect returns that reference alone because the 16 px gutters separate every cell.
