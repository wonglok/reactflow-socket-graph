# Atlas prompt — seg-11 · The Olive Leaf

**Atlas file:** `./seg-11-atlas-1024x2048.png` · **canvas:** 1024 × 2048 px · **grid:** 2 columns × 2 rows · **gutter:** 16 px · **outer margins:** 16/16/16/16 px (left/right/top/bottom) · **slots:** 4 used of 4

**Segment:** seg-11 · The Olive Leaf · Act II — Scene 5: The Dove and the Promise · t = 12.5–13.75 s (1.25 s)

## Atlas description

This is a single 1024 × 2048 texture atlas for segment `seg-11` (“The Olive Leaf”). It packs 4 reference images on one clean grid of 2 columns × 2 rows (4 slots; none left empty). Every reference is a 512 × 512 px still scaled uniformly (aspect ratio preserved) to fit its 488 × 1000 px cell and rendered at 488 × 488 px, centred in that cell — nothing is cropped, stretched, squashed, overlapped or duplicated, and no reference appears twice. Gutters are a constant 16 px of flat dark background (#0b0e15) between neighbouring cells, with outer margins of 16 px left, 16 px right, 16 px top and 16 px bottom, so the grid is centred in the canvas. Slots are numbered from 0 in reading order: the first slot (index 0) is row 1 / column 1, and numbering continues left-to-right, top-to-bottom. To address one reference, read the pixel rectangle listed as “position (x, y)” + “size (w × h)” below; every listed slot is occupied, so all 4 references are addressable.

## Slot map

| slot | ref | row | column | position (x, y) | size (w × h) | cell (x, y, w × h) | source file | depicts |
|---|---|---|---|---|---|---|---|---|
| 0 | `hero-05-the-dove-and-the-olive-leaf` | 1 | 1 | (16, 272) | 488 × 488 | (16, 16, 488 × 1000) | `The Dove Returns with the Olive Leaf` | the hero unit: intimate medium-close hero shot of a white dove alighting on an outstretched forearm, carrying a fresh green olive leaf in its beak, rendered as a high-end 3D animated feature film still in a stylized 3D CG style. |
| 1 | `noah-weathered-patriarch` | 1 | 2 | (520, 272) | 488 × 488 | (520, 16, 488 × 1000) | `Noah` | the character face: eye-level medium close-up portrait of an ancient patriarch in his later years: a weathered, resolute face creased by decades of sun and salt wind, a thick silver-streaked beard braided loosely at the chin, deep-set eyes beneath heavy brows, and sturdy shoulders wrapped in a coarse undyed wool mantle. |
| 2 | `clothes-noah-weathered-patriarch` | 2 | 1 | (16, 1288) | 488 × 488 | (16, 1032, 488 × 1000) | `Noah — work clothes` | the character clothes: Noah's work clothes: coarse undyed oatmeal linen tunic with a deep V-neck and rolled sleeves, heavy dark-brown leather work apron on shoulder straps with a frayed hemp rope tie, short sand-coloured wool breeches, cross-strap … |
| 3 | `place-05-the-ark-interior-timber-hold` | 2 | 2 | (520, 1288) | 488 × 488 | (520, 1032, 488 × 1000) | `The Ark Interior — The Timber Hold` | the place: intimate wide interior shot inside the belly of a colossal wooden ark, rendered as a high-end 3D animated feature film still in a stylized 3D CG style. |

## References on the grid (slot by slot)

- **slot 0 — row 1, column 1 — (16, 272) 488 × 488 px:** `hero-05-the-dove-and-the-olive-leaf` — The Dove Returns with the Olive Leaf (hero unit — promotion sheet). Depicts: the hero unit: intimate medium-close hero shot of a white dove alighting on an outstretched forearm, carrying a fresh green olive leaf in its beak, rendered as a high-end 3D animated feature film still in a stylized 3D CG style. In-segment role: hero unit — the dove with the olive leaf on Noah's forearm. Cell rect (16, 16) 488 × 1000 px; image rect (16, 272) 488 × 488 px.
- **slot 1 — row 1, column 2 — (520, 272) 488 × 488 px:** `noah-weathered-patriarch` — Noah (character — characters/faces). Depicts: the character face: eye-level medium close-up portrait of an ancient patriarch in his later years: a weathered, resolute face creased by decades of sun and salt wind, a thick silver-streaked beard braided loosely at the chin, deep-set eyes beneath heavy brows, and sturdy shoulders wrapped in a coarse undyed wool mantle. In-segment role: character face — Noah receiving the dove. Cell rect (520, 16) 488 × 1000 px; image rect (520, 272) 488 × 488 px.
- **slot 2 — row 2, column 1 — (16, 1288) 488 × 488 px:** `clothes-noah-weathered-patriarch` — Noah — work clothes (character clothes — characters/clothes). Depicts: the character clothes: Noah's work clothes: coarse undyed oatmeal linen tunic with a deep V-neck and rolled sleeves, heavy dark-brown leather work apron on shoulder straps with a frayed hemp rope tie, short sand-coloured wool breeches, cross-strap … In-segment role: character clothes — the undyed wool sleeve and apron in frame. Cell rect (16, 1032) 488 × 1000 px; image rect (16, 1288) 488 × 488 px.
- **slot 3 — row 2, column 2 — (520, 1288) 488 × 488 px:** `place-05-the-ark-interior-timber-hold` — The Ark Interior — The Timber Hold (place — places). Depicts: the place: intimate wide interior shot inside the belly of a colossal wooden ark, rendered as a high-end 3D animated feature film still in a stylized 3D CG style. In-segment role: place — the timber hold, light shaft and stalls. Cell rect (520, 1032) 488 × 1000 px; image rect (520, 1288) 488 × 488 px.

## How to use this atlas

For segment `seg-11` use this atlas as the reference sheet for the start-frame image: read each listed rectangle exactly as given, keep the grid intact, and do not resample across cell boundaries. Point-sampling inside a slot rect returns that reference alone because the 16 px gutters separate every cell.
