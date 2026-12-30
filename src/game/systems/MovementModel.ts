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
  /** Breath, 0..1. Running spends it, walking and standing get it back. */
  stamina: number;
  /** True once breath is gone; sprint is refused until stamina recovers past the threshold. */
  exhausted: boolean;
  /** Seconds left in the single lost step that follows running out of breath. */
  stumbleRemaining: number;
  /** Set by running out of breath; cleared only when the player lets go of sprint. */
  sprintLocked: boolean;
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
  /** Breath spent per second at a full run: a full bar is about 5.5 seconds of sprinting. */
  staminaDrain: number;
  /** Breath regained per second while walking. */
  staminaRegenMoving: number;
  /** Breath regained per second while standing still. */
  staminaRegenIdle: number;
  /** Sprint stays refused until breath climbs back to this fraction. */
  staminaRecoverThreshold: number;
  /** Breath fraction below which the warning state starts (heavier breathing, darkening edges). */
  staminaWarnThreshold: number;
  /** How long the single lost step lasts when breath runs out mid-sprint. */
  stumbleTime: number;
  /** Speed multiplier at the depth of the lost step. */
  stumbleSpeedFactor: number;
}

/**
 * THE ONE TUNABLE.
 *
 * The speed the survivor walks at, in m/s. Nothing else about locomotion is set by hand: every
 * constant that was measured against the old speed is written as its baseline value times
 * `SPEED_SCALE`, so this number moves the survivor, the seven creatures' patrol/hunt/clip speeds,
 * the stalker's chase, the footfall hearing threshold, the turn rates and the fighter's rise
 * window together, and keeps the ratios the escapes were built on.
 *
 * The walk clip covers 1.360 m per 1.333 s cycle, so it is authored at 1.020 m/s and one cycle is
 * two steps. Measured on the built game in scripts/shot-loco.mjs:
 *
 *   1.70  1.667x playback, 2.50 steps/s, garage crossing 6.18 s. Feet plant, legs hurry.
 *   1.45  1.422x playback, 2.13 steps/s, garage crossing 7.24 s.
 *   1.30  1.274x playback, 1.91 steps/s, garage crossing 8.08 s.
 *
 * THE WALK CLIP IS DRIVEN FROM THE GROUND SPEED, so his feet are planted. PlayerRig.update sets
 * anim.speed from clipPlaybackRate(speed, authored, moving): at 1.45 over this body's authored
 * 1.128 m/s the clip plays at 1.285x, and 1.45/1.128 is 1.285 - that is the rate that plants the
 * feet, not a slide. The run is the same arithmetic at 1.017x. scripts/run-vs-walk-sim.mts prints
 * the rate the ground needs beside the rate the rig asks for, and fails if they differ by 2%.
 *
 * TWO THINGS WERE BELIEVED ABOUT THIS LINE AND BOTH WERE WRONG, which is why it is written down.
 * First, that a 1.285x clip was a 28.5% slide: it is the compensation for a slow-authored clip.
 * Second, that the camera was at his eyes and the slide could not be seen: NIGHTFALL is third
 * person, the boom sits 3.703 m behind him and his body is about 45% of frame height. And the real
 * slide was in the same line - Reduce Motion multiplied the rate by 0.22 for comfort, so a player
 * with that OS setting had his legs play at a fifth of the speed he was travelling at, a 72% slide,
 * in the one configuration where it happens. Reduce Motion no longer touches a locomotion cycle; it
 * calms the body rock and the camera, which is what it is for.
 */
export const WALK_SPEED = 1.45;

/**
 * The walk speed the game was first built and tuned at. The creatures, the turn rates and the rise
 * window were all measured at 3.2 m/s, so their baseline values are what the measurement is; the
 * scale is what applies today.
 */
export const BASELINE_WALK_SPEED = 3.2;

/** How far every speed-coupled constant in the game moves when WALK_SPEED changes. */
export const SPEED_SCALE = WALK_SPEED / BASELINE_WALK_SPEED;

/** A speed in m/s that was measured at BASELINE_WALK_SPEED, at today's walk speed. */
export const atSpeedScale = (baseline: number): number => baseline * SPEED_SCALE;

/** A duration in seconds that was measured at BASELINE_WALK_SPEED, at today's walk speed. */
export const atTimeScale = (baseline: number): number => baseline / SPEED_SCALE;

/**
 * Playback rate for a locomotion clip: the ground speed over the clip's authored speed, clamped to
 * what PlayCanvas' anim component will take.
 *
 * This lives here, not in the rig, because it is a movement number and because a probe has to be
 * able to import it without a renderer. It deliberately takes NO comfort factor: Reduce Motion must
 * never slow a locomotion cycle while the body keeps travelling at full speed, which is a 72% foot
 * slide for exactly the players who turned the accessibility setting on.
 */
export function clipPlaybackRate(speed: number, authored: number, moving: boolean): number {
  const matched = moving && speed > 0.05 && authored > 0 ? speed / authored : 1;
  return Math.max(0.35, Math.min(2.6, matched));
}

