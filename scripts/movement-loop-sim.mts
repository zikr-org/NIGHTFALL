/**
 * Fixed-timestep proof for the movement loop.
 *
 * Runs the real stepMovement at three frame rates, once the way the game used to advance it
 * (one step per frame, dt clamped by the engine at 0.1 s) and once the way it does now
 * (fixed 1/60 sub-steps, catch-up capped at 0.25 s), and prints the ground covered per second
 * of wall clock. A correct loop gives the same distance at 60, 20 and 5 fps.
 *
 *   npx tsx scripts/movement-loop-sim.mts
 *
 * THIS IS THE PROJECT'S INSTRUMENT FOR FEEL. Any change to movement, camera smoothing, input
 * shaping or the simulation loop runs it before and after and puts both numbers in the commit
 * message. It needs no browser and no GPU, it takes a second, and it is what catches the class of
 * bug that shipped in the dt clamp: below ten frames a second the whole game simulated at half
 * speed, which no screenshot shows and no eye can measure.
 */
import { createMoveState, stepMovement, type MoveInput } from "../src/game/systems/MovementModel";

const INPUT: MoveInput = { forward: 1, strafe: 0, sprint: false };
const YAW = 0;
const SECONDS = 3;

function run(fps: number, mode: "before" | "after") {
  const state = createMoveState(0);
  const dtWall = 1 / fps;
  let travelled = 0;
  let simTime = 0;
  const frames = Math.round(SECONDS * fps);
  for (let i = 0; i < frames; i += 1) {
    if (mode === "before") {
      // The engine clamps dt to app.maxDeltaTime (0.1 s) before the game sees it.
      const dt = Math.min(dtWall, 0.1);
      const r = stepMovement(state, INPUT, dt, YAW);
      travelled += Math.hypot(r.dx, r.dz);
      simTime += dt;
    } else {
      let remaining = Math.min(dtWall, 0.25);
      while (remaining > 1e-4) {
        const step = Math.min(1 / 60, remaining);
        const r = stepMovement(state, INPUT, step, YAW);
        travelled += Math.hypot(r.dx, r.dz);
        simTime += step;
        remaining -= step;
      }
    }
  }
  return { fps, mode, travelled, simTime, speed: travelled / SECONDS };
}

function turn(fps: number, mode: "before" | "after") {
  // Start running north, then ask for due east: how much facing change lands per wall second.
  const state = createMoveState(0);
  const dtWall = 1 / fps;
  const frames = Math.round(SECONDS * fps);
  for (let i = 0; i < frames; i += 1) {
    const input: MoveInput = i < frames / 2 ? { forward: 1, strafe: 0, sprint: false } : { forward: 0, strafe: 1, sprint: false };
    if (mode === "before") stepMovement(state, input, Math.min(dtWall, 0.1), YAW);
    else {
      let remaining = Math.min(dtWall, 0.25);
      while (remaining > 1e-4) { const step = Math.min(1 / 60, remaining); stepMovement(state, input, step, YAW); remaining -= step; }
    }
  }
  return Math.abs(state.facing);
}

console.log("distance covered in 3 s of wall clock, full forward input, walk speed 3.2 m/s");
for (const fps of [60, 20, 5]) {
  const b = run(fps, "before");
  const a = run(fps, "after");
  console.log(`  ${String(fps).padStart(2)} fps   before ${b.travelled.toFixed(2)} m (${(b.travelled / b.simTime).toFixed(2)} m per simulated s, ${b.simTime.toFixed(2)} s simulated)`
    + `   after ${a.travelled.toFixed(2)} m (${(a.travelled / a.simTime).toFixed(2)} m per simulated s, ${a.simTime.toFixed(2)} s simulated)`);
}
console.log("\nquarter turn (north to east), facing change in radians over 3 s");
for (const fps of [60, 20, 5]) {
  console.log(`  ${String(fps).padStart(2)} fps   before ${turn(fps, "before").toFixed(2)} rad   after ${turn(fps, "after").toFixed(2)} rad`);
}
