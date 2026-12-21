/**
 * Deterministic movement-feel probe.
 *
 * Runs the shipped movement model at a fixed 60 Hz step and prints the numbers that
 * describe how the character feels: ramp, stop distance, turn cost, sprint commitment.
 * The "before" model reproduces the old instant-velocity controller for comparison.
 *
 *   npx tsx scripts/movement-probe.ts
 */
import {
  MOVE_TUNING,
  createMoveState,
  stepMovement,
  type MoveInput,
  type MoveState
} from "../src/game/systems/MovementModel.ts";

const HZ = 60;
const DT = 1 / HZ;

interface Sample {
  t: number;
  x: number;
  z: number;
  speed: number;
  facing: number;
  sprint: number;
}

function simulate(
  steps: number,
  inputAt: (t: number) => MoveInput,
  { legacy = false }: { legacy?: boolean } = {}
): Sample[] {
  const state: MoveState = createMoveState(0);
  const samples: Sample[] = [];
  let x = 0;
  let z = 0;
  for (let i = 0; i < steps; i++) {
    const t = i * DT;
    const input = inputAt(t);
    if (legacy) {
      // The pre-change controller: velocity is set to the target instantly, facing snaps.
      const magnitude = Math.hypot(input.forward, input.strafe);
      const speed = magnitude > 0 ? MOVE_TUNING.walkSpeed * (input.sprint ? MOVE_TUNING.sprintMultiplier : 1) : 0;
      let dx = 0;
      let dz = 0;
      if (magnitude > 0) {
        const nx = input.strafe / magnitude;
        const ny = input.forward / magnitude;
        // Yaw 0: forward is -Z, strafe right is +X.
        dx = nx * speed * DT;
        dz = -ny * speed * DT;
        state.facing = Math.atan2(-dx, -dz);
      }
      x += dx;
      z += dz;
      samples.push({ t, x, z, speed, facing: state.facing, sprint: input.sprint ? 1 : 0 });
      continue;
    }
    const result = stepMovement(state, input, DT, 0);
    x += result.dx;
    z += result.dz;
    samples.push({
      t,
      x,
      z,
      speed: result.speed,
      facing: state.facing,
      sprint: result.sprintAmount
    });
  }
  return samples;
}

function firstTimeAtOrAbove(samples: Sample[], value: number): number | null {
  const hit = samples.find((s) => s.speed >= value);
  return hit ? hit.t : null;
}

function distanceTravelled(samples: Sample[], seconds: number): number {
  const at = samples.find((s) => s.t >= seconds) ?? samples[samples.length - 1];
  return Math.hypot(at.x, at.z);
}

function stopProfile(samples: Sample[], releaseIndex: number) {
  const from = samples[releaseIndex];
  let lastMoving = from;
  for (let i = releaseIndex; i < samples.length; i++) {
    if (samples[i].speed > 0.02) lastMoving = samples[i];
  }
  return {
    distance: Math.hypot(lastMoving.x - from.x, lastMoving.z - from.z),
    time: lastMoving.t - from.t
  };
}

const walk = MOVE_TUNING.walkSpeed;
const sprint = MOVE_TUNING.walkSpeed * MOVE_TUNING.sprintMultiplier;

const report: Record<string, unknown> = {};

for (const legacy of [true, false]) {
  const tag = legacy ? "before" : "after";
  const forward: MoveInput = { forward: 1, strafe: 0, sprint: false };
  const sprintInput: MoveInput = { forward: 1, strafe: 0, sprint: true };

  const walkRun = simulate(HZ * 2, () => forward, { legacy });
  const sprintRun = simulate(HZ * 2, () => sprintInput, { legacy });

  // Release at 1.2 s and coast to a stop.
  const releaseIndex = HZ * 1.2;
  const walkStop = simulate(HZ * 2, (t) => (t < 1.2 ? forward : { forward: 0, strafe: 0, sprint: false }), { legacy });
  const sprintStop = simulate(HZ * 2, (t) => (t < 1.2 ? sprintInput : { forward: 0, strafe: 0, sprint: false }), { legacy });

  // 90 degree turn: forward for 1.2 s, then strafe only.
  const turnRun = simulate(HZ * 2, (t) => (t < 1.2 ? forward : { forward: 0, strafe: 1, sprint: false }), { legacy });
  const turnStart = turnRun[releaseIndex - 1];
  let turnReached: number | null = null;
  for (let i = releaseIndex; i < turnRun.length; i++) {
    const delta = Math.abs(((turnRun[i].facing - turnStart.facing + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    if (delta >= Math.PI / 2 * 0.9) {
      turnReached = turnRun[i].t - turnStart.t;
      break;
    }
  }
  const turnSpeedDip = Math.min(...turnRun.slice(releaseIndex, releaseIndex + 30).map((s) => s.speed));

  // Reversal: forward for 1.2 s, then straight back.
  const reverseRun = simulate(HZ * 2, (t) => (t < 1.2 ? forward : { forward: -1, strafe: 0, sprint: false }), { legacy });
  let reverseReached: number | null = null;
  for (let i = releaseIndex; i < reverseRun.length; i++) {
    if (reverseRun[i].z > reverseRun[releaseIndex - 1].z + 0.05) {
      reverseReached = reverseRun[i].t - reverseRun[releaseIndex - 1].t;
      break;
    }
  }

  // Diagonal input must not be faster than straight input.
  const diagonal = simulate(HZ, () => ({ forward: 1, strafe: 1, sprint: false }), { legacy });
  const diagonalTop = Math.max(...diagonal.map((s) => s.speed));

  report[tag] = {
    walkSpeed: +walk.toFixed(2),
    sprintSpeed: +sprint.toFixed(2),
    walkRamp90: firstTimeAtOrAbove(walkRun, walk * 0.9),
    walkDistance05s: +distanceTravelled(walkRun, 0.5).toFixed(2),
    walkDistance1s: +distanceTravelled(walkRun, 1).toFixed(2),
    sprintRamp90: firstTimeAtOrAbove(sprintRun, sprint * 0.9),
    sprintDistance1s: +distanceTravelled(sprintRun, 1).toFixed(2),
    stopFromWalk: { distance: +stopProfile(walkStop, releaseIndex).distance.toFixed(2), time: +stopProfile(walkStop, releaseIndex).time.toFixed(3) },
    stopFromSprint: { distance: +stopProfile(sprintStop, releaseIndex).distance.toFixed(2), time: +stopProfile(sprintStop, releaseIndex).time.toFixed(3) },
    turn90Time: turnReached === null ? null : +turnReached.toFixed(3),
    turnSpeedDip: +turnSpeedDip.toFixed(2),
    reverseTime: reverseReached === null ? null : +reverseReached.toFixed(3),
    diagonalTopSpeed: +diagonalTop.toFixed(2),
    walkDistance2s: +distanceTravelled(walkRun, 2).toFixed(2)
  };
}

console.log(JSON.stringify(report, null, 2));
