/**
 * Camera boom probe: the third-person camera against a wall, headless.
 *
 *   npx tsx scripts/camera-boom-sim.mts [fps] [--verbose]
 *
 * Drives the real ThirdPersonCamera with a fake app and a fake camera entity, so it needs no
 * browser and no GPU. Two scenarios, both of them a wall at the player's back:
 *
 *   1. he walks away from the wall, which is what collapses the boom;
 *   2. he stands still and swings the camera into the wall, which is what a player does every
 *      time they turn near one.
 *
 * For each it prints the shortest boom, the lowest rig opacity, how many steps the collapse had
 * to cut, and - the invariant that is not negotiable - how many steps the camera spent past the
 * wall or inside a collider.
 *
 * The fps argument is not decoration: every smoothing constant is an exp decay in seconds, so the
 * same walk at 5 fps must produce the same wall-clock behaviour as at 60. If it does not, a
 * constant is being applied per frame and the camera will feel different on a slow phone.
 */
import * as pc from "playcanvas";
import { ThirdPersonCamera } from "../src/game/systems/ThirdPersonCamera";
import { GAME_CONFIG } from "../src/game/config";
import type { BoxCollider } from "../src/game/systems/Collision";

// updateFov reads the reduced-motion flag off the document; there is no document here.
(globalThis as unknown as { document: unknown }).document = { documentElement: { dataset: {} } };

const FPS = Math.max(1, Number(process.argv[2] || 60));
const DT = 1 / FPS;
const VERBOSE = process.argv.includes("--verbose");

function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): BoxCollider {
  // Normalised, so a wall written as (z0 = 2, z1 = -13) - which is natural for a corridor running
  // along -Z - cannot become a box with min.z > max.z. Every inside-test in the camera ignores such
  // a box silently, and camera-recovery-sim.mts spent a night measuring an empty level because of
  // exactly that. These three calls happen to be in ascending order; the helper no longer cares.
  return {
    min: new pc.Vec3(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)),
    max: new pc.Vec3(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1))
  };
}

// A corridor 2.2 m wide running along -Z with a wall BEHIND the start, at z = +1.5. The player
// faces -Z, so the camera at +Z has the wall between it and him.
const colliders: BoxCollider[] = [
  box(-1.1 - 0.3, -1.1, 0, 3.2, -40, 1.5),   // left wall
  box(1.1, 1.1 + 0.3, 0, 3.2, -40, 1.5),     // right wall
  box(-1.5, 1.5, 0, 3.2, 1.5, 1.8)           // the wall at his back
];

class FakeEntity {
  readonly position = new pc.Vec3();
  readonly forward = new pc.Vec3(0, 0, -1);
  camera = null;
  getPosition(): pc.Vec3 { return this.position.clone(); }
  setPosition(v: pc.Vec3): void { this.position.copy(v); }
  lookAt(target: pc.Vec3): void {
    this.forward.sub2(target, this.position).normalize();
  }
}

const fakeApp = { mouse: null, graphicsDevice: { canvas: {} } };

function makeCamera(startZ: number): { camera: ThirdPersonCamera; player: FakeEntity; entity: FakeEntity } {
  const player = new FakeEntity();
  player.setPosition(new pc.Vec3(0, 0, startZ));
  const entity = new FakeEntity();
  const camera = new ThirdPersonCamera(
    fakeApp as unknown as pc.Application,
    entity as unknown as pc.Entity,
    player as unknown as pc.Entity,
    colliders
  );
  return { camera, player, entity };
}

function insideAnyCollider(p: pc.Vec3): boolean {
  return colliders.some(c => p.x > c.min.x && p.x < c.max.x && p.y > c.min.y && p.y < c.max.y && p.z > c.min.z && p.z < c.max.z);
}

