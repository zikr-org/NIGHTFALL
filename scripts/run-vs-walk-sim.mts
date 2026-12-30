/**
 * The run, measured against the walk the same way the walk was measured.
 *
 *   npx tsx scripts/run-vs-walk-sim.mts
 *
 * The walk was settled at 1.45 m/s on the built game, and everything the run is judged by is a
 * ratio to it. This runs the shipped movement model headlessly at a fixed 60 Hz from a standing
 * start and reports, for the walk and the run side by side:
 *
 *   - the ground speed each settles at, and the ratio between them;
 *   - how long each takes to reach 90% of its speed, and how far it has travelled by then;
 *   - the playback rate the rig will ask of each clip, which is what decides whether the feet are
 *     planted or sliding, and the cadence in steps per second, which is what decides whether the
 *     run looks slower-legged than the walk.
 *
 * The rate is not a guess: it is the movement model's own clipPlaybackRate(), imported here so the probe
 * fails if that formula ever stops matching the ground speed. A clip authored at 1.128 m/s played
 * at 1.285x covers 1.45 m/s of ground, which is the walk - so 1.285x is the rate that plants the
 * feet, not a slide. The slide is the difference between what the rig asks for and what the ground
 * needs, and this probe prints that difference rather than the rate itself, because the rate on its
 * own has been misread as a fault twice.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { MOVE_TUNING, clipPlaybackRate, createMoveState, stepMovement, type MoveInput } from "../src/game/systems/MovementModel.ts";

const HZ = 60;
const DT = 1 / HZ;
const SECONDS = 3;

/** The shipped body's authored ground speeds, from PlayerRig's table for survivor_c19. */
const CLIP = { walk: 1.128, run: 2.895, walkCycle: 1.3333, runCycle: 0.9167 };

interface Frame {
  t: number;
  distance: number;
  speed: number;
}

function run(sprint: boolean): Frame[] {
  const state = createMoveState(0);
  const input: MoveInput = { forward: 1, strafe: 0, sprint };
  const frames: Frame[] = [];
  let x = 0;
  let z = 0;
  for (let i = 0; i < HZ * SECONDS; i += 1) {
    const result = stepMovement(state, input, DT, 0);
    x += result.dx;
    z += result.dz;
    frames.push({ t: i * DT, distance: Math.hypot(x, z), speed: result.speed });
  }
  return frames;
}

function timeTo(frames: Frame[], fraction: number): number {
  const peak = Math.max(...frames.map((f) => f.speed));
  const hit = frames.find((f) => f.speed >= peak * fraction);
  return hit ? hit.t : Infinity;
}

function distanceAt(frames: Frame[], t: number): number {
  const hit = frames.find((f) => f.t >= t) ?? frames[frames.length - 1];
  return hit.distance;
}

const walk = run(false);
const sprint = run(true);
const walkPeak = Math.max(...walk.map((f) => f.speed));
const sprintPeak = Math.max(...sprint.map((f) => f.speed));
const ratio = sprintPeak / walkPeak;

const walkRate = clipPlaybackRate(walkPeak, CLIP.walk, true);
const runRate = clipPlaybackRate(sprintPeak, CLIP.run, true);
/** What the ground needs the clip to play at for planted feet. */
const walkNeeded = walkPeak / CLIP.walk;
const runNeeded = sprintPeak / CLIP.run;
/** Fraction of the ground speed the feet are out by. Zero means planted. */
const slide = (rate: number, needed: number): number => Math.abs(rate - needed) / needed;

const walkCadence = (walkRate / CLIP.walkCycle) * 2;
const runCadence = (runRate / CLIP.runCycle) * 2;

const row = (label: string, frames: Frame[], peak: number, rate: number, cycle: number): string =>
  [
    label.padEnd(6),
    `${peak.toFixed(3)} m/s`.padStart(11),
    `${timeTo(frames, 0.9).toFixed(2)} s`.padStart(8),
    `${distanceAt(frames, 0.5).toFixed(2)} m`.padStart(9),
    `${distanceAt(frames, 1).toFixed(2)} m`.padStart(9),
    `${distanceAt(frames, SECONDS).toFixed(2)} m`.padStart(9),
    `${rate.toFixed(3)}x`.padStart(8),
    `${((rate / cycle) * 2).toFixed(2)} steps/s`.padStart(15)
  ].join("  ");

