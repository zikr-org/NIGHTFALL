# Environment map: parked, and why the measurements said otherwise

Status: parked 2026-12-22. **No environment map is applied on this branch** - there is no
`scene.skybox` and no `scene.envAtlas` anywhere in `src/`. The three experiments below were run on
the visual agent's branch, whose commits (`716f245`, `33423c8`) are not in this tree, so treat their
results as evidence about the technique, not as a description of what ships.

## The finding that matters

PlayCanvas binds a material's reflection and ambient source when it compiles that material's shader
variant. It gates both on `material.useSkybox` and `scene.envAtlas` at that moment, so **changing
`scene.envAtlas` or `scene.skybox` at runtime does not recompile anything**. Every "environment on
vs off" A/B that toggles the scene property inside one run is invalid: both frames are drawn with
the shader that was built while the environment was present, and they come out identical because
they are the same render twice.

That invalidates three results measured this way during the night of 2026-12-21/22:
`EnvLighting.generateAtlas` at construction, the same generator installed before the level
(commit `33423c8`), and a handmade cubemap (`716f245`). None of them was shown to be a no-op; the
test could not see one way or the other.

## The valid way to measure it

In the capture setup, after toggling the environment, force every material to rebuild its variant:

```js
const seen = new Set();
app.root.forEach((e) => {
  if (e.render && e.render.meshInstances) {
    for (const mi of e.render.meshInstances) {
      const m = mi.material;
      if (m && !seen.has(m)) { seen.add(m); m.update(); }
    }
  }
});
```

Measured that way, at the wheelchair, 390x844, pinned camera, mean RGB:

| region | environment on | off | delta |
|---|---|---|---|
| wheel disc | 41.9 / 48.7 / 53.1 | 35.1 / 42.0 / 45.8 | +6.8 |
| chair frame | 24.9 / 32.1 / 37.8 | 19.7 / 26.7 / 32.5 | +5.2 |
| wall behind | 71.5 / 82.2 / 83.0 | 68.0 / 78.7 / 79.1 | +3.5 |
| floor | 106.9 / 114.2 / 119.0 | 103.7 / 110.7 / 115.2 | +3.2 |

So the cubemap does reach the materials. It is a lift of a few units on a dark surface, not a
transformation, and nobody has judged whether that is enough to be worth keeping.

## If this is picked up

- Prefer a two-build A/B over a runtime toggle, and name both commits. A runtime toggle measured
  without forcing a material update is one render reported twice.
- Settle the frame before capturing: poll a frame counter or render-stats value until it stops
  changing, then read the numbers from that same frame. A fixed timeout catches the scene mid-load
  and reports two different scenes as a comparison.
- The float-target generator (`EnvLighting.generateAtlas`) was never shown to fail, only never shown
  to work; the handmade cubemap exists because it cannot fail silently.
- Metals are the target, not walls: a metal with nothing to reflect is black by definition, so a
  black steel frame is evidence about the environment, not about the metalness value.

## The other trap: a stale service worker is a stale build

The second way a frame lies: the app registers a service worker, and a capture taken through
a port that has served a build before can be answered by the previous bundle. The result is
not a slightly old frame, it is the previous picture pixel for pixel, so a real change looks
like a no-op.

Measured on the night this was written: the same pose, same code, fill enabled versus fill
disabled, came out byte-identical through port 5173 and correctly different on a fresh port.

The rule: navigate with a per-run query string and a port that has not served this app
before. A frame is evidence only when the commit is named **and** the port was fresh.

## The third trap: a check that measures a proxy

Three failures tonight had the same shape, and each one came back green.

- The service worker verified a URL rather than a build. Cache-first pinned whichever copy a
  player loaded first, so a correct build went on serving the body it had replaced.
- The stripped skin verified skin zero rather than every skin. Ten of eleven still carried the
  joints the stripper had just dropped, and the assertion that would have noticed read the first.
- The compressed model verified size, triangle count, joint count and `getBounds` rather than
  where the vertices land. Quantisation divides positions by 32767 and compensates in the inverse
  bind matrices, but a skinned mesh is placed by its joints and its node transform is ignored, so
  the two adjustments do not cancel. The character skinned to 549 metres while every number in
  hand read 1.996 and agreed with the build that worked.

The rule: check the thing the player will see, not a number that correlates with it. For a
skinned model that means applying the joints and the bind matrices - not reading `getBounds`,
which reports the rest pose and calls it done.

`scripts/skin-bounds.mjs` does that, and `verify:content` runs it on every GLB under
`public/models`: the skinned top and the rest-pose top have to agree within 3 cm or the build
fails. The check is cheap, it caught a deliberately broken skeleton on the first run, and nothing
else in the build would have caught the 549-metre character at all.


## The instrument faults, all six

Six times in one night a measurement was wrong in the same way: it verified a proxy rather than the
thing itself. They are worth keeping together, because the individual accounts read like accidents
and the list reads like a pattern.

1. **A runtime toggle that never recompiles a material.** PlayCanvas binds the reflection source at
   shader-compile time, so switching the environment map at runtime changed nothing and three
   identical pairs were reported as "no effect". The valid A/B forces `material.update()`.
2. **A stale service worker.** A capture through a port that had served before was answered by the
   previous bundle, so a real change read as a no-op - pixel for pixel.
3. **A guard reading `skins[0]`.** Ten of eleven skins were broken and the assertion looked at the
   first, so the stripper's self-check passed while the model was wrong.
4. **A shot measuring through a story card.** The harness hid a fixed list of overlay ids and the
   story card was not on it, so a half-faded card in the middle of the frame was read as a blown
   highlight and a lighting fix was aimed at it.
5. **A shot measuring through a chapter card.** Hiding overlays by position misses it: the chapter
   card is a static child of a positioned wrapper and the chapter system re-shows it a couple of
   seconds after the level starts, so a one-shot hide leaves it in the frame. Two frames in one
   night measured interface as a lighting fault. It is now hidden by id until the shutter.
6. **A shot taken before the level finished building.** One frame in five came back as a bare
   greybox - no terrazzo, no kit, two floating panels - because the shutter fired while the
   architecture kit was still being constructed. The answer to "why does this frame look like a
   different game" was "wait for the kit", not "chase the lighting".

The rule: a number or a frame is evidence only when you can say what it measured. Before acting on
an implausible reading, ask what else could produce it - a stale cache, an unbound shader, the first
element of a collection, a card over the lens, a scene that had not finished loading. Five of these
six were caught by somebody disbelieving the reading rather than by any check we have.
