/**
 * Touch look probe: what a drag on the look side actually does to the camera.
 *
 *   npx tsx scripts/touch-look-sim.mts
 *
 * Builds the real TouchControls against a stub DOM, feeds it real pointer events, and wires its
 * onLook callback into the real ThirdPersonCamera exactly as Game.ts does. Then it drags right,
 * up, down and left in 20 px steps and prints, per step, the camera's forward direction and the
 * pitch the camera actually reached - derived from the camera entity's own position, not from a
 * field inside the camera, so the number is what a player would see rather than what the class
 * thinks it set.
 *
 * Conventions this checks against (the standard for a two-thumbed landscape phone game):
 *   drag right  -> the view turns right
 *   drag up     -> the view looks up (the camera drops behind the player)
 */
import * as pc from "playcanvas";
import { readFile, writeFile } from "node:fs/promises";
import { ThirdPersonCamera } from "../src/game/systems/ThirdPersonCamera";
import { GAME_CONFIG } from "../src/game/config";

// TouchControls imports its own stylesheet, which Node cannot load. Strip that one line into a
// scratch copy and import the copy, so the class under test is the current source, not a fork of it.
const touchSource = await readFile(new URL("../src/game/systems/TouchControls.ts", import.meta.url), "utf8");
await writeFile("/tmp/touch-controls-nocss.ts", touchSource.replace(/^import "\.\/touch-controls\.css";\n/m, ""));
const { TouchControls } = await import("/tmp/touch-controls-nocss.ts") as { TouchControls: new () => {
  moveInput: { strafe: number; forward: number; sprint: boolean };
  onLook: (dx: number, dy: number) => void;
  destroy: () => void;
} };

// ---------------------------------------------------------------- stub DOM
type Handler = (event: unknown) => void;

class StubElement {
  id = "";
  className = "";
  style: Record<string, string> = {};
  children: StubElement[] = [];
  handlers: Record<string, Handler[]> = {};
  classList = { add: () => undefined, remove: () => undefined, toggle: () => undefined };
  append(...items: StubElement[]): void { this.children.push(...items); }
  remove(): void { /* nothing to detach in a stub */ }
  setAttribute(): void { /* aria only */ }
  addEventListener(type: string, handler: Handler): void { (this.handlers[type] ??= []).push(handler); }
  removeEventListener(): void { /* nothing to detach in a stub */ }
  setPointerCapture(): void { /* pointer capture is a browser behaviour */ }
  getBoundingClientRect() { return { left: 0, top: 0, width: 390, height: 844, right: 390, bottom: 844, x: 0, y: 0 }; }
  querySelector(selector: string): StubElement | null { return find(this, selector); }
  fire(type: string, event: unknown): void { for (const handler of this.handlers[type] ?? []) handler(event); }
}

function find(root: StubElement, selector: string): StubElement | null {
  const want = selector.replace(/^\./, "");
  if (selector.startsWith(".") && root.className.split(" ").includes(want)) return root;
  for (const child of root.children) {
    const hit = find(child, selector);
    if (hit) return hit;
  }
  return null;
}

const stubDocument = {
  createElement: () => new StubElement(),
  body: new StubElement(),
  querySelector: () => null,
  documentElement: { dataset: {} as Record<string, string> }
};
const stubWindow = {
  location: { search: "?touch" },
  matchMedia: () => ({ matches: true }),
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
  innerWidth: 844,
  innerHeight: 390,
  getComputedStyle: () => ({ display: "none" }),
  setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
  clearTimeout: (id: number) => clearTimeout(id),
  setInterval: (fn: () => void, ms: number) => setInterval(fn, ms),
  clearInterval: (id: number) => clearInterval(id),
  requestAnimationFrame: (fn: (t: number) => void) => setTimeout(() => fn(0), 16)
};
(globalThis as unknown as { document: unknown }).document = stubDocument;
(globalThis as unknown as { window: unknown }).window = stubWindow;
(globalThis as unknown as { requestAnimationFrame: unknown }).requestAnimationFrame = stubWindow.requestAnimationFrame;
(globalThis as unknown as { URLSearchParams: unknown }).URLSearchParams = URLSearchParams;