export const MOVE_TUNING: MoveTuning = {
  walkSpeed: WALK_SPEED,
  /**
   * 2.03, which puts the run at 2.94 m/s: the ground speed of Jog_Fwd_Loop, the run the survivor
   * now carries (measured with scripts/clip-stride.py and calibrated against Walk_Loop, whose
   * authored 1.020 m/s is known from the in-game proof). The run is the one speed that must not be
   * a multiple of the walk: at 1.65 the sprint was 2.39 m/s, so the old run clip played at 0.85x
   * and its cadence fell to 1.85 steps per second, slower-legged than the 2.13 walk.
   */
  sprintMultiplier: 2.03,
  accelTime: 0.22,
  decelTime: 0.18,
  // Turning radius is v/omega, so the rate scales with the speed and every arc in the level is the
  // arc it was. Baseline 9 and 5.9 rad/s.
  turnRateWalk: atSpeedScale(9),
  turnRateSprint: atSpeedScale(5.9),
  sprintRampIn: 0.45,
  sprintRampOut: 0.32,
  // Stated in proportions of the walk, never in metres per second, because the walk speed is
  // somebody else's number and it moves.
  //
  // On a 58 px thumbstick, a 14% dead zone and a 1.2 curve gave 37% of the walk at 30 px of
  // travel and 81% at 50 px, so the whole walk-to-run band lived in the last 8 px. 0.10 and 0.85
  // give 21% / 33% / 52% / 70% / 87% at 14 / 20 / 30 / 40 / 50 px, and the dead zone ends at
  // 5.8 px. Measured, and asserted as those proportions, in scripts/camera-feel-sim.mts.
  //
  // Both constants shape the 0..1 magnitude only - the speed is that shape times walkSpeed - so a
  // change to the walk speed rescales the curve instead of breaking it, which the probe checks by
  // running the same travel at two different walk speeds and comparing the ratios.
  deadzone: 0.10,
  responseExponent: 0.85,
  sprintMinInput: 0.35,
  facingMinSpeed: atSpeedScale(0.25),
  staminaDrain: 0.18,
  staminaRegenMoving: 0.34,
  staminaRegenIdle: 0.5,
  staminaRecoverThreshold: 0.45,
  staminaWarnThreshold: 0.25,
  stumbleTime: 0.55,
  stumbleSpeedFactor: 0.55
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
  return { vx: 0, vz: 0, facing, sprintBlend: 0, stamina: 1, exhausted: false, stumbleRemaining: 0, sprintLocked: false };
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
  /** Breath left, 0..1. */
  stamina: number;
  /** True while breath is gone and sprint is refused. */
  exhausted: boolean;
  /** True during the single lost step that follows running out of breath. */
  stumbling: boolean;
  /** True in the warning window before breath runs out. */
  breathWarn: boolean;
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

  // A run that ended in a stumble stays locked until the player lets go of sprint, so one
  // exhausted run costs exactly one lost step instead of a stumble every couple of seconds.
  if (!input.sprint) state.sprintLocked = false;
  const wantsSprint =
    input.sprint && !state.sprintLocked && magnitude >= tuning.sprintMinInput && !state.exhausted && state.stamina > 0;
  const ramp = wantsSprint ? 1 / tuning.sprintRampIn : -1 / tuning.sprintRampOut;
  state.sprintBlend = clamp(state.sprintBlend + ramp * step, 0, 1);

  // Breath: spent by the run, returned by the walk. Emptying it costs one step, never a stop.
  if (state.stumbleRemaining > 0) state.stumbleRemaining = Math.max(0, state.stumbleRemaining - step);
  const sprinting = state.sprintBlend > 0.35;
  if (sprinting && state.stumbleRemaining <= 0) {
    state.stamina = Math.max(0, state.stamina - tuning.staminaDrain * state.sprintBlend * step);
    if (state.stamina <= 0 && !state.exhausted) {
      state.exhausted = true;
      state.sprintLocked = true;
      state.stumbleRemaining = tuning.stumbleTime;
      state.sprintBlend = Math.min(state.sprintBlend, 0.35);
    }
  } else {
    const regen = magnitude > 0.05 ? tuning.staminaRegenMoving : tuning.staminaRegenIdle;
    state.stamina = Math.min(1, state.stamina + regen * step);
  }
  if (state.exhausted && state.stamina >= tuning.staminaRecoverThreshold) state.exhausted = false;

  const topSpeed = tuning.walkSpeed * (1 + state.sprintBlend * (tuning.sprintMultiplier - 1));
  // The lost step is a dip, not a freeze: the legs keep working at a fraction of the pace.
  const stumbleFactor = state.stumbleRemaining > 0
    ? tuning.stumbleSpeedFactor + (1 - tuning.stumbleSpeedFactor) * (1 - state.stumbleRemaining / tuning.stumbleTime)
    : 1;
  const targetSpeed = topSpeed * magnitude * stumbleFactor;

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
    running,
    stamina: state.stamina,
    exhausted: state.exhausted,
    stumbling: state.stumbleRemaining > 0,
    breathWarn: !state.exhausted && state.stamina <= tuning.staminaWarnThreshold
  };
}
