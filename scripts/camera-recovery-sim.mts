/**
 * Camera recovery probe: what the third-person camera does when the body it follows moves without
 * it - a checkpoint restore, a control switch to the companion, or any teleport.
 *
 *   npx tsx scripts/camera-recovery-sim.mts [fps]
 *
 * The question is the one a player reports as "the camera has problems": can the camera end up
 * somewhere it cannot recover from - inside geometry, looking through a wall, or left behind - and
 * for how long. Nothing here is modelled: it drives the real ThirdPersonCamera against real
 * BoxColliders with a fake app and a fake camera entity, the same way camera-boom-sim.mts does.
 *
 * A frame is counted as BLIND when the camera sits inside a collider: from inside a wall the view
 * is the back faces of the box, which is what a black screen looks like.
 */
import * as pc from "playcanvas";
import { ThirdPersonCamera } from "../src/game/systems/ThirdPersonCamera";
import { GAME_CONFIG } from "../src/game/config";
import { raycastBoxes, type BoxCollider } from "../src/game/systems/Collision";

(globalThis as unknown as { document: unknown }).document = { documentElement: { dataset: {} } };

const FPS = Math.max(1, Number(process.argv[2] || 60));
const DT = 1 / FPS;

function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): BoxCollider {
  // Normalised, because the corridor runs along -Z and it is natural to write its extents as
  // (2, -13). Building min/max straight from those arguments produces a box with min.z > max.z,
  // which every inside-test in the camera silently ignores: the first version of this probe did
  // exactly that and reported a camera standing in a wall that its clearance could not see.
  return {
    min: new pc.Vec3(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)),
    max: new pc.Vec3(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1))
  };
}

/**
 * Two rooms in a line along -Z, separated by a wall at z = -6 with a doorway at x = 0, plus the
 * corridor walls. A checkpoint restore across the wall is the worst case for a camera that is
 * expected to catch up rather than be told.
 */
const colliders: BoxCollider[] = [
  box(-1.1 - 0.3, -1.1, 0, 3.2, 2, -13),    // left wall, both rooms
  box(1.1, 1.1 + 0.3, 0, 3.2, 2, -13),      // right wall, both rooms
  box(-1.1, -0.5, 0, 3.2, -6.15, -5.85),    // dividing wall, left of the doorway
  box(0.5, 1.1, 0, 3.2, -6.15, -5.85),      // dividing wall, right of the doorway
  box(-0.5, 0.5, 2.0, 3.2, -6.15, -5.85),   // lintel over the doorway
  box(-1.4, 1.4, 0, 3.2, 2, 2.3),           // the wall at his back
  box(-1.4, 1.4, -3.4, -3.2, -13, -6.4),    // the stairwell landing, a slab 3.2 m below the corridor
  box(-1.4, 1.4, -3.2, 3.2, -6.4, -6.1)     // the wall at the head of the flight
];

class FakeEntity {
  readonly position = new pc.Vec3();
  readonly forward = new pc.Vec3(0, 0, -1);
  camera: { fov: number } | null = { fov: GAME_CONFIG.cameraFov };
  getPosition(): pc.Vec3 {
    return this.position.clone();
  }
  setPosition(v: pc.Vec3): void {
    this.position.copy(v);
  }
  lookAt(target: pc.Vec3): void {
    this.forward.sub2(target, this.position).normalize();
  }
}

const fakeApp = { mouse: null, graphicsDevice: { canvas: {} } };

function insideAny(p: pc.Vec3): boolean {
  return colliders.some(
    (c) => p.x > c.min.x && p.x < c.max.x && p.y > c.min.y && p.y < c.max.y && p.z > c.min.z && p.z < c.max.z
  );
}

interface Result {
  blockedFrames: number;
  worstBlockedRun: number;
  blindFrames: number;
  worstBlindRun: number;
  settleFrames: number;
  maxLag: number;
  worstBoom: number;
}

function scenario(name: string, run: (camera: ThirdPersonCamera, player: FakeEntity, cam: FakeEntity) => Result): void {
  const player = new FakeEntity();
  const cam = new FakeEntity();
  const camera = new ThirdPersonCamera(
    fakeApp as unknown as pc.Application,
    cam as unknown as pc.Entity,
    player as unknown as pc.Entity,
    colliders
  );
  const r = run(camera, player, cam);
  console.log(
    `${name.padEnd(34)} wall-between ${String(r.blockedFrames).padStart(3)} frames (worst ${String(r.worstBlockedRun).padStart(2)}), ` +
      `inside ${String(r.blindFrames).padStart(2)}, ` +
      `settled after ${String(r.settleFrames).padStart(3)} frames (${(r.settleFrames * DT).toFixed(2)} s), ` +
      `max lag ${r.maxLag.toFixed(1)} m, shortest boom ${r.worstBoom.toFixed(2)} m`
  );
}

