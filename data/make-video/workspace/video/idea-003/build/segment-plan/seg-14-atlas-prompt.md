# Atlas prompt — seg-14 · The Promise Carried Up

**Atlas file:** `./seg-14-atlas-1024x2048.png` · **canvas:** 1024 × 2048 px · **grid:** 1 column × 3 rows · **gutter:** 16 px · **outer margins:** 16/16/16/17 px (left/right/top/bottom) · **slots:** 3 used of 3

**Segment:** seg-14 · The Promise Carried Up · Act III — Scene 6: The New World · t = 16.25–17.5 s (1.25 s)

## Atlas description

This is a single 1024 × 2048 texture atlas for segment `seg-14` (“The Promise Carried Up”). It packs 3 reference images on one clean grid of 1 column × 3 rows (3 slots; none left empty). Every reference is a 512 × 512 px still scaled uniformly (aspect ratio preserved) to fit its 992 × 661 px cell and rendered at 661 × 661 px, centred in that cell — nothing is cropped, stretched, squashed, overlapped or duplicated, and no reference appears twice. Gutters are a constant 16 px of flat dark background (#0b0e15) between neighbouring cells, with outer margins of 16 px left, 16 px right, 16 px top and 17 px bottom, so the grid is centred in the canvas. Slots are numbered from 0 in reading order: the first slot (index 0) is row 1 / column 1, and numbering continues left-to-right, top-to-bottom. To address one reference, read the pixel rectangle listed as “position (x, y)” + “size (w × h)” below; every listed slot is occupied, so all 3 references are addressable.

## Slot map

| slot | ref | row | column | position (x, y) | size (w × h) | cell (x, y, w × h) | source file | depicts |
|---|---|---|---|---|---|---|---|---|
| 0 | `hero-01-precious-holy-spirit-dove` | 1 | 1 | (181, 16) | 661 × 661 | (16, 16, 992 × 661) | `The Precious Sweet Holy Spirit (as Dove)` | the hero unit: centred full-frame hero shot of a luminous white dove descending with its wings fully spread, rendered as a high-end 3D animated feature film still in a stylized 3D CG style. |
| 1 | `hero-06-the-rainbow-covenant` | 2 | 1 | (181, 693) | 661 × 661 | (16, 693, 992 × 661) | `The Covenant of the Rain` | the hero unit: sweeping wide hero shot of a brilliant rainbow arching across a clearing sky over green mountain slopes, rendered as a high-end 3D animated feature film still in a stylized 3D CG style. |
| 2 | `place-08-the-valley-of-the-rainbow` | 3 | 1 | (181, 1370) | 661 × 661 | (16, 1370, 992 × 661) | `The Valley of the Rainbow — The New World` | the place: sweeping wide hero shot of a lush green valley freshly emerged from the flood, crowned by a brilliant rainbow arching across a clearing sky, rendered as a high-end 3D animated feature film still in a stylized 3D CG style. |

## References on the grid (slot by slot)

- **slot 0 — row 1, column 1 — (181, 16) 661 × 661 px:** `hero-01-precious-holy-spirit-dove` — The Precious Sweet Holy Spirit (as Dove) (hero unit — promotion sheet). Depicts: the hero unit: centred full-frame hero shot of a luminous white dove descending with its wings fully spread, rendered as a high-end 3D animated feature film still in a stylized 3D CG style. In-segment role: hero unit — the dove ascending into the rainbow. Cell rect (16, 16) 992 × 661 px; image rect (181, 16) 661 × 661 px.
- **slot 1 — row 2, column 1 — (181, 693) 661 × 661 px:** `hero-06-the-rainbow-covenant` — The Covenant of the Rain (hero unit — promotion sheet). Depicts: the hero unit: sweeping wide hero shot of a brilliant rainbow arching across a clearing sky over green mountain slopes, rendered as a high-end 3D animated feature film still in a stylized 3D CG style. In-segment role: hero unit — the rainbow covenant and the renewed valley. Cell rect (16, 693) 992 × 661 px; image rect (181, 693) 661 × 661 px.
- **slot 2 — row 3, column 1 — (181, 1370) 661 × 661 px:** `place-08-the-valley-of-the-rainbow` — The Valley of the Rainbow — The New World (place — places). Depicts: the place: sweeping wide hero shot of a lush green valley freshly emerged from the flood, crowned by a brilliant rainbow arching across a clearing sky, rendered as a high-end 3D animated feature film still in a stylized 3D CG style. In-segment role: place — the green valley below the ascending bird. Cell rect (16, 1370) 992 × 661 px; image rect (181, 1370) 661 × 661 px.

## How to use this atlas

For segment `seg-14` use this atlas as the reference sheet for the start-frame image: read each listed rectangle exactly as given, keep the grid intact, and do not resample across cell boundaries. Point-sampling inside a slot rect returns that reference alone because the 16 px gutters separate every cell.
