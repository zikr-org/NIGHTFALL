/**
 * Camera in tight spaces: does the third-person camera clip into walls?
 *
 *   npx tsx scripts/camera-tight-sim.mts
 *
 * Three scenes built from the level's own numbers (GrayboxLevel.ts: corridor half width 1.9 m,
 * wall thickness 0.3 m, door width 1.8 m), plus a deliberately tighter 1.2 m passage because the
 * player will spend the game in the narrow parts:
 *
 *   1. the player's back against a corridor wall;
 *   2. the player standing in a 1.8 m doorway, jambs on both sides;
 *   3. the player in a corner, two walls meeting at 90 degrees;
 *   4. a 1.2 m service passage.
 *
 * In each, the camera is swept through a full turn in 5 degree steps and given time to settle, and
 * the run reports the closest the camera ever comes to a wall, whether it ever ends up inside one,
 * and whether it ever comes closer than the near clip plane (0.1 m, GrayboxLevel.ts) - which is
 * the distance at which the player starts seeing the inside of the world.
 *
 * A camera that stays outside every collider can still be too close to one: the collider is a box
 * and the wall is its surface, so clearance is measured to the box surface, not to its centre.
 */
import * as pc from "playcanvas";
import { ThirdPersonCamera } from "../src/game/systems/ThirdPersonCamera";
import { GAME_CONFIG } from "../src/game/config";
import type { BoxCollider } from "../src/game/systems/Collision";

(globalThis as unknown as { document: unknown }).document = { documentElement: { dataset: {} } };

const NEAR_CLIP = 0.1; // GrayboxLevel.ts camera component
const DT = 1 / 60;

function box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number): BoxCollider {
  return {
    min: new pc.Vec3(cx - sx / 2, cy - sy / 2, cz - sz / 2),
    max: new pc.Vec3(cx + sx / 2, cy + sy / 2, cz + sz / 2)
  };
}

/** Distance from a point to the nearest collider surface; negative when the point is inside one. */
function clearance(p: pc.Vec3, colliders: BoxCollider[]): number {
  let best = Infinity;
  for (const c of colliders) {
    const dx = Math.max(c.min.x - p.x, 0, p.x - c.max.x);
    const dy = Math.max(c.min.y - p.y, 0, p.y - c.max.y);
    const dz = Math.max(c.min.z - p.z, 0, p.z - c.max.z);
    const outside = Math.hypot(dx, dy, dz);
    if (outside > 0) { best = Math.min(best, outside); continue; }
    // Inside: report the distance back out to the nearest face, as a negative.
    const exits = [p.x - c.min.x, c.max.x - p.x, p.y - c.min.y, c.max.y - p.y, p.z - c.min.z, c.max.z - p.z];
    best = Math.min(best, -Math.min(...exits));
  }
  return best;
}

class FakeEntity {
  readonly position = new pc.Vec3();
  readonly forward = new pc.Vec3(0, 0, -1);
  camera = { fov: GAME_CONFIG.cameraFov };
  getPosition(): pc.Vec3 { return this.position.clone(); }
  setPosition(v: pc.Vec3): void { this.position.copy(v); }
  lookAt(target: pc.Vec3): void { this.forward.sub2(target, this.position).normalize(); }
}

interface Scene { name: string; colliders: BoxCollider[]; player: pc.Vec3 }

const WALL = 0.3;
const H = 3.2;

