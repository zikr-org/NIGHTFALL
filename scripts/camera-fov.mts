/**
 * Camera field of view probe: does the number in the config reach the camera entity?
 *
 *   npx tsx scripts/camera-fov.mts
 *
 * This exists because it did not. GrayboxLevel creates the camera with fov 68, ThirdPersonCamera
 * starts its own copy at the configured 58, and updateFov() used to return early whenever its copy
 * already matched the target - which it did on frame one, forever. The component kept 68, so the
 * config said 58 and the game rendered 68, and a framing decision measured on screen was measured
 * at a wider angle than the table that justified it.
 *
 * The probe builds the camera entity the way the level does (68), drives the real ThirdPersonCamera
 * for a frame, and asserts the component is at the configured angle. It also walks a sprint in, to
 * check the widening still works after the fix.
 */
import * as pc from "playcanvas";
import { ThirdPersonCamera } from "../src/game/systems/ThirdPersonCamera";
import { GAME_CONFIG } from "../src/game/config";
import type { BoxCollider } from "../src/game/systems/Collision";

// updateFov reads the reduced-motion flag off the document; there is no document here.
(globalThis as unknown as { document: unknown }).document = { documentElement: { dataset: {} } };

const DT = 1 / 60;

class FakeEntity {
  readonly position = new pc.Vec3(0, 0, 0);
  readonly forward = new pc.Vec3(0, 0, -1);
  /** The camera component, as the level creates it. */
  camera: { fov: number } = { fov: 68 };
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
const colliders: BoxCollider[] = [];

function make() {
  const player = new FakeEntity();
  const entity = new FakeEntity();
  const camera = new ThirdPersonCamera(
    fakeApp as unknown as pc.Application,
    entity as unknown as pc.Entity,
    player as unknown as pc.Entity,
    colliders
  );
  return { camera, entity };
}

let failures = 0;
function check(what: string, ok: boolean, detail: string): void {
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${what}  ${detail}`);
  if (!ok) failures += 1;
}

console.log(`configured cameraFov ${GAME_CONFIG.cameraFov}, camera entity created at 68 (as GrayboxLevel does)`);
{
  const { camera, entity } = make();
  check("before the first update", entity.camera.fov === 68, `component fov ${entity.camera.fov}`);
  camera.update(DT, 0);
  check(
    "after one idle frame",
    Math.abs(entity.camera.fov - GAME_CONFIG.cameraFov) < 0.01,
    `component fov ${entity.camera.fov.toFixed(2)}`
  );
}

{
  const { camera, entity } = make();
  camera.update(DT, 0);
  for (let i = 0; i < 240; i += 1) camera.update(DT, 1);
  const sprintTarget = GAME_CONFIG.cameraFov + GAME_CONFIG.cameraSprintFov;
  check(
    "sprint widens it and settles there",
    Math.abs(entity.camera.fov - sprintTarget) < 0.2,
    `component fov ${entity.camera.fov.toFixed(2)}, target ${sprintTarget.toFixed(2)}`
  );
  for (let i = 0; i < 240; i += 1) camera.update(DT, 0);
  check(
    "and it comes back to the configured angle",
    Math.abs(entity.camera.fov - GAME_CONFIG.cameraFov) < 0.05,
    `component fov ${entity.camera.fov.toFixed(2)}`
  );
}

console.log(failures === 0 ? "\nPASS: the camera renders at the configured fov" : `\nFAIL: ${failures} check(s)`);
if (failures > 0) process.exit(1);
