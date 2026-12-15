# Atlas prompt — seg-01 · The Valley Without Rain

**Atlas file:** `./seg-01-atlas-1024x2048.png` · **canvas:** 1024 × 2048 px · **grid:** 1 column × 3 rows · **gutter:** 16 px · **outer margins:** 16/16/16/17 px (left/right/top/bottom) · **slots:** 3 used of 3

**Segment:** seg-01 · The Valley Without Rain · Act I — Scene 1: The Desert Ridge · t = 0.0–1.25 s (1.25 s)

## Atlas description

This is a single 1024 × 2048 texture atlas for segment `seg-01` (“The Valley Without Rain”). It packs 3 reference images on one clean grid of 1 column × 3 rows (3 slots; none left empty). Every reference is a 512 × 512 px still scaled uniformly (aspect ratio preserved) to fit its 992 × 661 px cell and rendered at 661 × 661 px, centred in that cell — nothing is cropped, stretched, squashed, overlapped or duplicated, and no reference appears twice. Gutters are a constant 16 px of flat dark background (#0b0e15) between neighbouring cells, with outer margins of 16 px left, 16 px right, 16 px top and 17 px bottom, so the grid is centred in the canvas. Slots are numbered from 0 in reading order: the first slot (index 0) is row 1 / column 1, and numbering continues left-to-right, top-to-bottom. To address one reference, read the pixel rectangle listed as “position (x, y)” + “size (w × h)” below; every slot is occupied, so all 3 references are addressable.

## Slot map

| slot | ref | row | column | position (x, y) | size (w × h) | cell (x, y, w × h) | source file | depicts |
|---|---|---|---|---|---|---|---|---|
| 0 | `hero-02-the-ark-on-the-desert-ridge` | 1 | 1 | (181, 16) | 661 × 661 | (16, 16, 992 × 661) | `The Ark — A Sleeping Leviathan of Wood` | the hero unit: the colossal gopher-wood ark with curved ribs, weathered planks and dark pitch seams resting on the desert ridge |
| 1 | `hero-01-precious-holy-spirit-dove` | 2 | 1 | (181, 693) | 661 × 661 | (16, 693, 992 × 661) | `The Precious Sweet Holy Spirit (as Dove)` | the hero unit: a luminous white dove with wings spread, the Precious Sweet Holy Spirit, haloed in warm gold light |
| 2 | `place-01-arid-valley-the-desert-ridge` | 3 | 1 | (181, 1370) | 661 × 661 | (16, 1370, 992 × 661) | `The Desert Ridge — The Arid Valley` | the place: the arid valley of cracked earth with the ribbed ark skeleton and scaffolding |

## References on the grid (slot by slot)

- **slot 0 — row 1, column 1 — (181, 16) 661 × 661 px:** `hero-02-the-ark-on-the-desert-ridge` — The Ark — A Sleeping Leviathan of Wood (hero unit — promotion sheet). Depicts: the hero unit: the colossal gopher-wood ark with curved ribs, weathered planks and dark pitch seams resting on the desert ridge. In-segment role: hero unit — the colossal gopher-wood ark on the desert ridge. Cell rect (16, 16) 992 × 661 px; image rect (181, 16) 661 × 661 px.
- **slot 1 — row 2, column 1 — (181, 693) 661 × 661 px:** `hero-01-precious-holy-spirit-dove` — The Precious Sweet Holy Spirit (as Dove) (hero unit — promotion sheet). Depicts: the hero unit: a luminous white dove with wings spread, the Precious Sweet Holy Spirit, haloed in warm gold light. In-segment role: hero unit — the luminous white dove perched above the work site. Cell rect (16, 693) 992 × 661 px; image rect (181, 693) 661 × 661 px.
- **slot 2 — row 3, column 1 — (181, 1370) 661 × 661 px:** `place-01-arid-valley-the-desert-ridge` — The Desert Ridge — The Arid Valley (place — places). Depicts: the place: the arid valley of cracked earth with the ribbed ark skeleton and scaffolding. In-segment role: place — the cracked valley and the ark scaffolding. Cell rect (16, 1370) 992 × 661 px; image rect (181, 1370) 661 × 661 px.

## How to use this atlas

For segment `seg-01` use this atlas as the reference sheet for the start-frame image: read each listed rectangle exactly as given, keep the grid intact, and do not resample across cell boundaries. Hover/point-sampling inside a slot rect returns that reference alone because the 16 px gutters separate every cell.