/** Step the camera and watch it. `teleportAt` moves the player on that frame, as a restore does. */
function watch(
  camera: ThirdPersonCamera,
  player: FakeEntity,
  cam: FakeEntity,
  frames: number,
  teleportAt: number | null,
  teleportTo: pc.Vec3 | null,
  verbose = false,
  switchAt?: () => FakeEntity
): Result {
  let blindFrames = 0;
  let blockedFrames = 0;
  let blockedRun = 0;
  let worstBlockedRun = 0;
  let run = 0;
  let worstBlindRun = 0;
  let maxLag = 0;
  let worstBoom = Infinity;
  let settleFrames = frames;
  const rest = new pc.Vec3();
  let followed: FakeEntity = player;
  for (let i = 0; i < frames; i += 1) {
    if (i === teleportAt && teleportTo) player.setPosition(teleportTo);
    if (i === teleportAt && switchAt) followed = switchAt();
    camera.update(DT, 0);
    const c = cam.getPosition();
    const p = followed.getPosition();
    if (insideAny(c)) {
      blindFrames += 1;
      run += 1;
      worstBlindRun = Math.max(worstBlindRun, run);
    } else {
      run = 0;
    }
    // A wall between the camera and the body: the view is the inside of that wall, which is what a
    // player calls a black screen even though the camera itself is in clear air.
    const look = new pc.Vec3(p.x, p.y + GAME_CONFIG.cameraPivotHeight, p.z);
    const dir = look.clone().sub(c);
    const dist = dir.length();
    if (dist > 0.01) {
      dir.mulScalar(1 / dist);
      const hit = raycastBoxes(c, dir, dist, colliders);
      if (hit !== null) {
        if (verbose && blockedFrames < 2) {
          const idx = colliders.findIndex((b) => b === hit);
          const tr = (camera as unknown as { trace: { allowed: number; length: number; boomScale: number; roomYaw: number } }).trace;
          console.log(`    blocked at f${i}: camera (${c.x.toFixed(2)}, ${c.y.toFixed(2)}, ${c.z.toFixed(2)}) look (${look.x.toFixed(2)}, ${look.y.toFixed(2)}, ${look.z.toFixed(2)}) box#${idx} boom ${camera.boomLength.toFixed(2)} allowed ${tr.allowed.toFixed(2)} length ${tr.length.toFixed(2)} roomYaw ${tr.roomYaw.toFixed(2)} shoulder ${camera.shoulderAmount.toFixed(2)}`);
        }
        blockedFrames += 1;
        blockedRun += 1;
        worstBlockedRun = Math.max(worstBlockedRun, blockedRun);
      } else blockedRun = 0;
    }
    if (verbose && teleportAt !== null && i >= teleportAt && i < teleportAt + 8) {
      console.log(`    f${i - teleportAt}: player z ${p.z.toFixed(2)} camera z ${c.z.toFixed(2)} y ${c.y.toFixed(2)} boom ${camera.boomLength.toFixed(2)}`);
    }
    maxLag = Math.max(maxLag, Math.hypot(c.x - p.x, c.z - p.z));
    worstBoom = Math.min(worstBoom, camera.boomLength);
    if (i > 30 && rest.lengthSq() === 0) rest.copy(c);
    if (i === teleportAt) settleFrames = frames;
    if (teleportAt !== null && i > teleportAt) {
      // Settled: the camera has stopped moving between frames.
      const before = (cam as unknown as { last?: pc.Vec3 }).last;
      if (before && before.distance(c) < 1e-3 && settleFrames === frames) settleFrames = i - teleportAt;
      (cam as unknown as { last?: pc.Vec3 }).last = c.clone();
    }
  }
  return { blockedFrames, worstBlockedRun, blindFrames, worstBlindRun, settleFrames, maxLag, worstBoom };
}

console.log(`third-person camera recovery, ${FPS} fps, corridor with a doorway wall at z=-6`);
console.log("");

scenario("stand still at spawn", (camera, player, cam) => {
  player.setPosition(new pc.Vec3(0, 0.9, 0));
  return watch(camera, player, cam, 120, null, null);
});

scenario("restore across the wall (12 m)", (camera, player, cam) => {
  player.setPosition(new pc.Vec3(0, 0.9, 0));
  return watch(camera, player, cam, 180, 60, new pc.Vec3(0, 0.9, -12));
});

scenario("restore 3 m down the corridor", (camera, player, cam) => {
  player.setPosition(new pc.Vec3(0, 0.9, 0));
  return watch(camera, player, cam, 120, 60, new pc.Vec3(0, 0.9, -3));
});

scenario("restore behind him (4 m, +Z)", (camera, player, cam) => {
  player.setPosition(new pc.Vec3(0, 0.9, -3));
  return watch(camera, player, cam, 120, 60, new pc.Vec3(0, 0.9, 1));
});

// A restore that lands at the bottom of the flight: 3.2 m down and 6 m along, so the vertical jump
// alone is well past the snap distance. This is the case the descent itself cannot produce.
scenario("restore down onto the stair landing", (camera, player, cam) => {
  player.setPosition(new pc.Vec3(0, 0.9, 0));
  return watch(camera, player, cam, 150, 60, new pc.Vec3(0, -2.3, -7.5));
});

// The control switch: the camera is pointed at Lilian, standing 5 m away on the landing, instead of
// at the survivor. Same rule, different body.
scenario("switch to Lilian 5 m away", (camera, player, cam) => {
  player.setPosition(new pc.Vec3(0, 0.9, 0));
  const companion = new FakeEntity();
  companion.setPosition(new pc.Vec3(0.8, 0.9, -5));
  let switched = false;
  return watch(camera, player, cam, 150, 60, new pc.Vec3(0, 0.9, -0.2), false, () => {
    if (!switched) {
      camera.setTarget(companion as unknown as pc.Entity);
      switched = true;
    }
    return companion;
  });
});
