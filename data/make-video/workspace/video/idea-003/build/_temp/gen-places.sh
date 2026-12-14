#!/bin/bash
# places driver (step 3.0) — sequential, retry-tolerant; the image server has a
# single generation slot shared with the other node agents.
# After EVERY generated image: rebuild places/index.html + append monitor progress.
set -u
ROOT=/Volumes/lok-data/clients/loklok/reactflow-socket-graph/data/make-video/workspace
SKILL="$ROOT/skills/image-flux-ai"
OUT="$ROOT/video/idea-003/build/places"
TMP="$ROOT/video/idea-003/build/_temp"
MON="$TMP/monitor.log"
LOG="$TMP/gen-places.log"
MAN="$TMP/places-items.json"
SERVER_PRIMARY="lok-macbookpro-m4.tail54627f.ts.net"
SERVER_FALLBACK="m1max64g-lok.tail54627f.ts.net"
cd "$SKILL" || exit 1

N=$(node -e "console.log(require('$MAN').length)")
echo "[$(date +%H:%M:%S)] places driver start — $N locations" >> "$LOG"

for i in $(seq 0 $((N-1))); do
  slug=$(node -e "console.log(require('$MAN')[$i].slug)")
  prompt=$(node -e "process.stdout.write(require('$MAN')[$i].prompt || require('fs').readFileSync('$TMP/prompt-'+require('$MAN')[$i].slug+'.txt','utf8').trim())")
  png="$OUT/$slug.png"
  if [ -s "$png" ]; then
    echo "[$(date +%H:%M:%S)] skip $slug (exists)" >> "$LOG"
  else
    server="$SERVER_PRIMARY"; tokarg=""
    ok=0
    for attempt in $(seq 1 60); do
      echo "[$(date +%H:%M:%S)] $slug attempt $attempt server=$server" >> "$LOG"
      node execution-code.ts --prompt "$prompt" --negative "" \
        --width 576 --height 1024 --steps 14 \
        --server "$server" $tokarg --output "$png" \
        > "$TMP/gen-$slug.log" 2>&1
      if [ -s "$png" ]; then ok=1; echo "[$(date +%H:%M:%S)] $slug OK" >> "$LOG"; break; fi
      if grep -qi "401\|invalid or expired\|needs an Unsloth Studio API key" "$TMP/gen-$slug.log" && [ "$server" = "$SERVER_PRIMARY" ]; then
        echo "[$(date +%H:%M:%S)] $slug auth failure -> fallback server" >> "$LOG"
        server="$SERVER_FALLBACK"
        tokarg="--token ${UNSLOTH_API_KEY:-}"
        sleep 5
      elif grep -qi "already generating" "$TMP/gen-$slug.log"; then
        sleep 20
      else
        echo "[$(date +%H:%M:%S)] $slug attempt $attempt retry: $(tail -1 "$TMP/gen-$slug.log")" >> "$LOG"
        sleep 25
      fi
    done
    if [ "$ok" != "1" ]; then
      echo "[$(date +%H:%M:%S)] $slug GAVE UP" >> "$LOG"
      echo "[--%] places: FAILED $slug ($((i+1))/$N)" >> "$MON"
      continue
    fi
  fi
  node "$TMP/build-places-index.mjs" >> "$LOG" 2>&1
  seed=$(grep -o "seed [0-9]*" "$TMP/gen-$slug.log" | tail -1 | awk '{print $2}')
  echo "$slug seed=${seed:-unknown}" >> "$TMP/places-seeds.txt"
  pct=$(( (i+1) * 100 / N ))
  echo "[$pct%] places: generated $slug ($((i+1))/$N) — places/index.html updated" >> "$MON"
done
node "$TMP/build-places-index.mjs" >> "$LOG" 2>&1
echo "[$(date +%H:%M:%S)] places driver done" >> "$LOG"
echo "[100%] places: all $N location stills processed — places/index.html final" >> "$MON"
