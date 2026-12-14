#!/bin/bash
# usage: gen.sh <slug>
set -euo pipefail
W="/Volumes/lok-data/clients/loklok/reactflow-socket-graph/data/make-video/workspace"
SLUG="$1"
cd "$W/skills/image-flux-ai"
./execution-code.ts \
  --prompt "$(cat "$W/video/idea-003/build/_temp/prompt-$SLUG.txt")" \
  --negative "" \
  --width 576 --height 1024 --steps 14 \
  --server lok-macbookpro-m4.tail54627f.ts.net \
  --output "$W/video/idea-003/build/places/$SLUG.png"
