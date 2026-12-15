# Atlas prompt — seg-13 · The Covenant of the Rain

**Atlas file:** `./seg-13-atlas-1024x2048.png` · **canvas:** 1024 × 2048 px · **grid:** 2 columns × 3 rows · **gutter:** 16 px · **outer margins:** 16/16/16/17 px (left/right/top/bottom) · **slots:** 6 used of 6

**Segment:** seg-13 · The Covenant of the Rain · Act III — Scene 6: The New World · t = 15.0–16.25 s (1.25 s)

## Atlas description

This is a single 1024 × 2048 texture atlas for segment `seg-13` (“The Covenant of the Rain”). It packs 6 reference images on one clean grid of 2 columns × 3 rows (6 slots; none left empty). Every reference is a 512 × 512 px still scaled uniformly (aspect ratio preserved) to fit its 488 × 661 px cell and rendered at 488 × 488 px, centred in that cell — nothing is cropped, stretched, squashed, overlapped or duplicated, and no reference appears twice. Gutters are a constant 16 px of flat dark background (#0b0e15) between neighbouring cells, with outer margins of 16 px left, 16 px right, 16 px top and 17 px bottom, so the grid is centred in the canvas. Slots are numbered from 0 in reading order: the first slot (index 0) is row 1 / column 1, index 1 closes row 1 at column 2, and numbering continues left-to-right, top-to-bottom. To address one reference, read the pixel rectangle listed as “position (x, y)” + “size (w × h)” below; every slot is occupied, so all 6 references are addressable.

## Slot map

| slot | ref | row | column | position (x, y) | size (w × h) | cell (x, y, w × h) | source file | depicts |
|---|---|---|---|---|---|---|---|---|
| 0 | `hero-06-the-rainbow-covenant` | 1 | 1 | (16, 102) | 488 × 488 | (16, 16, 488 × 661) | `The Covenant of the Rain` | the hero unit: a brilliant rainbow arching over green mountain slopes above a small band of robed figures |
| 1 | `noah-weathered-patriarch` | 1 | 2 | (520, 102) | 488 × 488 | (520, 16, 488 × 661) | `Noah` | Noah's face: weathered patriarch, silver-streaked braided beard, deep-set eyes under heavy brows |
| 2 | `clothes-noah-weathered-patriarch` | 2 | 1 | (16, 779) | 488 × 488 | (16, 693, 488 × 661) | `Noah — work clothes` | Noah's work clothes on a headless studio mannequin: oatmeal linen tunic, dark leather apron, olive-green cloak, cross-strap sandals |
| 3 | `naamah-protective-matriarch` | 2 | 2 | (520, 779) | 488 × 488 | (520, 693, 488 × 661) | `Naamah` | Naamah's face: strong-boned matriarch in a madder-red headwrap with steady, protective eyes |
| 4 | `clothes-naamah-matriarch` | 3 | 1 | (16, 1456) | 488 × 488 | (16, 1370, 488 × 661) | `Naamah — the matriarch's outfit` | Naamah's outfit on a headless mannequin: rose head wrap, beige under-tunic, oatmeal shrug shawl, grey apron, ochre skirt |
| 5 | `place-08-the-valley-of-the-rainbow` | 3 | 2 | (520, 1456) | 488 × 488 | (520, 1370, 488 × 661) | `The Valley of the Rainbow — The New World` | the place: the green renewed valley with a stream and the rainbow sky above |

## References on the grid (slot by slot)

- **slot 0 — row 1, column 1 — (16, 102) 488 × 488 px:** `hero-06-the-rainbow-covenant` — The Covenant of the Rain (hero unit — promotion sheet). Depicts: the hero unit: a brilliant rainbow arching over green mountain slopes above a small band of robed figures. In-segment role: hero unit — the rainbow covenant over the renewed valley. Cell rect (16, 16) 488 × 661 px; image rect (16, 102) 488 × 488 px.
- **slot 1 — row 1, column 2 — (520, 102) 488 × 488 px:** `noah-weathered-patriarch` — Noah (character — characters/faces). Depicts: Noah's face: weathered patriarch, silver-streaked braided beard, deep-set eyes under heavy brows. In-segment role: character face — Noah standing in the covenant. Cell rect (520, 16) 488 × 661 px; image rect (520, 102) 488 × 488 px.
- **slot 2 — row 2, column 1 — (16, 779) 488 × 488 px:** `clothes-noah-weathered-patriarch` — Noah — work clothes (character clothes — characters/clothes). Depicts: Noah's work clothes on a headless studio mannequin: oatmeal linen tunic, dark leather apron, olive-green cloak, cross-strap sandals. In-segment role: character clothes — tunic, apron, olive cloak. Cell rect (16, 693) 488 × 661 px; image rect (16, 779) 488 × 488 px.
- **slot 3 — row 2, column 2 — (520, 779) 488 × 488 px:** `naamah-protective-matriarch` — Naamah (character — characters/faces). Depicts: Naamah's face: strong-boned matriarch in a madder-red headwrap with steady, protective eyes. In-segment role: character face — Naamah beside Noah. Cell rect (520, 693) 488 × 661 px; image rect (520, 779) 488 × 488 px.
- **slot 4 — row 3, column 1 — (16, 1456) 488 × 488 px:** `clothes-naamah-matriarch` — Naamah — the matriarch's outfit (character clothes — characters/clothes). Depicts: Naamah's outfit on a headless mannequin: rose head wrap, beige under-tunic, oatmeal shrug shawl, grey apron, ochre skirt. In-segment role: character clothes — head wrap, under-tunic, shrug shawl. Cell rect (16, 1370) 488 × 661 px; image rect (16, 1456) 488 × 488 px.
- **slot 5 — row 3, column 2 — (520, 1456) 488 × 488 px:** `place-08-the-valley-of-the-rainbow` — The Valley of the Rainbow — The New World (place — places). Depicts: the place: the green renewed valley with a stream and the rainbow sky above. In-segment role: place — the green valley, stream and rainbow sky. Cell rect (520, 1370) 488 × 661 px; image rect (520, 1456) 488 × 488 px.

## How to use this atlas

For segment `seg-13` use this atlas as the reference sheet for the start-frame image: read each listed rectangle exactly as given, keep the grid intact, and do not resample across cell boundaries. Hover/point-sampling inside a slot rect returns that reference alone because the 16 px gutters separate every cell.