// ---------------------------------------------------------------- camera + touch
class FakeEntity {
  readonly position = new pc.Vec3();
  readonly forward = new pc.Vec3(0, 0, -1);
  camera = null;
  getPosition(): pc.Vec3 { return this.position.clone(); }
  setPosition(v: pc.Vec3): void { this.position.copy(v); }
  lookAt(target: pc.Vec3): void { this.forward.sub2(target, this.position).normalize(); }
}

const player = new FakeEntity();
player.setPosition(new pc.Vec3(0, 0, 0));
const cameraEntity = new FakeEntity();
const fakeApp = { mouse: null, graphicsDevice: { canvas: {} } };
const camera = new ThirdPersonCamera(
  fakeApp as unknown as pc.Application,
  cameraEntity as unknown as pc.Entity,
  player as unknown as pc.Entity,
  []
);
const touch = new TouchControls();
touch.onLook = (dx, dy) => camera.addLook(dx, dy);

const root = (stubDocument.body.children[0] ?? null) as StubElement | null;
if (!root) throw new Error("TouchControls built no DOM");
const lookZone = find(root, ".nf-touch__zone--look");
if (!lookZone) throw new Error("no look zone");

const DT = 1 / 60;
function settle(frames = 12): void {
  for (let i = 0; i < frames; i += 1) camera.update(DT, 0);
}

/** Pitch the camera actually reached, from its own position: positive = above the pivot. */
function measuredPitch(): number {
  const cam = cameraEntity.getPosition();
  const rise = cam.y - (player.getPosition().y + GAME_CONFIG.cameraPivotHeight);
  const distance = Math.hypot(cam.x - player.getPosition().x, cam.z - player.getPosition().z);
  return Math.atan2(rise, distance);
}

function state(): { yawDeg: number; viewDeg: number; fwd: string; camY: number; camPos: string; distToPivot: number } {
  const f = cameraEntity.forward;
  const cam = cameraEntity.getPosition();
  const pivotY = player.getPosition().y + GAME_CONFIG.cameraPivotHeight;
  return {
    yawDeg: (Math.atan2(-f.x, -f.z) * 180) / Math.PI,
    // Where the camera is actually pointing, in degrees above horizontal: positive is up, negative down.
    viewDeg: (Math.asin(Math.max(-1, Math.min(1, f.y))) * 180) / Math.PI,
    fwd: `(${f.x.toFixed(2)}, ${f.z.toFixed(2)})`,
    camY: +cam.y.toFixed(2),
    camPos: `(${cam.x.toFixed(3)}, ${cam.y.toFixed(3)}, ${cam.z.toFixed(3)})`,
    distToPivot: +Math.hypot(cam.x - player.getPosition().x, cam.y - pivotY, cam.z - player.getPosition().z).toFixed(3)
  };
}

function drag(label: string, stepX: number, stepY: number, steps = 5): void {
  const start = state();
  console.log(`\n${label}  (from yaw ${start.yawDeg.toFixed(1)} deg, view ${start.viewDeg.toFixed(1)} deg)`);
  let x = 420, y = 200;
  lookZone!.fire("pointerdown", { pointerId: 7, clientX: x, clientY: y, preventDefault: () => undefined, target: lookZone });
  for (let i = 1; i <= steps; i += 1) {
    x += stepX;
    y += stepY;
    lookZone!.fire("pointermove", { pointerId: 7, clientX: x, clientY: y, preventDefault: () => undefined, target: lookZone });
    settle(10);
    const s = state();
    console.log(`  step ${i}  pointer (${x}, ${y})  yaw ${s.yawDeg.toFixed(1).padStart(7)} deg  view ${s.viewDeg.toFixed(1).padStart(6)} deg  forward ${s.fwd}  camera y ${s.camY}`);
  }
  lookZone!.fire("pointerup", { pointerId: 7, clientX: x, clientY: y, preventDefault: () => undefined, target: lookZone });
  settle(20);
}

settle(30);
console.log("camera at rest: " + JSON.stringify(state()));
drag("drag RIGHT 100 px (expect: view turns right, yaw rises)", 20, 0);
drag("drag UP 100 px (expect: view rises, viewDeg falls below 0)", 0, -20);
drag("drag DOWN 100 px (expect: view lowers, viewDeg rises)", 0, 20);
drag("drag LEFT 100 px (expect: view turns left, yaw falls)", -20, 0);
touch.destroy();
