import * as pc from "playcanvas";

/**
 * The head that keeps looking at the player.
 *
 * Two creatures carry it, and it is the cheapest scare in the game: the body never moves, the
 * head alone turns, and stillness plus attention is what a predator does and a person does not.
 * The player feels it before they can say why.
 *
 * The rig fact that saves a day of trial: the head bone's local Y is world vertical, so yaw is
 * local Y. Rotating on local Z, the obvious guess, tilts the neck sideways instead.
 *
 * The turn is deliberately slower than the player expects. A head that snaps to face you reads as
 * a game mechanic; a head that arrives a beat late reads as an animal deciding. Nothing about this
 * makes a sound - the silence is the effect.
 */
export interface HeadTrack {
  /** Degrees either side of the body's facing the head may turn. */
  clampDegrees: number;
  /** Radians per second the head closes the angle. */
  rate: number;
}

export const HEAD_TRACK: Record<string, HeadTrack> = {
  // The presence waits. The model agent is measuring what the collar and neck skin hold through a
  // full turn and will give a number; until then 150, and it is one line to change.
  presence: { clampDegrees: 150, rate: 1.6 },
  // The stalker hunts, so it reaches further past the shoulders - but the neck still stops short of
  // a full turn so the throat cannot tear.
  stalker: { clampDegrees: 165, rate: 2.2 }
};

/** Shortest signed difference between two angles, in radians. */
function angleDelta(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Turns one head bone toward a world position on its local Y, and nothing else.
 * Returns the angle it settled on, for the probe and for the tests.
 */
export function trackHead(
  head: pc.Entity,
  creatureYaw: number,
  headLocal: pc.Vec3,
  target: pc.Vec3,
  track: HeadTrack,
  dt: number
): number {
  const dx = target.x - headLocal.x;
  const dz = target.z - headLocal.z;
  if (dx * dx + dz * dz < 1e-4) return head.getLocalEulerAngles().y;
  const worldYaw = Math.atan2(dx, dz);
  const wanted = Math.max(
    -track.clampDegrees * (Math.PI / 180),
    Math.min(track.clampDegrees * (Math.PI / 180), angleDelta(creatureYaw, worldYaw))
  );
  const current = head.getLocalEulerAngles().y;
  const step = Math.min(Math.abs(angleDelta(current, wanted)), track.rate * Math.min(Math.max(dt, 0), 0.25));
  const next = current + Math.sign(angleDelta(current, wanted)) * step;
  // Yaw only: pitch comes from the animation, and Z is never touched because on this rig it tilts.
  head.setLocalEulerAngles(head.getLocalEulerAngles().x, next, head.getLocalEulerAngles().z);
  return next;
}
