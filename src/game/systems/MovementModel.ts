/**
 * Movement feel model for the player, kept free of PlayCanvas so the numbers can be
 * simulated and asserted in a headless probe (see scripts/movement-probe.ts).
 *
 * The model is intentionally small: input shaping, a sprint ramp, exponential
 * acceleration/deceleration, and a rate-limited turn. Everything that makes the
 * character feel heavy lives in the constants below, not in the caller.
 */

export interface MoveInput {
  /** -1 (back) .. 1 (forward), analog on touch. */
  forward: number;
  /** -1 (left) .. 1 (right), analog on touch. */
  strafe: number;
  sprint: boolean;
}

export interface MoveState {
  /** World-space horizontal velocity in m/s. */
  vx: number;
  vz: number;
  /** Facing angle in radians, 0 = looking down -Z. */
  facing: number;
  /** 0 = walk, 1 = full sprint. Ramps so a run is a decision, not a toggle. */
  sprintBlend: number;
}

export interface MoveTuning {
  walkSpeed: number;
  sprintMultiplier: number;
  /** Seconds for velocity to close 90% of the gap to the target while speeding up. */
  accelTime: number;
  /** Seconds for velocity to shed 90% of its value when input is released. */
  decelTime: number;
  /** Facing turn rate in rad/s at a walk. */
  turnRateWalk: number;
  /** Facing turn rate in rad/s at full sprint. Turning at speed costs more. */
  turnRateSprint: number;
  /** Seconds to blend into sprint. */
  sprintRampIn: number;
  /** Seconds to blend out of sprint. */
  sprintRampOut: number;
  /** Radial deadzone applied to the raw input magnitude. */
  deadzone: number;
  /** Response curve on the input magnitude; > 1 gives finer control near centre. */
  responseExponent: number;
  /** Below this input magnitude the sprint request is ignored. */
  sprintMinInput: number;
  /** Speed above which the facing follows the velocity direction. */
  facingMinSpeed: number;
}

export const MOVE_TUNING: MoveTuning = {
  walkSpeed: 3.2,
  sprintMultiplier: 1.65,
  accelTime: 0.22,
  decelTime: 0.18,
  turnRateWalk: 9,
  turnRateSprint: 5.9,
  sprintRampIn: 0.45,
  sprintRampOut: 0.32,
  deadzone: 0.14,
  responseExponent: 1.2,
  sprintMinInput: 0.35,
  facingMinSpeed: 0.25
};

const EPSILON = 1e-5;

/** Rate that closes 90% of a gap in `time` seconds. */
function rateFor(time: number): number {
  return -Math.log(0.1) / Math.max(0.02, time);
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/** Radial deadzone with a response curve; returns 0..1. */
export function shapeInputMagnitude(raw: number, tuning: MoveTuning = MOVE_TUNING): number {
  if (raw <= tuning.deadzone) return 0;
  const scaled = Math.min(1, (raw - tuning.deadzone) / (1 - tuning.deadzone));
  return Math.pow(scaled, tuning.responseExponent);
}

/** Shortest signed angle from a to b, in (-PI, PI]. */
export function angleDelta(a: number, b: number): number {
  let delta = (b - a) % (Math.PI * 2);
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta <= -Math.PI) delta += Math.PI * 2;
  return delta;
}

export function createMoveState(facing = 0): MoveState {
  return { vx: 0, vz: 0, facing, sprintBlend: 0 };
}

export interface MoveStepResult {
  /** World-space displacement for this step, before collision. */
  dx: number;
  dz: number;
  /** Intended horizontal speed in m/s. */
  speed: number;
  /** 0..1 sprint blend after this step. */
  sprintAmount: number;
  /** True while the player is asking to move or still sliding to a stop. */
  moving: boolean;
  /** True when the player is committed to a run. */
  running: boolean;
}

/**
 * Advance the movement model by dt.
 *
 * `yaw` is the camera orbit angle: forward is the direction the camera looks
 * along the ground, so movement stays camera-relative on keyboard and touch.
 */
export function stepMovement(
  state: MoveState,
  input: MoveInput,
  dt: number,
  yaw: number,
  tuning: MoveTuning = MOVE_TUNING
): MoveStepResult {
  const step = Math.max(0, Math.min(dt, 0.1));
  const rawMagnitude = Math.hypot(input.forward, input.strafe);
  const magnitude = shapeInputMagnitude(rawMagnitude, tuning);

  const wantsSprint = input.sprint && magnitude >= tuning.sprintMinInput;
  const ramp = wantsSprint ? 1 / tuning.sprintRampIn : -1 / tuning.sprintRampOut;
  state.sprintBlend = clamp(state.sprintBlend + ramp * step, 0, 1);

  const topSpeed = tuning.walkSpeed * (1 + state.sprintBlend * (tuning.sprintMultiplier - 1));
  const targetSpeed = topSpeed * magnitude;

  let dirX = 0;
  let dirZ = 0;
  if (rawMagnitude > EPSILON) {
    const nx = input.strafe / rawMagnitude;
    const ny = input.forward / rawMagnitude;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    // Camera orbits behind the player, so forward is the direction away from it.
    dirX = -sin * ny + cos * nx;
    dirZ = -cos * ny - sin * nx;
  }

  const targetVx = dirX * targetSpeed;
  const targetVz = dirZ * targetSpeed;
  const currentSpeed = Math.hypot(state.vx, state.vz);
  const speeding = targetSpeed >= currentSpeed - EPSILON;
  const rate = rateFor(speeding ? tuning.accelTime : tuning.decelTime);
  const blend = 1 - Math.exp(-rate * step);
  state.vx += (targetVx - state.vx) * blend;
  state.vz += (targetVz - state.vz) * blend;

  const speed = Math.hypot(state.vx, state.vz);
  if (speed < 0.02) {
    state.vx = 0;
    state.vz = 0;
  } else if (speed > tuning.facingMinSpeed) {
    const desiredFacing = Math.atan2(-state.vx, -state.vz);
    const turnRate = tuning.turnRateWalk + (tuning.turnRateSprint - tuning.turnRateWalk) * state.sprintBlend;
    const delta = angleDelta(state.facing, desiredFacing);
    const maxTurn = turnRate * step;
    state.facing += Math.abs(delta) <= maxTurn ? delta : Math.sign(delta) * maxTurn;
  }

  const finalSpeed = Math.hypot(state.vx, state.vz);
  const running = state.sprintBlend > 0.5 && finalSpeed > tuning.walkSpeed * 1.05;
  return {
    dx: state.vx * step,
    dz: state.vz * step,
    speed: finalSpeed,
    sprintAmount: state.sprintBlend,
    moving: magnitude > 0 || finalSpeed > 0.15,
    running
  };
}
