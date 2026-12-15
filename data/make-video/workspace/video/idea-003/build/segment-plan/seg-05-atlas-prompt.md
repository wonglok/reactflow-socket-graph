# Atlas prompt — seg-05 · The Laughingstock

**Atlas file:** `./seg-05-atlas-1024x2048.png` · **canvas:** 1024 × 2048 px · **grid:** 2 columns × 3 rows · **gutter:** 16 px · **outer margins:** 16/16/16/17 px (left/right/top/bottom) · **slots:** 6 used of 6

**Segment:** seg-05 · The Laughingstock · Act I — Scene 1: The Desert Ridge · t = 5.0–6.25 s (1.25 s)

## Atlas description

This is a single 1024 × 2048 texture atlas for segment `seg-05` (“The Laughingstock”). It packs 6 reference images on one clean grid of 2 columns × 3 rows (6 slots; none left empty). Every reference is a 512 × 512 px still scaled uniformly (aspect ratio preserved) to fit its 488 × 661 px cell and rendered at 488 × 488 px, centred in that cell — nothing is cropped, stretched, squashed, overlapped or duplicated, and no reference appears twice. Gutters are a constant 16 px of flat dark background (#0b0e15) between neighbouring cells, with outer margins of 16 px left, 16 px right, 16 px top and 17 px bottom, so the grid is centred in the canvas. Slots are numbered from 0 in reading order: the first slot (index 0) is row 1 / column 1, index 1 closes row 1 at column 2, and numbering continues left-to-right, top-to-bottom. To address one reference, read the pixel rectangle listed as “position (x, y)” + “size (w × h)” below; every slot is occupied, so all 6 references are addressable.

## Slot map

| slot | ref | row | column | position (x, y) | size (w × h) | cell (x, y, w × h) | source file | depicts |
|---|---|---|---|---|---|---|---|---|
| 0 | `hero-02-the-ark-on-the-desert-ridge` | 1 | 1 | (16, 102) | 488 × 488 | (16, 16, 488 × 661) | `The Ark — A Sleeping Leviathan of Wood` | the hero unit: the colossal gopher-wood ark with curved ribs, weathered planks and dark pitch seams resting on the desert ridge |
| 1 | `bala-mocking-townsman` | 1 | 2 | (520, 102) | 488 × 488 | (520, 16, 488 × 661) | `Bala` | Bala's face: a mocking townsman with a sneering, dismissive expression |
| 2 | `clothes-bala-townsman` | 2 | 1 | (16, 779) | 488 × 488 | (16, 693, 488 × 661) | `Bala — city finery` | Bala's city finery on a headless mannequin: teal tunic with gold trim, bronze jewellery, pleated kilt |
| 3 | `eldad-jeering-townsman` | 2 | 2 | (520, 779) | 488 × 488 | (520, 693, 488 × 661) | `Eldad` | Eldad's face: a jeering townsman, loud and contemptuous |
| 4 | `clothes-eldad-townsmann` | 3 | 1 | (16, 1456) | 488 × 488 | (16, 1370, 488 × 661) | `Eldad — city wear` | Eldad's city wear on a headless mannequin: rust embroidered tunic, ochre sash, sandals |
| 5 | `place-03-the-distant-city-walls` | 3 | 2 | (520, 1456) | 488 × 488 | (520, 1370, 488 × 661) | `The Distant City Walls of the Valley` | the place: the ring of mud-brick city walls and squat towers on the dusty plain |

## References on the grid (slot by slot)

- **slot 0 — row 1, column 1 — (16, 102) 488 × 488 px:** `hero-02-the-ark-on-the-desert-ridge` — The Ark — A Sleeping Leviathan of Wood (hero unit — promotion sheet). Depicts: the hero unit: the colossal gopher-wood ark with curved ribs, weathered planks and dark pitch seams resting on the desert ridge. In-segment role: hero unit — the ark looming behind the crowd. Cell rect (16, 16) 488 × 661 px; image rect (16, 102) 488 × 488 px.
- **slot 1 — row 1, column 2 — (520, 102) 488 × 488 px:** `bala-mocking-townsman` — Bala (character — characters/faces). Depicts: Bala's face: a mocking townsman with a sneering, dismissive expression. In-segment role: character face — Bala, the mocking townsman. Cell rect (520, 16) 488 × 661 px; image rect (520, 102) 488 × 488 px.
- **slot 2 — row 2, column 1 — (16, 779) 488 × 488 px:** `clothes-bala-townsman` — Bala — city finery (character clothes — characters/clothes). Depicts: Bala's city finery on a headless mannequin: teal tunic with gold trim, bronze jewellery, pleated kilt. In-segment role: character clothes — teal tunic with gold trim, bronze jewellery. Cell rect (16, 693) 488 × 661 px; image rect (16, 779) 488 × 488 px.
- **slot 3 — row 2, column 2 — (520, 779) 488 × 488 px:** `eldad-jeering-townsman` — Eldad (character — characters/faces). Depicts: Eldad's face: a jeering townsman, loud and contemptuous. In-segment role: character face — Eldad, the jeering townsman. Cell rect (520, 693) 488 × 661 px; image rect (520, 779) 488 × 488 px.
- **slot 4 — row 3, column 1 — (16, 1456) 488 × 488 px:** `clothes-eldad-townsmann` — Eldad — city wear (character clothes — characters/clothes). Depicts: Eldad's city wear on a headless mannequin: rust embroidered tunic, ochre sash, sandals. In-segment role: character clothes — rust tunic with embroidery, ochre sash. Cell rect (16, 1370) 488 × 661 px; image rect (16, 1456) 488 × 488 px.
- **slot 5 — row 3, column 2 — (520, 1456) 488 × 488 px:** `place-03-the-distant-city-walls` — The Distant City Walls of the Valley (place — places). Depicts: the place: the ring of mud-brick city walls and squat towers on the dusty plain. In-segment role: place — the city these townsmen come from. Cell rect (520, 1370) 488 × 661 px; image rect (520, 1456) 488 × 488 px.

## How to use this atlas

For segment `seg-05` use this atlas as the reference sheet for the start-frame image: read each listed rectangle exactly as given, keep the grid intact, and do not resample across cell boundaries. Hover/point-sampling inside a slot rect returns that reference alone because the 16 px gutters separate every cell.
