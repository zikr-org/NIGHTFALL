import * as pc from "playcanvas";

/** Axis-aligned box collider in world space. */
export interface BoxCollider {
  min: pc.Vec3;
  max: pc.Vec3;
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

/** True when an upright cylinder at (x, z) overlaps the collider on every axis. */
function blocks(
  colliders: BoxCollider[],
  x: number,
  z: number,
  radius: number,
  feetY: number,
  headY: number
): boolean {
  for (const collider of colliders) {
    if (collider.max.y <= feetY || collider.min.y >= headY) continue;
    const nearestX = pc.math.clamp(x, collider.min.x, collider.max.x);
    const nearestZ = pc.math.clamp(z, collider.min.z, collider.max.z);
    const dx = x - nearestX;
    const dz = z - nearestZ;
    if (dx * dx + dz * dz < radius * radius) return true;
  }
  return false;
}

/** Longest distance covered per collision test, so a slow frame cannot tunnel through a wall. */
const MAX_STEP = 0.1;

/**
 * Moves the position by delta, one horizontal axis at a time, so the player slides along
 * a wall instead of walking through it. The vertical position is left untouched.
 */
export function resolveMovement(
  position: pc.Vec3,
  delta: pc.Vec3,
  radius: number,
  feetY: number,
  headY: number,
  colliders: BoxCollider[]
): pc.Vec3 {
  const distance = Math.hypot(delta.x, delta.z);
  const steps = Math.max(1, Math.ceil(distance / MAX_STEP));
  const stepX = delta.x / steps;
  const stepZ = delta.z / steps;

  for (let step = 0; step < steps; step++) {
    const nextX = position.x + stepX;
    if (!blocks(colliders, nextX, position.z, radius, feetY, headY)) position.x = nextX;

    const nextZ = position.z + stepZ;
    if (!blocks(colliders, position.x, nextZ, radius, feetY, headY)) position.z = nextZ;
  }

  return position;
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