// Scenario 1: walk away from the wall.
{
  const { camera, player, entity } = makeCamera(0);
  const steps = Math.round(6 * FPS);
  let minBoom = Infinity, minOpacity = 1, past = 0, inside = 0, cuts = 0, cutAt = -1;
  let recovery: number | null = null;
  console.log(`walk away from a wall 1.5 m behind the player, ${FPS} fps`);
  if (VERBOSE) console.log("  step    t     z      boom  allowed  target  blocked  opacity  inCollider  pastWall");
  for (let i = 0; i <= steps; i += 1) {
    camera.update(DT, 0);
    const cam = entity.getPosition();
    const boom = camera.boomLength;
    const insideNow = insideAnyCollider(cam);
    const pastNow = cam.z > 1.5 && player.getPosition().z < 1.5;
    if (insideNow) inside += 1;
    if (pastNow) past += 1;
    const trace = (camera as unknown as { trace?: { allowed: number; targetScale: number; easedBlocked: boolean } }).trace;
    if (trace?.easedBlocked) { cuts += 1; if (cutAt < 0) cutAt = i; }
    if (i > 0) { minBoom = Math.min(minBoom, boom); minOpacity = Math.min(minOpacity, camera.rigOpacity); }
    if (cutAt >= 0 && recovery === null && boom > GAME_CONFIG.cameraDistance - 0.05) recovery = (i - cutAt) * DT;
    if (VERBOSE && (i % Math.max(1, Math.round(FPS / 4)) === 0 || (cutAt >= 0 && i < cutAt + Math.round(0.6 * FPS)))) {
      const t = trace ?? { allowed: NaN, targetScale: NaN, easedBlocked: false };
      console.log(`  ${String(i).padStart(4)}  ${(i * DT).toFixed(2)}  ${player.getPosition().z.toFixed(2).padStart(6)}  ${boom.toFixed(2).padStart(5)}  ${t.allowed.toFixed(2).padStart(6)}  ${t.targetScale.toFixed(2).padStart(5)}  ${(t.easedBlocked ? "CUT" : "-").padStart(6)}  ${camera.rigOpacity.toFixed(3)}  ${(insideNow ? "YES" : "no").padStart(6)}  ${pastNow ? "YES" : "no"}`);
    }
    const z = player.getPosition().z;
    if (z > -4.0) player.setPosition(new pc.Vec3(0, 0, z - 1.4 * DT));
  }
  console.log(`  shortest boom            ${minBoom.toFixed(2)} m   (configured minBoom ${GAME_CONFIG.cameraMinBoom})`);
  console.log(`  lowest rig opacity       ${minOpacity.toFixed(3)}`);
  console.log(`  steps that cut           ${cuts}`);
  console.log(`  steps camera past wall   ${past}   <- sees through geometry`);
  console.log(`  steps camera in collider ${inside}`);
  console.log(`  boom back to full        ${recovery === null ? "never" : recovery.toFixed(2) + " s"}`);
}

// Scenario 2: stand still and swing the camera into the wall.
{
  const { camera, player, entity } = makeCamera(-2);
  const steps = Math.round(5 * FPS);
  let minBoom = Infinity, minOpacity = 1, past = 0, inside = 0, cuts = 0;
  console.log(`\nswing the camera into the wall at 1.5 rad/s, player still, ${FPS} fps`);
  for (let i = 0; i <= steps; i += 1) {
    camera.addLook(1.5 * DT, 0);
    camera.update(DT, 0);
    const cam = entity.getPosition();
    if (insideAnyCollider(cam)) inside += 1;
    if (cam.z > 1.5) past += 1;
    const trace2 = (camera as unknown as { trace?: { easedBlocked: boolean } }).trace;
    if (trace2?.easedBlocked) cuts += 1;
    if (i > 0) { minBoom = Math.min(minBoom, camera.boomLength); minOpacity = Math.min(minOpacity, camera.rigOpacity); }
    void player;
  }
  console.log(`  shortest boom            ${minBoom.toFixed(2)} m`);
  console.log(`  lowest rig opacity       ${minOpacity.toFixed(3)}`);
  console.log(`  steps that cut           ${cuts}`);
  console.log(`  steps camera past wall   ${past}   <- sees through geometry`);
  console.log(`  steps camera in collider ${inside}`);
}
