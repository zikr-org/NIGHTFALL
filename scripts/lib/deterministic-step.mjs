/**
 * Time in this project is counted in frames, not in wall clock.
 *
 * Measured tonight: the software-rendered harness fires requestAnimationFrame at under 0.5 fps, so a
 * seven-and-a-half second chapter card is still on screen after thirty real seconds - the game had
 * advanced about one second of game time. Every timing number in this project is designed against
 * game seconds: the card's 7.5, the stalker's 0.81 s fall and 0.65 s wind-up, the fear drain, the
 * footstep cadence. None of them can be observed in this harness by waiting.
 *
 * So a timing test steps the app by hand at a fixed dt and names both numbers:
 *
 *     const g = await stepFrames(page, 49);      // 49 frames at 1/60 = 0.8167 s of game time
 *     await page.screenshot({ path: "/downloads/fall-frame.png" });
 *
 * The same call produces the same game time on any machine, and a claim that does not name its dt
 * and its frame count is a claim about the harness's frame rate and nothing else.
 */

/** Step the app a fixed number of frames at a fixed dt. Returns the game time advanced, in seconds. */
export async function stepFrames(page, frames, dt = 1 / 60) {
  if (!Number.isFinite(frames) || frames <= 0) throw new Error(`stepFrames: frames must be a positive number, got ${frames}`);
  const gameSeconds = await page.evaluate(async ({ frames, dt }) => {
    const nf = window.__nightfall;
    if (!nf?.step) throw new Error("stepFrames: this build has no harness step; use the harness build");
    for (let i = 0; i < frames; i += 1) nf.step(dt, 1);
    return frames * dt;
  }, { frames, dt });
  return gameSeconds;
}

/** How many frames at dt make the given number of game seconds, rounded up. */
export function framesFor(seconds, dt = 1 / 60) {
  return Math.ceil(seconds / dt);
}