console.log(`movement model at ${HZ} Hz, idle to full speed, ${SECONDS} s of holding forward`);
console.log("state    speed        to 90%   in 0.5 s   in 1.0 s   in 3.0 s   clip rate   cadence");
console.log(row("walk", walk, walkPeak, walkRate, CLIP.walkCycle));
console.log(row("run", sprint, sprintPeak, runRate, CLIP.runCycle));
console.log("");
console.log(`run/walk speed ratio   ${ratio.toFixed(3)}  (sprintMultiplier ${MOVE_TUNING.sprintMultiplier})`);
console.log(`walk clip rate         ${walkRate.toFixed(3)}x, ground needs ${walkNeeded.toFixed(3)}x -> slide ${(slide(walkRate, walkNeeded) * 100).toFixed(1)}%`);
console.log(`run clip rate          ${runRate.toFixed(3)}x, ground needs ${runNeeded.toFixed(3)}x -> slide ${(slide(runRate, runNeeded) * 100).toFixed(1)}%`);
console.log(`cadence walk -> run    ${walkCadence.toFixed(2)} -> ${runCadence.toFixed(2)} steps/s`);
console.log(`ramp to 90%            walk ${timeTo(walk, 0.9).toFixed(2)} s, run ${timeTo(sprint, 0.9).toFixed(2)} s`);
console.log(`standing still         rate ${clipPlaybackRate(0, CLIP.walk, false).toFixed(3)}x (idle plays at its own rate)`);
console.log("");

let failures = 0;
const check = (what: string, ok: boolean, detail: string): void => {
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${what}: ${detail}`);
  if (!ok) failures += 1;
};
check("run is the multiplier it says", Math.abs(ratio - MOVE_TUNING.sprintMultiplier) < 0.01, `${ratio.toFixed(3)}`);
check("walk feet are planted", slide(walkRate, walkNeeded) <= 0.02, `${(slide(walkRate, walkNeeded) * 100).toFixed(1)}% out`);
check("run feet are planted", slide(runRate, runNeeded) <= 0.02, `${(slide(runRate, runNeeded) * 100).toFixed(1)}% out`);
check("a stand plays the clip at its own rate", Math.abs(clipPlaybackRate(0, CLIP.walk, false) - 1) < 0.001, `${clipPlaybackRate(0, CLIP.walk, false).toFixed(3)}x`);
check("the run is not slower-legged than the walk", runCadence > walkCadence, `${runCadence.toFixed(2)} vs ${walkCadence.toFixed(2)} steps/s`);
check("idle to run within a second", timeTo(sprint, 0.9) < 1, `${timeTo(sprint, 0.9).toFixed(2)} s`);

/**
 * The check that catches the place nobody has thought of: no rig may multiply a locomotion clip's
 * playback rate by a comfort factor. The multiply that caused the 72% Reduce Motion slide was one
 * such line, and fixing it in one caller would leave the next one to be written the same way.
 */
function locomotionRateAssignments(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...locomotionRateAssignments(path));
      continue;
    }
    if (!entry.name.endsWith(".ts")) continue;
    const source = readFileSync(path, "utf8");
    const pattern = /\b(?:anim|modelAnim)\.speed\s*=\s*([^;]*);/g;
    for (const match of source.matchAll(pattern)) {
      if (/calm|reducedMotion|0\.22/.test(match[1])) found.push(`${path}: ${match[0].replace(/\s+/g, " ").slice(0, 90)}`);
    }
  }
  return found;
}

const comfortMultiplied = locomotionRateAssignments("src/game");
check(
  "no rig scales a locomotion rate by a comfort factor",
  comfortMultiplied.length === 0,
  comfortMultiplied.length === 0 ? "none" : comfortMultiplied.join(" | ")
);

console.log(failures === 0 ? "\nPASS: the run holds up against the walk" : `\nFAIL: ${failures} check(s)`);
if (failures > 0) process.exit(1);
