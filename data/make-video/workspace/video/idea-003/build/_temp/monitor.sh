#!/bin/bash
# usage: monitor.sh <percent> <message>
LOG="/Volumes/lok-data/clients/loklok/reactflow-socket-graph/data/make-video/workspace/video/idea-003/build/_temp/monitor.log"
printf '[%s%%] places: %s\n' "$1" "$2" >> "$LOG"
tail -1 "$LOG"
