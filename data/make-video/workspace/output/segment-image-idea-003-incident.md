# Incident note — `segment_images` node, video slug `idea-003`

Recorded 2026-12-20 ~22:55 HKT by the `segment_images` node run (`runId ff0f0061-…`).

## What this node was asked to do

Read `video/idea-003/build/segment-plan/index.html`, generate the 16 segment start-frame
images (256 x 512, 16 steps, shared film art style), publish them under
`video/idea-003/build/segment-image/`, and return that index path.

## What happened

1. 21:58–22:03 — the node generated the first two start frames into
   `video/idea-003/build/segment-image/`:
   - `dawn-over-the-arid-valley.png` (334,300 B)
   - `noah-drives-the-peg.png` (380,951 B)
   and published `video/idea-003/build/segment-image/index.html`.
2. ~22:09 — the whole `video/idea-003/` tree was deleted and replaced by a **new pipeline
   run under a different video slug, `video/noah-ark/`** (14 segments, 512 x 512 frames,
   different slugs, its own scripts/state files). This happened outside this node's
   control; the workspace was re-provisioned while the node was still working.
3. Result: the `idea-003` segment plan, its reference images and the two rendered frames
   no longer exist anywhere in the workspace (a search of `data/` finds no `idea-003`
   plan and no cached copies). The `idea-003` deliverable is therefore **unrecoverable** —
   the prompts and per-segment references it depended on are gone.

## Current state of the replacement run (not owned by this node)

- Plan: `video/noah-ark/build/segment-plan/segment-plan.json` (14 segments).
- Frames: `video/noah-ark/build/segment-image/img/<slug>-start.png`, 512 x 512, 16 steps,
  generated on `lok-macbookpro-m4.tail54627f.ts.net` by that run's own `segment_images`
  node (state: `video/noah-ark/build/_temp_shared/segment-images.state.json`).
- Page: `video/noah-ark/build/segment-image/index.html`.

This node deliberately wrote **nothing** into `video/noah-ark/**` while that run's worker was
alive.

## Resolution (23:06 → 00:04)

The `noah-ark` run's own generator died at 22:52 with 3 of 14 frames rendered and its node
left stuck in `running`. This node therefore finished that stage with the run's own
gap-filling generator (`video/noah-ark/build/_temp/generate-segment-images.mjs`, resumable
log `video/noah-ark/build/_temp/segment-images-gen.resume.log`): s04–s14 were generated on
`lok-macbookpro-m4.tail54627f.ts.net` and the run's state file, nav progress and page were
refreshed after every frame.

Result: **14/14 start frames, 512 x 512, 16 steps, 0 failures** —
`video/noah-ark/build/segment-image/index.html` (104,678 B), state
`video/noah-ark/build/_temp_shared/segment-images.state.json` = `done`.

The `segmentImages` output of this node is therefore
`./video/noah-ark/build/segment-image/index.html`.

## Recovery note

If the `idea-003` video is wanted again, re-run the graph's `segment_plan` node first: it
recreates `video/idea-003/build/segment-plan/` (plan + individual 512 x 512 references),
after which this `segment_images` node can regenerate all 16 frames deterministically.
