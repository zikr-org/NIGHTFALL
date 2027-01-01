# Harness probe rules

Rules earned by probes that reported confidently on something they could not see. Two lanes wrote
these independently on the same night: rules 1-4 from the survivor lane, rules 5-12 from the
environment lane. Both sets are kept; where they overlap the earlier one carries the evidence and
the later one adds the case that produced it.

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

## 5. A frame counts only if the run printed its own capture line and someone looked at it
Not a file that exists, not a screenshot call that returned: the run states the pose, the camera
position read back at the shutter, the torch state, and the byte count it wrote, and then the image
is inspected. A frame nobody looked at is a file.

## 6. A lighting change is only real once it has been read back from the running page
Values are transformed between source and render: `thinCeilingLights` keeps one fitting in three and
multiplies each survivor by 1.8, so a source value of 1.15 renders as 2.070. Read the live value out
of the scene before believing any number, in the same run as the change. Three lanes have now lost a
run to a value that was written and never applied. Same shape as rule 3: the field that means what
you think it means is the live one.

## 7. The dev server lives and dies inside the same call as the capture
A vite left over from a previous call still holds the port, `--strictPort` makes the new one exit,
the readiness poll answers from the dying one, and the page loads its HTML and then gets
`ERR_CONNECTION_REFUSED` for every module. Fresh port per attempt, kill whatever holds it first, and
never leave the server detached across calls. A static file server has the same race.

## 8. `page.screenshot` hangs on this box
The page is alive and posed and the call never returns - 31 s past the shutter and still waiting.
Capture inside the page instead: `app.autoRender = false; app.render(); canvas.toDataURL()` and
write the bytes yourself. Boot is about 57 s to `shellReady` and 69 s to a written PNG, one frame
per boot. Measured again at 6a5378b on a third box: same recipe, same result, so this is the tool
and not the machine.

## 9. Print the head you measured on in the same line as the number
A measurement without its commit is unusable the moment main moves, which on this project is several
times a night. `dist-harness/HEAD.txt` is the stamp; quote it beside the number or do not quote the
number.

## 10. Pin the render tier and read it back at the shutter
The governor drops a tier on slow frames, and tier changes move the whole image. Write the tier into
the same line as the numbers. A luma taken without its tier is a luma of an unknown image.

## 11. Before believing a negative from a frame, check the instrument could have produced a positive
A five-metre flight of stairs photographed at 320x180 puts three pixels on each tread and one on each
nosing; "the nosings are not rendering" was a statement about a single pixel. Compute the feature's
size in pixels before concluding it is missing. This is rule 1 applied to a frame: name the number
that would have shown the feature before you conclude it is absent.

## 12. An A/B is only an A/B if both arms are shot in the same session
Two runs, two builds, or two tiers is two facts, not a comparison. Shoot the arms back to back in one
page, and write each frame to disk as it is taken - a run that writes its frames at the end loses
every one of them when the window closes.

## 13. Dead ends, recorded so they are not retried
- **Vite dev server instead of a build.** `import.meta.env.DEV` exposes `__nightfall` just as
  `--mode harness` does, and the server comes up in 6 s - but on-demand transform of 1,505 modules
  takes over 108 s in this sandbox, longer than the build it replaces. The page never gets the
  handle inside a call. Not a route.
- **A background build across calls.** Detached child processes are terminated when the bash call
  returns, so a build that needs more than the call limit cannot be straddled. It must fit in one
  call or be produced elsewhere - a built `dist-harness/` can be tarred and handed over, and that
  is what worked on 1 Jan.
- **Shooting against whatever bundle is on the box.** Two bundles were to hand; one boots to the
  title screen and the other is a different tree with a different body. Four frames of a menu look
  exactly like four frames of a character until someone opens them. Read `dist-harness/HEAD.txt`
  and check it is the tree you mean.
