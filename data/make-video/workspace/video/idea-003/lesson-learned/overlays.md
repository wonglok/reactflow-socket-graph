# Lessons Learned — Overlays (step 8.0)

Renderer: `video/idea-003/build/_temp/overlays/render-overlays.ts` (TypeScript, Node >= 23, no build step)
Rasteriser: `video/_shared/build/_temp/html-to-png.ts` → headless Google Chrome → `sips` resample
Output: `video/idea-003/build/overlays/<slug>.png` (24 files, 576×1024, alpha) + `overlays/index.html`
QA: `build/_temp/overlays/qa/*.json`, `qa-composite/contact-sheet.png`, `qa-verify/report.json`

## Accepted patterns
- **Author the overlay as HTML + CSS, never as a bitmap.** One shared CSS block carries the brand:
  ink `#0f1115`, panel `#171a21`, dove `#f4f7fb`, gold `#ffd166`, sky `#7cc4ff`, leaf `#3ddc97`, teal `#16323f`.
  The film's art style is translated to type, light and texture: warm key from the upper left, cool teal in the
  shadows, a volumetric light shaft, 7% 35mm grain, deep vignette, hairline gold rules, serif display face for the
  film's voice and the system sans for interface metadata.
- **Rasterise at 2× and resample down** (`--force-device-scale-factor=2` + `sips --resampleWidth 576`).
  Type edges, hairline rules and the grain layer stay crisp at 576×1024 and the PNG keeps its alpha channel.
- `--default-background-color=00000000` + `html,body{background:transparent}` is what produces a usable
  transparent overlay; without it Chrome paints opaque white and the overlay hides the shot.
- **Full-canvas PNG, exact video size (576×1024), alpha, positioned at 0:0** — step 9.0 then needs only
  `[0:v][1:v]overlay=0:0:format=auto:enable='between(t,a,b)'`. No scaling, no keying, no per-overlay offsets.
- **Two overlay grammars, and the QA thresholds must know which one they are looking at:**
  full-frame cards (title, act, hero motif, pull quote, end card) scrim the whole canvas by design
  (coverage 40–100%); interface elements (lower thirds, corner brand bug) scope their scrim and grain to their
  own inset panel (lower thirds 3–32%, brand bug 0.3–6%). A lower third that reports ~100% coverage is broken,
  not stylistic.
- **One overlay per unique slug, never overwritten.** A revision that fails QA is *moved* to
  `build/_temp/overlays/rejected/` and the slug is re-issued (`-v2`, `-v3`), so everything in `build/overlays/`
  passed QA and step 9.0 can trust the folder.
- **Rebuild `overlays/index.html` after every single overlay render**, keeping the shared navigation menu on top
  and a `N/24 generated` progress bar, so the page is never stale even if the run dies mid-way.
- **Re-run the renderer for QA, not just for rendering.** The loop re-measures every PNG already on disk
  (`sips` dimensions/alpha + `ffmpeg alphaextract` → coverage, mean alpha, ink bbox) and only re-renders what is
  missing or failing — idempotent, cheap, and it keeps the manifest and index numbers honest.
- **Reproducibility check:** re-render each shipped PNG from its saved HTML source into a scratch folder and
  pixel-diff it against the file in `build/overlays/` (`verify-overlays.ts`). 24/24 matched at mean channel
  difference 0/255, which is what proves the shipped PNG really is the raster of that HTML+CSS.
- **Visual QA beats automated QA.** Composite the overlay over a real still and read it at full size before
  accept; the automated pass cannot see that a mark sits on the dove's head or that a caption washes out across a
  bright sky. Keep a contact sheet of the whole set composited over the film's stills.

## Rejected patterns
- **Global grain / scrim on an interface element.** v1 of every lower third carried the full-frame grain layer:
  100% canvas coverage, mean alpha 114, and the segment footage outside the panel was washed. Grain and scrim are
  now applied only on full-frame cards.
- **A `conic-gradient` rainbow** on the end card read as a colour-wheel blob across the lower half of the shot.
  Use a stroked SVG arc with a blurred under-stroke instead.
- **A brand mark placed where the shot already has its subject** (the v1/v2 hero motif sat the dove on the dove).
  Give the mark its own light shaft and a soft local scrim behind the text stack.
- **Trusting an automated "pass" as acceptance.** v1 lower thirds passed dimensions and alpha and were still
  wrong by eye.
- **Decoding the alpha plane as UTF-8.** `ffmpeg -f rawvideo -pix_fmt gray` output must be read as a Buffer;
  a `encoding:"utf8"` spawn produced impossible bounding boxes until QA v2 caught it.
- Reusing a slug for a re-render, or leaving a failed revision in `build/overlays/` where step 9.0 would pick it up.
- Assuming `/usr/bin/cp` exists on the host — copy in-process instead.

## Numbers from this run
- 24 overlays: 1 title card, 3 act cards, 16 lower thirds (one per segment), 1 hero-unit motif, 1 pull quote,
  1 end card, 1 corner brand bug; 16 retired revisions archived in `build/_temp/overlays/rejected/`.
- 576×1024, alpha, 24/24 QA accept; lower thirds 13.3–15.0% coverage, corner bug 2.34%, full-frame cards 100%.
- Timeline in `overlays-manifest.json`: `at`/`dur` per slug, 20.00 s total (16 × 1.25 s).
