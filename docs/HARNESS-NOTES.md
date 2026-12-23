# Harness notes

What the instruments in this project have got wrong, so the next one does not repeat it. Every entry
here cost a window or produced a number that was believed.

## The one rule

**A probe that compares two cases must first assert that the two cases differ in the variable it is
varying, before it compares the thing being measured.**

A negative result is the most dangerous measurement there is, because it agrees with the hypothesis
that nothing is wrong. Two false negatives in a row on a mechanic that was actually working is how a
working feature gets "fixed" until it breaks.

Every case in this file would have been caught by that assertion:

- The warden's torch probe came back identical in both cases because the "lit" run was never lit -
  `acquire()` grants the torch without lighting it, there is no `toggle()`, and the optional call
  swallowed the difference. First `cycle()` from off is what lights it.
- The same probe then read the light component's `enabled` flag, which stays true either way, because
  `FlashlightSystem.applyBeam` toggles the **entity's** flag and leaves intensity at the preset. Both
  cases read "enabled, 1.8" and looked identical a second time.
- The presence's look probe's first version had the creature in front of the camera in the "facing
  away" case (dot 0.896) because the third-person camera looks through the player. It now refuses the
  result unless the aim is where the case needs it.

## Instruments that lied, and how

- **A camera the follow loop overwrites every frame.** A pose measured from under the floor because
  the third-person camera took the transform back. Use the capture hold.
- **A method that returns without effect.** `followCamera.addLook` only moves `yawTarget`; yaw eases
  toward it inside `ThirdPersonCamera.update`, which does not run while the capture hold owns the
  camera. Settle the look in the camera that renders, then read `camera.forward` back after a frame.
- **A service worker takeover detaching the frame.** The production build registers one; its takeover
  can detach the frame every handle was taken against. Bypass it on the CDP session
  (`Network.setBypassServiceWorker`). It does **not** fix re-boot in the same browser.
- **A check that deadlocks against its own server.** `execFileSync` blocks the event loop of the
  process that is also serving the build, so the child waits for a page that can never be served, and
  puppeteer reports it as a navigation timeout or a detached frame. Spawn the child and await it. When
  three plausible causes each fail to change the symptom, the fault is upstream of all three.
- **A page that will not boot twice.** Under SwiftShader this game cannot be booted twice in one
  browser - a second page or a second navigation times out waiting for `window.__nightfall`. One
  browser per pose, one process per pose.
- **A probe that moved the player and did not say where.** Print the position, the build and the
  variable you varied, in the same output as the result.
- **A `pgrep`/`pkill -f` matching its own command line.** `pkill -f 'http.server 5174'` kills the shell
  that contains that string. Use `[h]ttp.server` and check the pattern against the whole script.
- **Wall clock is not game time.** Use `nf.step(1/60, n)` for fixed-dt simulation; `nf.step` does not
  advance `app.time`, so durations cannot be read from it.
- **A harness build in `dist/`.** `verify:content` fails with "The debug harness leaked into the
  production bundle" - correctly. The harness build writes `dist-harness/`.

## Guards, and how to test them

A guard is proved by making it fail, not by reading it.

- `check:strings` treats a file as player-facing if it writes to the document (`textContent`,
  `innerText`, `innerHTML`, `insertAdjacentHTML`, `aria-label`, `title`, `alt`, `placeholder`). It
  ignores comments - so a test that injects English into a **comment** reports a pass and proves
  nothing. Inject a real DOM write.
- `check:rooms` reads the matcher out of `RoomLighting.ts` and the light names out of
  `GrayboxLevel.ts`, and fails if a room light falls through to the corridor. It found
  `ServicePassage_Light` on its first run.
- The room background gate (`npm run build:harness`) measures one pose per build, chosen by hashing
  HEAD, and exits non-zero over 2% magenta. `ROOM_BG_ALL=1` runs all six where the runner has the
  headroom for six Chrome boots; this sandbox (1992 MB) does not.
