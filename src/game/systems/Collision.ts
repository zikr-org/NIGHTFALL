import * as pc from "playcanvas";

/** Axis-aligned box collider in world space. */
export interface BoxCollider {
  min: pc.Vec3;
  max: pc.Vec3;
}

/** What the resolver had to discard to keep the player out of geometry. */
export interface MoveResolution {
  /** True when the X component of the requested step was mostly discarded. */
  blockedX: boolean;
  /** True when the Z component of the requested step was mostly discarded. */
  blockedZ: boolean;
  /** Distance actually travelled this call. */
  travelled: number;
}

const AXES = ["x", "y", "z"] as const;

export function boxCollider(center: pc.Vec3, scale: pc.Vec3): BoxCollider {
  const halfX = scale.x * 0.5;
  const halfY = scale.y * 0.5;
  const halfZ = scale.z * 0.5;
  return {
    min: new pc.Vec3(center.x - halfX, center.y - halfY, center.z - halfZ),
    max: new pc.Vec3(center.x + halfX, center.y + halfY, center.z + halfZ)
  };
}

/**
 * The collider for a box that is drawn rotated.
 *
 * `boxCollider` returns the box's own axes, which is right only while the box is not turned. A
 * rotated mesh collided as an untilted box: the garage ramp, drawn at 11 degrees, became a flat
 * 4 x 0.3 x 5.2 m slab lying 0.7 m above the floor across the middle of the room, which blocked
 * line of sight and the floor at once. This returns the world axis-aligned box that actually
 * contains the drawn box, by turning its eight corners.
 */
export function rotatedBoxCollider(center: pc.Vec3, scale: pc.Vec3, euler: pc.Vec3): BoxCollider {
  const rotation = new pc.Quat();
  rotation.setFromEulerAngles(euler.x, euler.y, euler.z);
  const half = new pc.Vec3(scale.x * 0.5, scale.y * 0.5, scale.z * 0.5);
  const min = new pc.Vec3(Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY);
  const max = new pc.Vec3(Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY);
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const corner = new pc.Vec3(sx * half.x, sy * half.y, sz * half.z);
        rotation.transformVector(corner, corner);
        corner.add(center);
        min.x = Math.min(min.x, corner.x); min.y = Math.min(min.y, corner.y); min.z = Math.min(min.z, corner.z);
        max.x = Math.max(max.x, corner.x); max.y = Math.max(max.y, corner.y); max.z = Math.max(max.z, corner.z);
      }
    }
  }
  return { min, max };
}

/**
 * Contact skin, in square metres of squared distance. A player pressed flush against a wall
 * sits at exactly radius distance, where floating point can land a hair inside and block
 * the movement *along* the wall as well as into it. Allowing a sub-millimetre overlap keeps
 * wall slides working without letting the player pass through anything.
 */
const CONTACT_SKIN = 1e-4;

/**
 * How far below the feet a surface may sit and still count as floor, in metres.
 *
 * A player standing on a box whose top is at 0.0 has feet at `y - height / 2`, which in floating
 * point is not 0.0 but about -2.4e-8. The vertical filter below skips a collider whose top is at or
 * under the feet, so that nanometre decided whether the floor he was standing on was floor or a
 * wall: at the stair mouth (z -15.98) the plate's top is exactly 0.0, the feet were 24 nanometres
 * under it, and every step forward was rejected by the plate itself. Measured: the controller
 * computed 1.7 m/s of legal movement for twenty seconds and `setPosition` was handed the same z
 * every frame.
 *
 * A millimetre is three orders of magnitude larger than that error and three orders smaller than
 * any surface a player is meant to be stopped by, so a top within it is floor.
 */
const FOOT_EPSILON = 1e-3;

/** True when an upright cylinder at (x, z) overlaps the collider on every axis. */
function blocks(
  colliders: BoxCollider[],
  x: number,
  z: number,
  radius: number,
  feetY: number,
  headY: number
): boolean {
  const limit = radius * radius - CONTACT_SKIN;
  for (const collider of colliders) {
    if (collider.max.y <= feetY + FOOT_EPSILON || collider.min.y >= headY) continue;
    const nearestX = pc.math.clamp(x, collider.min.x, collider.max.x);
    const nearestZ = pc.math.clamp(z, collider.min.z, collider.max.z);
    const dx = x - nearestX;
    const dz = z - nearestZ;
    if (dx * dx + dz * dz < limit) return true;
  }
  return false;
}

/**
 * The height of the surface the player should be standing on at (x, z), or null when there is none
 * within reach.
 *
 * There was no ground following at all: PlayerController moved the player in x and z and left y
 * alone, so a level whose floors are all at one height worked by accident and the service stair -
 * 18 risers descending 3.2 m - was geometry the player walked through at corridor height. Measured
 * on the walk from spawn: z crossed the whole flight with y pinned at 0.900.
 *
 * A step up or down of at most STEP_REACH is a stair, not a cliff: the highest collider top under
 * the footprint within that band wins, and the player stands on it. Anything further away is left
 * alone, so this cannot drop him off a ledge or lift him onto a table.
 */
export function supportHeight(
  colliders: BoxCollider[],
  x: number,
  z: number,
  radius: number,
  feetY: number
): number | null {
  let best: number | null = null;
  const reachSq = radius * radius;
  for (const collider of colliders) {
    if (collider.max.y > feetY + STEP_REACH) continue;
    if (collider.max.y < feetY - STEP_REACH) continue;
    const nearestX = pc.math.clamp(x, collider.min.x, collider.max.x);
    const nearestZ = pc.math.clamp(z, collider.min.z, collider.max.z);
    const dx = x - nearestX;
    const dz = z - nearestZ;
    if (dx * dx + dz * dz > reachSq) continue;
    if (best === null || collider.max.y > best) best = collider.max.y;
  }
  return best;
}

