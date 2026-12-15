# Atlas prompt — seg-03 · Pitch and Pulley

**Atlas file:** `./seg-03-atlas-1024x2048.png` · **canvas:** 1024 × 2048 px · **grid:** 2 columns × 3 rows · **gutter:** 16 px · **outer margins:** 16/16/16/17 px (left/right/top/bottom) · **slots:** 6 used of 6

**Segment:** seg-03 · Pitch and Pulley · Act I — Scene 1: The Desert Ridge · t = 2.5–3.75 s (1.25 s)

## Atlas description

This is a single 1024 × 2048 texture atlas for segment `seg-03` (“Pitch and Pulley”). It packs 6 reference images on one clean grid of 2 columns × 3 rows (6 slots; none left empty). Every reference is a 512 × 512 px still scaled uniformly (aspect ratio preserved) to fit its 488 × 661 px cell and rendered at 488 × 488 px, centred in that cell — nothing is cropped, stretched, squashed, overlapped or duplicated, and no reference appears twice. Gutters are a constant 16 px of flat dark background (#0b0e15) between neighbouring cells, with outer margins of 16 px left, 16 px right, 16 px top and 17 px bottom, so the grid is centred in the canvas. Slots are numbered from 0 in reading order: the first slot (index 0) is row 1 / column 1, index 1 closes row 1 at column 2, and numbering continues left-to-right, top-to-bottom. To address one reference, read the pixel rectangle listed as “position (x, y)” + “size (w × h)” below; every slot is occupied, so all 6 references are addressable.

## Slot map

| slot | ref | row | column | position (x, y) | size (w × h) | cell (x, y, w × h) | source file | depicts |
|---|---|---|---|---|---|---|---|---|
| 0 | `hero-02-the-ark-on-the-desert-ridge` | 1 | 1 | (16, 102) | 488 × 488 | (16, 16, 488 × 661) | `The Ark — A Sleeping Leviathan of Wood` | the hero unit: the colossal gopher-wood ark with curved ribs, weathered planks and dark pitch seams resting on the desert ridge |
| 1 | `shem-methodical-firstborn` | 1 | 2 | (520, 102) | 488 × 488 | (520, 16, 488 × 661) | `Shem` | Shem's face: methodical eldest son in his early thirties, calm features, close-cropped dark beard |
| 2 | `clothes-shem-master-builder` | 2 | 1 | (16, 779) | 488 × 488 | (16, 693, 488 × 661) | `Shem — builder's kit` | Shem's builder's kit on a headless mannequin: cream tunic, tan leather apron, red-brown sash, bracers, head wrap |
| 3 | `japheth-gentle-youngest` | 2 | 2 | (520, 779) | 488 × 488 | (520, 693, 488 × 661) | `Japheth` | Japheth's face: slender youngest son with sandy curls, freckles and wide open eyes |
| 4 | `clothes-japheth-gentle-shepherd` | 3 | 1 | (16, 1456) | 488 × 488 | (16, 1370, 488 × 661) | `Japheth — shepherd's kit` | Japheth's outfit on a headless mannequin: sage-green robe, cream sheepskin-fleece vest, braided rope belt |
| 5 | `place-01-arid-valley-the-desert-ridge` | 3 | 2 | (520, 1456) | 488 × 488 | (520, 1370, 488 × 661) | `The Desert Ridge — The Arid Valley` | the place: the arid valley of cracked earth with the ribbed ark skeleton and scaffolding |

## References on the grid (slot by slot)

- **slot 0 — row 1, column 1 — (16, 102) 488 × 488 px:** `hero-02-the-ark-on-the-desert-ridge` — The Ark — A Sleeping Leviathan of Wood (hero unit — promotion sheet). Depicts: the hero unit: the colossal gopher-wood ark with curved ribs, weathered planks and dark pitch seams resting on the desert ridge. In-segment role: hero unit — the ark hull being sealed. Cell rect (16, 16) 488 × 661 px; image rect (16, 102) 488 × 488 px.
- **slot 1 — row 1, column 2 — (520, 102) 488 × 488 px:** `shem-methodical-firstborn` — Shem (character — characters/faces). Depicts: Shem's face: methodical eldest son in his early thirties, calm features, close-cropped dark beard. In-segment role: character face — Shem, eldest son. Cell rect (520, 16) 488 × 661 px; image rect (520, 102) 488 × 488 px.
- **slot 2 — row 2, column 1 — (16, 779) 488 × 488 px:** `clothes-shem-master-builder` — Shem — builder's kit (character clothes — characters/clothes). Depicts: Shem's builder's kit on a headless mannequin: cream tunic, tan leather apron, red-brown sash, bracers, head wrap. In-segment role: character clothes — apron, tool belt, head wrap. Cell rect (16, 693) 488 × 661 px; image rect (16, 779) 488 × 488 px.
- **slot 3 — row 2, column 2 — (520, 779) 488 × 488 px:** `japheth-gentle-youngest` — Japheth (character — characters/faces). Depicts: Japheth's face: slender youngest son with sandy curls, freckles and wide open eyes. In-segment role: character face — Japheth, youngest son. Cell rect (520, 693) 488 × 661 px; image rect (520, 779) 488 × 488 px.
- **slot 4 — row 3, column 1 — (16, 1456) 488 × 488 px:** `clothes-japheth-gentle-shepherd` — Japheth — shepherd's kit (character clothes — characters/clothes). Depicts: Japheth's outfit on a headless mannequin: sage-green robe, cream sheepskin-fleece vest, braided rope belt. In-segment role: character clothes — sage robe, fleece vest, rope belt. Cell rect (16, 1370) 488 × 661 px; image rect (16, 1456) 488 × 488 px.
- **slot 5 — row 3, column 2 — (520, 1456) 488 × 488 px:** `place-01-arid-valley-the-desert-ridge` — The Desert Ridge — The Arid Valley (place — places). Depicts: the place: the arid valley of cracked earth with the ribbed ark skeleton and scaffolding. In-segment role: place — the ark flank and work site. Cell rect (520, 1370) 488 × 661 px; image rect (520, 1456) 488 × 488 px.

## How to use this atlas

For segment `seg-03` use this atlas as the reference sheet for the start-frame image: read each listed rectangle exactly as given, keep the grid intact, and do not resample across cell boundaries. Hover/point-sampling inside a slot rect returns that reference alone because the 16 px gutters separate every cell.
