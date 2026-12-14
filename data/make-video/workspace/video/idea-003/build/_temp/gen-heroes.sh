#!/bin/bash
# step 1.0 promotion-sheet driver: one hero-unit still per promotional item.
# Sequential (single-slot image server), retry-tolerant, index.html + monitor
# updated after EVERY generated image.
set -u
ROOT=/Volumes/lok-data/clients/loklok/reactflow-socket-graph/data/make-video/workspace
SKILL="$ROOT/skills/image-flux-ai"
OUT="$ROOT/video/idea-003/build/promotion-sheet"
TMP="$ROOT/video/idea-003/build/_temp"
MON="$TMP/monitor.log"
LOG="$TMP/gen-heroes.log"
MAN="$TMP/promotion-items.json"
SERVER="${PROMO_SERVER:-lok-macbookpro-m4.tail54627f.ts.net}"
cd "$SKILL" || exit 1
N=$(node -e "console.log(require('$MAN').length)")
echo "[$(date +%H:%M:%S)] driver start — $N items, server=$SERVER" >> "$LOG"
for i in $(seq 0 $((N-1))); do
  slug=$(node -e "console.log(require('$MAN')[$i].slug)")
  png="$OUT/$slug.png"
  if [ -s "$png" ]; then
    echo "[$(date +%H:%M:%S)] skip $slug (exists)" >> "$LOG"
  else
    prompt=$(node -e "process.stdout.write(require('$MAN')[$i].prompt)")
    ok=0
    for attempt in $(seq 1 40); do
      echo "[$(date +%H:%M:%S)] $slug attempt $attempt" >> "$LOG"
      node execution-code.ts --prompt "$prompt" --width 576 --height 1024 \
        --steps 14 --server "$SERVER" --output "$png" \
        > "$TMP/gen-$slug.log" 2>&1
      if [ -s "$png" ]; then ok=1; echo "[$(date +%H:%M:%S)] $slug OK" >> "$LOG"; break; fi
      if grep -q "already generating" "$TMP/gen-$slug.log"; then sleep 20; else sleep 15; fi
    done
    if [ "$ok" != "1" ]; then
      echo "[$(date +%H:%M:%S)] $slug GAVE UP" >> "$LOG"
      echo "[--%] promotion_sheet: FAILED $slug" >> "$MON"; continue
    fi
  fi
  node "$TMP/build-index.mjs" >> "$LOG" 2>&1
  pct=$(( (i+1) * 100 / N ))
  echo "[$pct%] promotion_sheet: generated $slug ($((i+1))/$N) — promotion-sheet/index.html updated" >> "$MON"
done
node "$TMP/build-index.mjs" >> "$LOG" 2>&1
echo "[$(date +%H:%M:%S)] driver done" >> "$LOG"
echo "[100%] promotion_sheet: all $N hero-unit stills generated; index.html final" >> "$MON"
