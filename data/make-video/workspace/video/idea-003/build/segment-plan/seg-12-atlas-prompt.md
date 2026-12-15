# Atlas prompt — seg-12 · Rest on Ararat

**Atlas file:** `./seg-12-atlas-1024x2048.png` · **canvas:** 1024 × 2048 px · **grid:** 1 column × 2 rows · **gutter:** 16 px · **outer margins:** 16/16/16/16 px (left/right/top/bottom) · **slots:** 2 used of 2

**Segment:** seg-12 · Rest on Ararat · Act II — Scene 4: The Receding Waters · t = 13.75–15.0 s (1.25 s)

## Atlas description

This is a single 1024 × 2048 texture atlas for segment `seg-12` (“Rest on Ararat”). It packs 2 reference images on one clean grid of 1 column × 2 rows (2 slots; none left empty). Every reference is a 512 × 512 px still scaled uniformly (aspect ratio preserved) to fit its 992 × 1000 px cell and rendered at 992 × 992 px, centred in that cell — nothing is cropped, stretched, squashed, overlapped or duplicated, and no reference appears twice. Gutters are a constant 16 px of flat dark background (#0b0e15) between neighbouring cells, with outer margins of 16 px left, 16 px right, 16 px top and 16 px bottom, so the grid is centred in the canvas. Slots are numbered from 0 in reading order: the first slot (index 0) is row 1 / column 1, and numbering continues left-to-right, top-to-bottom. To address one reference, read the pixel rectangle listed as “position (x, y)” + “size (w × h)” below; every listed slot is occupied, so all 2 references are addressable.

## Slot map

| slot | ref | row | column | position (x, y) | size (w × h) | cell (x, y, w × h) | source file | depicts |
|---|---|---|---|---|---|---|---|---|
| 0 | `hero-02-the-ark-on-the-desert-ridge` | 1 | 1 | (16, 20) | 992 × 992 | (16, 16, 992 × 1000) | `The Ark — A Sleeping Leviathan of Wood` | the hero unit: wide three-quarter establishing shot of a colossal gopher-wood ark resting on the floor of an arid valley, rendered as a high-end 3D animated feature film still in a stylized 3D CG style. |
| 1 | `place-07-the-mountains-of-ararat` | 2 | 1 | (16, 1036) | 992 × 992 | (16, 1032, 992 × 1000) | `The Mountains of Ararat` | the place: majestic wide landscape shot of jagged mountain peaks breaking free of receding floodwaters, rendered as a high-end 3D animated feature film still in a stylized 3D CG style. |

## References on the grid (slot by slot)

- **slot 0 — row 1, column 1 — (16, 20) 992 × 992 px:** `hero-02-the-ark-on-the-desert-ridge` — The Ark — A Sleeping Leviathan of Wood (hero unit — promotion sheet). Depicts: the hero unit: wide three-quarter establishing shot of a colossal gopher-wood ark resting on the floor of an arid valley, rendered as a high-end 3D animated feature film still in a stylized 3D CG style. In-segment role: hero unit — the ark at rest on the rock shoulder. Cell rect (16, 16) 992 × 1000 px; image rect (16, 20) 992 × 992 px.
- **slot 1 — row 2, column 1 — (16, 1036) 992 × 992 px:** `place-07-the-mountains-of-ararat` — The Mountains of Ararat (place — places). Depicts: the place: majestic wide landscape shot of jagged mountain peaks breaking free of receding floodwaters, rendered as a high-end 3D animated feature film still in a stylized 3D CG style. In-segment role: place — the peaks, mist and olive saplings of Ararat. Cell rect (16, 1032) 992 × 1000 px; image rect (16, 1036) 992 × 992 px.

## How to use this atlas

For segment `seg-12` use this atlas as the reference sheet for the start-frame image: read each listed rectangle exactly as given, keep the grid intact, and do not resample across cell boundaries. Point-sampling inside a slot rect returns that reference alone because the 16 px gutters separate every cell.
