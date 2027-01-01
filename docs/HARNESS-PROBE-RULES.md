# Harness probe rules

Rules earned by probes that reported confidently on something they could not see.

## 1. State the disproof first
Before a probe runs, write down the number that would prove the claim FALSE, then confirm the
probe can print that number. A probe that can only ever say yes has measured nothing.

## 2. A "nothing moved" result must print the frame counter
The dist-harness renders at roughly 0.1 to 0.5 fps: a screenshot call takes 8-15 s and
`app.frame` can stay at the same value for several seconds. A wall-clock sample of "600 ms
apart" can therefore land inside a single frame, where nothing changes by definition.

Any probe that concludes motion is absent must print `app.frame` (or the anim controller's
`activeStateCurrentTime`) at both samples and refuse to conclude unless the frame advanced.
Sample by frame boundary, never by wall-clock time.

## 3. Read the field that means what you think it means
- `GraphNode.getPosition()` returns the WORLD position. Use `getLocalPosition()` for local.
- `getLocalEulerAngles()` reads `localRotation` fresh; it does not go stale.
- `anim.asset.resource.animations` is null for a render asset, so it is null for every
  correctly animated character. It is not evidence of missing clips.
- `container.animations` entries are Assets (`GlbContainerResource.createAsset`), so
  `entry.resource` IS the AnimTrack.
- `anim._targets` is the binder's own record: keys look like
  `Player/Player_Model/mixamorig:Hips/graph/localRotation`. Count it before theorising.

## 4. Listen on the channel the claim will arrive on
A console filter that drops the `[player]` lines cannot report on the player. Grep the raw log
for the line you expect before concluding it was never printed.