/** How far a surface may be above or below the feet and still be something he can stand on. */
const STEP_REACH = 0.4;

/** Longest distance covered per collision test, so a slow frame cannot tunnel through a wall. */
const MAX_STEP = 0.1;

/**
 * Moves the position by delta, one horizontal axis at a time, so the player slides along
 * a wall instead of walking through it. The vertical position is left untouched.
 *
 * The remaining axis keeps its full step, which is what makes a wall slide feel like
 * sliding rather than sticking: clearing a corner resumes movement on the same frame.
 */
export function resolveMovement(
  position: pc.Vec3,
  delta: pc.Vec3,
  radius: number,
  feetY: number,
  headY: number,
  colliders: BoxCollider[],
  resolution?: MoveResolution
): pc.Vec3 {
  const distance = Math.hypot(delta.x, delta.z);
  const steps = Math.max(1, Math.ceil(distance / MAX_STEP));
  const stepX = delta.x / steps;
  const stepZ = delta.z / steps;
  const startX = position.x;
  const startZ = position.z;

  for (let step = 0; step < steps; step++) {
    const nextX = position.x + stepX;
    if (!blocks(colliders, nextX, position.z, radius, feetY, headY)) position.x = nextX;

    const nextZ = position.z + stepZ;
    if (!blocks(colliders, position.x, nextZ, radius, feetY, headY)) position.z = nextZ;
  }

  if (resolution) {
    const movedX = Math.abs(position.x - startX);
    const movedZ = Math.abs(position.z - startZ);
    resolution.blockedX = Math.abs(delta.x) > 1e-4 && movedX < Math.abs(delta.x) * 0.5;
    resolution.blockedZ = Math.abs(delta.z) > 1e-4 && movedZ < Math.abs(delta.z) * 0.5;
    resolution.travelled = Math.hypot(position.x - startX, position.z - startZ);
  }

  return position;
}

/**
 * Pushes a cylinder out of any collider it already overlaps, along the shallowest axis.
 * Used once on spawn or checkpoint restore so a bad save cannot trap the player in a wall.
 */
export function depenetrate(
  position: pc.Vec3,
  radius: number,
  feetY: number,
  headY: number,
  colliders: BoxCollider[]
): boolean {
  let pushed = false;
  for (let pass = 0; pass < 4; pass++) {
    let resolved = true;
    for (const collider of colliders) {
      if (collider.max.y <= feetY + FOOT_EPSILON || collider.min.y >= headY) continue;
      const nearestX = pc.math.clamp(position.x, collider.min.x, collider.max.x);
      const nearestZ = pc.math.clamp(position.z, collider.min.z, collider.max.z);
      const dx = position.x - nearestX;
      const dz = position.z - nearestZ;
      const overlapSq = radius * radius - CONTACT_SKIN - (dx * dx + dz * dz);
      if (overlapSq <= 0) continue;

      resolved = false;
      pushed = true;
      const overlap = Math.sqrt(overlapSq);
      if (Math.abs(dx) < 1e-5 && Math.abs(dz) < 1e-5) {
        // Centre inside the box: leave by the closest face.
        const left = position.x - collider.min.x;
        const right = collider.max.x - position.x;
        const back = position.z - collider.min.z;
        const front = collider.max.z - position.z;
        const smallest = Math.min(left, right, back, front);
        if (smallest === left) position.x = collider.min.x - radius;
        else if (smallest === right) position.x = collider.max.x + radius;
        else if (smallest === back) position.z = collider.min.z - radius;
        else position.z = collider.max.z + radius;
      } else if (Math.abs(dx) >= Math.abs(dz)) {
        position.x += Math.sign(dx) * (overlap + 1e-3);
      } else {
        position.z += Math.sign(dz) * (overlap + 1e-3);
      }
    }
    if (resolved) break;
  }
  return pushed;
}

/** True when a point sits inside any collider box. */
export function isInsideBoxes(point: pc.Vec3, colliders: BoxCollider[]): boolean {
  for (const collider of colliders) {
    if (
      point.x > collider.min.x && point.x < collider.max.x &&
      point.y > collider.min.y && point.y < collider.max.y &&
      point.z > collider.min.z && point.z < collider.max.z
    ) return true;
  }
  return false;
}

/**
 * Distance from origin to the nearest collider along a normalized direction,
 * or null when nothing is hit within maxDistance.
 */
export function raycastBoxes(
  origin: pc.Vec3,
  direction: pc.Vec3,
  maxDistance: number,
  colliders: BoxCollider[]
): number | null {
  let nearest: number | null = null;

  for (const collider of colliders) {
    let entry = 0;
    let exit = maxDistance;
    let hit = true;

    for (const axis of AXES) {
      const originValue = origin[axis];
      const directionValue = direction[axis];
      if (Math.abs(directionValue) < 1e-6) {
        if (originValue < collider.min[axis] || originValue > collider.max[axis]) {
          hit = false;
          break;
        }
        continue;
      }

      const inverse = 1 / directionValue;
      let near = (collider.min[axis] - originValue) * inverse;
      let far = (collider.max[axis] - originValue) * inverse;
      if (near > far) {
        const swap = near;
        near = far;
        far = swap;
      }

      entry = Math.max(entry, near);
      exit = Math.min(exit, far);
      if (entry > exit) {
        hit = false;
        break;
      }
    }

    if (hit && (nearest === null || entry < nearest)) nearest = entry;
  }

  return nearest;
}
