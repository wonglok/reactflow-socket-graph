#!/bin/bash
# Generate every remaining segment keyframe sequentially, refreshing the page
# and the shared progress manifest after each image.
set -u
cd "$(dirname "$0")"
BUILD=/Volumes/lok-data/clients/loklok/reactflow-socket-graph/data/make-video/workspace/video/noah-ark/build
SLUGS=${*:-$(node -e '
const p=require("'"$BUILD"'/segment-plan/segment-plan.json");
console.log(p.segments.map(s=>s.slug).join(" "));
')}
TOTAL=$(node -e 'console.log(require("'"$BUILD"'/segment-plan/segment-plan.json").segments.length)')

count_done() {
  node -e '
const fs=require("fs");
const p=require("'"$BUILD"'/segment-plan/segment-plan.json");
let n=0;
for(const s of p.segments){ const f="'"$BUILD"'/segment-image/"+s.slug+".png"; if(fs.existsSync(f)&&fs.statSync(f).size>0) n++; }
console.log(n);
'
}

for slug in $SLUGS; do
  if [ -f "$BUILD/segment-image/$slug.png" ]; then
    echo "== $slug already present, skipping"
  else
    echo "== generating $slug"
    node segment-images.generate.mjs "$slug" > "$BUILD/_temp/$slug.generate.log" 2>&1
    echo "   exit $?"
  fi
  D=$(count_done)
  node segment-images.build.mjs > /dev/null
  node segment-images.progress.mjs running "$D" "$TOTAL" "$D/$TOTAL segment keyframes rendered at 512 x 512" > /dev/null
  echo "   done $D/$TOTAL"
done
echo "== all segments attempted"
