#!/bin/bash
# Step 2.1 characters-faces batch generator (FLUX.3-klein, 512x512, 14 steps, CFG 1).
# Sequential (single-slot image server), retry + fallback server tolerant.
# Rewrites characters/faces/index.html after EACH image and reports monitor progress every 10%.
set -u
ROOT=/Volumes/lok-data/clients/loklok/reactflow-socket-graph/data/make-video/workspace
SKILL="$ROOT/skills/image-flux-ai"
OUT="$ROOT/video/idea-003/build/characters/faces"
TMP="$ROOT/video/idea-003/build/_temp"
PROMPTS="$TMP/prompt-faces"
MAN="$TMP/faces-items.json"
LOG="$TMP/gen-faces.log"
MON="$TMP/monitor.log"
SERVER="${FACES_SERVER:-lok-macbookpro-m4.tail54627f.ts.net}"
FALLBACK="${FACES_FALLBACK:-m1max64g-lok.tail54627f.ts.net}"
FB_KEY_ENV="UNSLOTH_API_KEY"
cd "$SKILL" || exit 1
mkdir -p "$OUT" "$PROMPTS"

N=$(node -e "console.log(require('$MAN').length)")
echo "[$(date +%H:%M:%S)] faces driver start — $N items, server=$SERVER" >> "$LOG"
echo "[0%] characters_faces: start — $N character faces queued (512x512, 14 steps, FLUX.3 Klein), index rebuilt" >> "$MON"

for i in $(seq 0 $((N-1))); do
  slug=$(node -e "console.log(require('$MAN')[$i].slug)")
  png="$OUT/$slug.png"
  if [ -f "$png" ]; then
    echo "[$(date +%H:%M:%S)] skip $slug (exists)" >> "$LOG"
  else
    node -e "process.stdout.write(require('$MAN')[$i].prompt + ' High-end 3D animated feature film still, stylized 3D CG render, caricatured appealing proportions, soft rounded sculpted forms, large expressive eyes with glossy catch-lights, smooth skin with subtle subsurface scattering, tactile stylized materials with simplified fabric folds and sculpted hair clumps, rich cinematic lighting with soft global illumination, warm bounce light, volumetric atmospheric depth, gentle colour in the shadows, 35mm cinematic lens with shallow depth of field, vibrant harmonious palette, clean silhouette read.')" > "$PROMPTS/$slug.txt"
    ok=0
    for attempt in $(seq 1 60); do
      echo "[$(date +%H:%M:%S)] $slug attempt $attempt server=$SERVER" >> "$LOG"
      node execution-code.ts --prompt "$(cat "$PROMPTS/$slug.txt")" \
        --width 512 --height 512 --steps 14 --server "$SERVER" \
        --output "$png" > "$TMP/gen-face-$slug.log" 2>&1
      if [ -s "$png" ]; then ok=1; echo "[$(date +%H:%M:%S)] $slug OK ($SERVER)" >> "$LOG"; break; fi
      if grep -q "already generating" "$TMP/gen-face-$slug.log"; then
        sleep 15; continue
      fi
      echo "[$(date +%H:%M:%S)] $slug attempt $attempt failed: $(tail -1 "$TMP/gen-face-$slug.log")" >> "$LOG"
      # fallback server with its own key
      echo "[$(date +%H:%M:%S)] $slug retry on fallback $FALLBACK" >> "$LOG"
      REMOTE_UNSLOTH_API_KEY="${!FB_KEY_ENV:-}" node execution-code.ts --prompt "$(cat "$PROMPTS/$slug.txt")" \
        --width 512 --height 512 --steps 14 --server "$FALLBACK" \
        --output "$png" > "$TMP/gen-face-$slug-fb.log" 2>&1
      if [ -s "$png" ]; then ok=1; echo "[$(date +%H:%M:%S)] $slug OK ($FALLBACK)" >> "$LOG"; break; fi
      sleep 20
    done
    if [ "$ok" != "1" ]; then
      echo "[$(date +%H:%M:%S)] $slug GAVE UP" >> "$LOG"
      echo "[--%] characters_faces: FAILED $slug (no PNG after retries)" >> "$MON"
      continue
    fi
  fi
  node "$TMP/build-faces-index.mjs" >> "$LOG" 2>&1
  pct=$(( (i+1) * 100 / N ))
  echo "[$pct%] characters_faces: generated $slug ($((i+1))/$N) — characters/faces/index.html updated" >> "$MON"
done
node "$TMP/build-faces-index.mjs" >> "$LOG" 2>&1
echo "[$(date +%H:%M:%S)] faces driver done" >> "$LOG"
echo "[100%] characters_faces: all $N face images processed — characters-faces/index.html final" >> "$MON"