const scenes: Scene[] = [
  {
    name: "back against a corridor wall (3.8 m wide corridor)",
    colliders: [
      box(-1.9 - WALL / 2, H / 2, -6, WALL, H, 14),   // left wall
      box(1.9 + WALL / 2, H / 2, -6, WALL, H, 14),    // right wall
      box(0, H / 2, 1.0, 4.4, H, WALL)                // wall behind the start
    ],
    player: new pc.Vec3(0, 0.9, 0.55)
  },
  {
    name: "standing in a 1.8 m doorway",
    colliders: [
      box(-1.9 - WALL / 2, H / 2, -2, WALL, H, 6),
      box(1.9 + WALL / 2, H / 2, -2, WALL, H, 6),
      box(-1.35, H / 2, 0, 1.1, H, WALL),              // jamb left  (gap 1.8 m: -0.9 .. 0.9)
      box(1.35, H / 2, 0, 1.1, H, WALL)                // jamb right
    ],
    player: new pc.Vec3(0, 0.9, 0)
  },
  {
    name: "in a corner, 0.4 m from each wall",
    colliders: [
      box(-0.7, H / 2, -4, WALL, H, 10),               // wall at x -0.7
      box(3, H / 2, 0.7, 8, H, WALL)                   // wall at z +0.7
    ],
    player: new pc.Vec3(-0.3, 0.9, 0.3)
  },
  {
    name: "1.2 m service passage",
    colliders: [
      box(-0.6 - WALL / 2, H / 2, -6, WALL, H, 14),
      box(0.6 + WALL / 2, H / 2, -6, WALL, H, 14)
    ],
    player: new pc.Vec3(0, 0.9, -2)
  }
];

let worstOverall = Infinity;
const failures: string[] = [];

for (const scene of scenes) {
  const player = new FakeEntity();
  player.setPosition(scene.player);
  const cameraEntity = new FakeEntity();
  const camera = new ThirdPersonCamera(
    { mouse: null, graphicsDevice: { canvas: {} } } as unknown as pc.Application,
    cameraEntity as unknown as pc.Entity,
    player as unknown as pc.Entity,
    scene.colliders
  );

  let minClear = Infinity;
  let minBoom = Infinity;
  let insideSteps = 0;
  let nearerThanNearClip = 0;
  let minOpacity = 1;
  let minHeight = Infinity;
  let maxHeight = -Infinity;
  let heightAtMinBoom = 0;
  const yaws = 72;
  for (let i = 0; i < yaws; i += 1) {
    // Look one way, then let the camera settle there before measuring: a swept yaw measures the
    // easing, a settled yaw measures the position the player would actually be looking from.
    camera.addLook((2 * Math.PI) / yaws, 0);
    for (let f = 0; f < 45; f += 1) camera.update(DT, 0);
    const cam = cameraEntity.getPosition();
    const c = clearance(cam, scene.colliders);
    minClear = Math.min(minClear, c);
    if (camera.boomLength < minBoom) { minBoom = camera.boomLength; heightAtMinBoom = cam.y; }
    minOpacity = Math.min(minOpacity, camera.rigOpacity);
    minHeight = Math.min(minHeight, cam.y);
    maxHeight = Math.max(maxHeight, cam.y);
    if (c < 0) insideSteps += 1;
    if (c >= 0 && c < NEAR_CLIP) nearerThanNearClip += 1;
  }

  worstOverall = Math.min(worstOverall, minClear);
  const verdict = insideSteps > 0 ? "INSIDE A WALL" : nearerThanNearClip > 0 ? "nearer than the near clip" : "clear";
  if (insideSteps > 0 || nearerThanNearClip > 0) failures.push(scene.name);
  console.log(`${scene.name}`);
  console.log(`  closest approach ${minClear.toFixed(3)} m over 72 settled angles   ${verdict}`);
  console.log(`  shortest boom ${minBoom.toFixed(2)} m, lowest rig opacity ${minOpacity.toFixed(3)}, ` +
    `angles inside a collider ${insideSteps}, angles within ${NEAR_CLIP} m of one ${nearerThanNearClip}`);
  console.log(`  camera height ${minHeight.toFixed(2)} .. ${maxHeight.toFixed(2)} m, ${heightAtMinBoom.toFixed(2)} m at the shortest boom (player at ${scene.player.y.toFixed(2)} m)`);
}

console.log(`\nclosest approach anywhere: ${worstOverall.toFixed(3)} m (camera body clearance is configured at ${GAME_CONFIG.cameraBodyClearance} m)`);
if (failures.length > 0) {
  console.error(`FAILED in: ${failures.join("; ")}`);
  process.exitCode = 1;
} else {
  console.log("all tight-space scenes clear");
}
