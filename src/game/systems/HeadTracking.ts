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
  // 135, and the reason is the hair rather than the neck. The neck and the collar hold to 180: the
  // collar gap is 1.87 mm at every angle because the collar is skinned to the same neck bones, and
  // neck-band strain rises to about 150 then flatlines (p95 1.55 at 150, 1.56 at 165, 1.55 at 180).
  // What fails first is the hair, and it fails earlier in a player's view than in a table: at 4 m
  // from a 35 degree azimuth, 120 and 135 are clean and 150 lifts the hair edge off the nape,
  // leaving a notch and pale gaps through the hair mass. Skin pixels in the head region read 1249
  // at 120, 987 at 135, 779 at 150 - the face rotating away, not a hole appearing. So 135 is the
  // furthest angle that is clean where the player actually stands, and the fifteen degrees it
  // gives up are behind her.
  presence: { clampDegrees: 135, rate: 1.6 },
  // The stalker hunts, so it reaches further past the shoulders - but the neck still stops short of
  // a full turn so the throat cannot tear.
  stalker: { clampDegrees: 165, rate: 2.2 }
};

// The head bone's front is the model's front, and the imported bodies are authored facing +Z (the
// reason the model lane yaws them 180 at load: the rig's convention forward is the entity's -Z).
// So the head turns away from the model node's +Z, and that axis is the body's heading: the entity's
// forward rotated by the load-time 180. Reading it as a vector rather than as a yaw keeps this right
// whatever rotation that node carries, including the (pitch, 180, roll) the gait writes.
const FRONT = new pc.Vec3(0, 0, 1);
const frontScratch = new pc.Vec3();

/**
 * The head's own accumulated local yaw, per entity.
 *
 * It cannot be read back from the bone each frame: getLocalEulerAngles() is a decomposition, and
 * past 90 degrees it returns an equivalent triple that is not the yaw (a 100 degree local turn comes
 * back as (180, 80, 180)). Stepping from that reading stalls at the seam and the head stops half way
 * round. So the angle we own is kept here, and re-synced from the bone only while the bone is in the
 * range where the decomposition is trustworthy, which is also where the animation's own pitch lives.
 */
interface HeadYawState {
  yaw: number;
  x: number;
  z: number;
}

const headYaw = new WeakMap<pc.Entity, HeadYawState>();

/**
 * Shortest signed difference between two angles, in degrees.
 *
 * Degrees rather than radians because every PlayCanvas euler call this file touches is in degrees:
 * getLocalEulerAngles() and getEulerAngles() both return degrees (Quat#getEulerAngles scales by
 * RAD_TO_DEG) and setLocalEulerAngles() takes degrees (Quat#setFromEulerAngles scales by
 * DEG_TO_RAD). The first version of this file did the arithmetic in radians against those calls,
 * which meant the head compared a degree reading with a radian target: it settled the moment the
 * two numbers matched numerically, at a fraction of a degree, and moved at 2.2 degrees per second
 * instead of 2.2 radians. It read as a head that twitches and then holds still.
 */
function angleDeltaDegrees(from: number, to: number): number {
  let d = (to - from) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

/**
 * Turns one head bone toward a world position on its local Y, and nothing else.
 * Returns the angle it settled on, for the probe and for the tests.
 */
export function trackHead(
  head: pc.Entity,
  creature: pc.Entity,
  headLocal: pc.Vec3,
  target: pc.Vec3,
  track: HeadTrack,
  dt: number
): number {
  const dx = target.x - headLocal.x;
  const dz = target.z - headLocal.z;
  if (dx * dx + dz * dz < 1e-4) return headYaw.get(head)?.yaw ?? head.getLocalEulerAngles().y;
  // The creature's facing comes from the model's front axis, never from getEulerAngles().y. That
  // euler is a decomposition, and past 90 degrees it stops being the yaw: at 135 it reads
  // (180, 45, 180) and at 225 it reads (180, -45, 180). Feeding the y component in made the head
  // clamp against a reference up to 90 degrees wrong, so it turned the wrong way for half the
  // compass. A vector has no such seam.
  const front = creature.getWorldTransform().transformVector(FRONT, frontScratch);
  const creatureYawDegrees = (Math.atan2(front.x, front.z) * 180) / Math.PI;
  const worldYawDegrees = (Math.atan2(dx, dz) * 180) / Math.PI;
  const wanted = Math.max(
    -track.clampDegrees,
    Math.min(track.clampDegrees, angleDeltaDegrees(creatureYawDegrees, worldYawDegrees))
  );
  const bone = head.getLocalEulerAngles();
  let state = headYaw.get(head);
  if (!state) {
    state = { yaw: bone.y, x: bone.x, z: bone.z };
    headYaw.set(head, state);
  } else if (Math.abs(bone.x) < 1 && Math.abs(bone.z) < 1) {
    // Clean triple: the bone's own yaw is readable, so take the animation's pitch and roll as they
    // are this frame and trust its yaw too. Outside this range the reading is a flipped equivalent
    // and only the angle we accumulated means anything.
    state.yaw = bone.y;
    state.x = bone.x;
    state.z = bone.z;
  }
  const delta = angleDeltaDegrees(state.yaw, wanted);
  // rate stays documented in radians per second, so it converts here rather than at the call site.
  const step = Math.min(Math.abs(delta), track.rate * (180 / Math.PI) * Math.min(Math.max(dt, 0), 0.25));
  state.yaw += Math.sign(delta) * step;
  // Yaw only: pitch comes from the animation, and Z is never touched because on this rig it tilts.
  head.setLocalEulerAngles(state.x, state.yaw, state.z);
  return state.yaw;
}
