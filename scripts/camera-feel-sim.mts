/**
 * Camera feel probe: the third-person camera against the body's actual speed.
 *
 *   npx tsx scripts/camera-feel-sim.mts
 *
 * The body got slower (walk 1.7 m/s, run 2.805) and every camera constant was tuned for a 3.2 m/s
 * body, so this measures the things that decide whether the camera feels attached to him:
 *
 *   - how far the camera trails the player while walking, and how long it takes to settle;
 *   - whether it overshoots when he stops;
 *   - how much the sprint push moves the boom and the field of view, and over how long;
 *   - how many degrees of view a thumb gets per 100 CSS px at 873x393, through the real
 *     TouchControls and the real ThirdPersonCamera.
 *
 * All of it is a fixed timestep, no browser, no GPU. The body is the real stepMovement, so the
 * speeds are the shipped ones.
 */
import * as pc from "playcanvas";
import { readFile, writeFile } from "node:fs/promises";
import { ThirdPersonCamera } from "../src/game/systems/ThirdPersonCamera";
import { createMoveState, stepMovement, MOVE_TUNING, type MoveInput } from "../src/game/systems/MovementModel";
import { GAME_CONFIG } from "../src/game/config";

// ---------------------------------------------------------------- stub DOM (TouchControls)
class StubElement {
  id = "";
  className = "";
  style: Record<string, string> = {};
  children: StubElement[] = [];
  handlers: Record<string, Array<(event: unknown) => void>> = {};
  classList = { add: () => undefined, remove: () => undefined, toggle: () => undefined };
  append(...items: StubElement[]): void { this.children.push(...items); }
  remove(): void { /* stub */ }
  setAttribute(): void { /* stub */ }
  addEventListener(type: string, handler: (event: unknown) => void): void { (this.handlers[type] ??= []).push(handler); }
  removeEventListener(): void { /* stub */ }
  setPointerCapture(): void { /* stub */ }
  getBoundingClientRect() { return { left: 0, top: 0, width: 873, height: 393, right: 873, bottom: 393, x: 0, y: 0 }; }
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
  innerWidth: 873,
  innerHeight: 393,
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

const touchSource = await readFile(new URL("../src/game/systems/TouchControls.ts", import.meta.url), "utf8");
await writeFile("/tmp/touch-controls-nocss.ts", touchSource.replace(/^import "\.\/touch-controls\.css";\n/m, ""));
const { TouchControls } = await import("/tmp/touch-controls-nocss.ts") as { TouchControls: new () => {
  moveInput: { strafe: number; forward: number; sprint: boolean };
  onLook: (dx: number, dy: number) => void;
  destroy: () => void;
} };

// ---------------------------------------------------------------- world
class FakeEntity {
  readonly position = new pc.Vec3();
  readonly forward = new pc.Vec3(0, 0, -1);
  camera: { fov: number } | null = { fov: GAME_CONFIG.cameraFov };
  getPosition(): pc.Vec3 { return this.position.clone(); }
  setPosition(v: pc.Vec3): void { this.position.copy(v); }
  lookAt(target: pc.Vec3): void { this.forward.sub2(target, this.position).normalize(); }
}

const DT = 1 / 60;
const player = new FakeEntity();
const cameraEntity = new FakeEntity();
const camera = new ThirdPersonCamera(
  { mouse: null, graphicsDevice: { canvas: {} } } as unknown as pc.Application,
  cameraEntity as unknown as pc.Entity,
  player as unknown as pc.Entity,
  []
);
const state = createMoveState(0);
const input: MoveInput = { forward: 0, strafe: 0, sprint: false };

function step(): { speed: number; gap: number } {
  const r = stepMovement(state, input, DT, camera.getYaw());
  const p = player.getPosition();
  player.setPosition(new pc.Vec3(p.x + r.dx, p.y, p.z + r.dz));
  camera.update(DT, r.sprintAmount);
  const cam = cameraEntity.getPosition();
  const pp = player.getPosition();
  const gap = Math.hypot(cam.x - pp.x, cam.z - pp.z);
  return { speed: r.speed, gap };
}

function run(seconds: number, collect?: (t: number, s: { speed: number; gap: number }) => void): void {
  const frames = Math.round(seconds / DT);
  for (let i = 0; i < frames; i += 1) {
    const s = step();
    collect?.(i * DT, s);
  }
}

// settle the camera on a standing body first
run(1.5);
const restGap = (() => { const cam = cameraEntity.getPosition(); const p = player.getPosition(); return Math.hypot(cam.x - p.x, cam.z - p.z); })();
console.log(`at rest: gap ${restGap.toFixed(2)} m, camera y ${cameraEntity.getPosition().y.toFixed(2)} m, boom ${camera.boomLength.toFixed(2)} m`);

// --- walk
input.forward = 1;
let peakGap = 0;
const gaps: number[] = [];
run(4, (_t, s) => { peakGap = Math.max(peakGap, s.gap); gaps.push(s.gap); });
const steadyGap = gaps.slice(-60).reduce((a, b) => a + b, 0) / 60;
const walkSpeed = MOVE_TUNING.walkSpeed;
console.log(`\nwalk ${walkSpeed} m/s for 4 s: steady gap ${steadyGap.toFixed(2)} m, peak gap ${peakGap.toFixed(2)} m, ` +
  `extra trail ${(peakGap - steadyGap).toFixed(2)} m, body height on screen ` +
  `${((2 * Math.atan(0.88 / steadyGap) * 180) / Math.PI).toFixed(1)} deg of a ${GAME_CONFIG.cameraFov} deg frame`);

// --- stop
input.forward = 0;
let stopOvershoot = 0;
let settleFrames = 0;
run(1.5, (_t, s) => { stopOvershoot = Math.max(stopOvershoot, s.gap - restGap); if (Math.abs(s.gap - restGap) > 0.05) settleFrames += 1; });
console.log(`stop from a walk: gap overshoot ${stopOvershoot.toFixed(2)} m, back within 5 cm after ${(settleFrames * DT).toFixed(2)} s`);

// --- sprint ramp
input.forward = 1;
run(1.2);
input.sprint = true;
let fovAt = 0;
let boomAt = 0;
let sprintFrames = 0;
run(1.5, (_t, s) => {
  if (s.speed < MOVE_TUNING.walkSpeed * (1 + (MOVE_TUNING.sprintMultiplier - 1)) * 0.98) sprintFrames += 1;
  fovAt = (cameraEntity as unknown as { camera?: { fov?: number } }).camera?.fov ?? fovAt;
  boomAt = camera.boomLength;
});
console.log(`sprint to ${(MOVE_TUNING.walkSpeed * MOVE_TUNING.sprintMultiplier).toFixed(2)} m/s: reached in ${(sprintFrames * DT).toFixed(2)} s, ` +
  `boom ${boomAt.toFixed(2)} m (walk boom ${GAME_CONFIG.cameraDistance.toFixed(2)}), fov at end ${fovAt || "n/a"}`);

// --- how long the body takes to come round, since movement is camera-relative and the turn is
// what the player sees of their own input on the character
input.sprint = false;
input.forward = 0;
run(0.8);
const facing0 = state.facing;
input.strafe = 1;
let turnSeconds: number | null = null;
run(1.2, (t) => {
  if (turnSeconds === null && Math.abs(((state.facing - facing0) * 180) / Math.PI) >= 89) turnSeconds = t;
});
console.log(`\nturn to face right from standing: 90 deg in ${turnSeconds === null ? "never" : turnSeconds.toFixed(2) + " s"} at ${MOVE_TUNING.turnRateWalk} rad/s`);
input.strafe = 0;

// --- analog stick: the design is a share of the walk speed, so that is what is asserted.
// A number pinned in metres per second is a snapshot of one build's walk speed; a share of the
// pace is the design and it survives every speed change.
const failures: string[] = [];
function expect(label: string, actual: number, wanted: number, tolerance: number): void {
  const ok = Math.abs(actual - wanted) <= tolerance;
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${label}: ${actual.toFixed(3)} (want ${wanted.toFixed(3)} +/- ${tolerance})`);
  if (!ok) failures.push(label);
}
{
  const R = 58;
  const speedAt = (px: number, walkSpeed: number): number => {
    const tuning = { ...MOVE_TUNING, walkSpeed };
    const st = createMoveState(0);
    let out = 0;
    for (let i = 0; i < 120; i += 1) out = stepMovement(st, { forward: px / R, strafe: 0, sprint: false }, 1 / 60, 0, tuning).speed;
    return out;
  };
  const share = (px: number, walkSpeed: number): number => speedAt(px, walkSpeed) / walkSpeed;
  const DESIGN: Array<[number, number]> = [[14, 0.21], [20, 0.33], [30, 0.52], [40, 0.70], [50, 0.87]];
  console.log(`\nstick: share of the walk speed at a given thumb travel (radius ${R} px, dead zone ${MOVE_TUNING.deadzone}, curve ${MOVE_TUNING.responseExponent})`);
  for (const [px, wanted] of DESIGN) expect(`${String(px).padStart(2)} px of travel`, share(px, MOVE_TUNING.walkSpeed), wanted, 0.02);
  expect("5 px is inside the dead zone", speedAt(5, MOVE_TUNING.walkSpeed), 0, 0.001);
  expect("full travel reaches the walk", share(R, MOVE_TUNING.walkSpeed), 1, 0.02);
  const other = 1.45;
  for (const [px] of DESIGN) expect(`${String(px).padStart(2)} px at a ${other} m/s walk`, share(px, other), share(px, MOVE_TUNING.walkSpeed), 0.01);
  console.log("\n" + [8, 14, 20, 30, 40, 50, 58].map(px =>
    `  ${String(px).padStart(2)} px  ${(share(px, MOVE_TUNING.walkSpeed) * 100).toFixed(0).padStart(3)}% of the walk   ` +
    `(${speedAt(px, MOVE_TUNING.walkSpeed).toFixed(2)} m/s at a ${MOVE_TUNING.walkSpeed} walk, ${speedAt(px, other).toFixed(2)} m/s at ${other})`).join("\n"));
}

// --- touch look at 873x393
input.forward = 0;
input.sprint = false;
run(1.0);
const touch = new TouchControls();
touch.onLook = (dx, dy) => camera.addLook(dx, dy);
const root = stubDocument.body.children[0] as StubElement | undefined;
const lookZone = root ? find(root, ".nf-touch__zone--look") : null;
if (!lookZone) throw new Error("no look zone");

function viewDeg(): number { return (Math.asin(Math.max(-1, Math.min(1, cameraEntity.forward.y))) * 180) / Math.PI; }
function yawDeg(): number { const f = cameraEntity.forward; return (Math.atan2(-f.x, -f.z) * 180) / Math.PI; }

console.log("\ntouch drag, 873x393 CSS, 20 px per step (the right half of the screen is 436 px wide):");
for (const [label, sx, sy] of [["right", 20, 0], ["up", 0, -20]] as Array<[string, number, number]>) {
  const y0 = yawDeg(), v0 = viewDeg();
  let x = 650, y = 200;
  lookZone.fire("pointerdown", { pointerId: 9, clientX: x, clientY: y, preventDefault: () => undefined, target: lookZone });
  const row: string[] = [];
  for (let i = 1; i <= 5; i += 1) {
    x += sx; y += sy;
    lookZone.fire("pointermove", { pointerId: 9, clientX: x, clientY: y, preventDefault: () => undefined, target: lookZone });
    run(10 * DT);
    row.push(`${(label === "right" ? yawDeg() - y0 : viewDeg() - v0).toFixed(1)}`);
  }
  lookZone.fire("pointerup", { pointerId: 9, clientX: x, clientY: y, preventDefault: () => undefined, target: lookZone });
  run(0.3);
  console.log(`  100 px ${label.padEnd(5)} in 20 px steps: ${row.join(", ")} deg  (total ${(label === "right" ? yawDeg() - y0 : viewDeg() - v0).toFixed(1)})`);
}
touch.destroy();

// --- the same gesture on a mouse, for the divergence check
{
  const y0 = yawDeg();
  for (let i = 1; i <= 5; i += 1) {
    camera.addLook(20 * GAME_CONFIG.cameraSensitivity, 0);
    run(10 * DT);
  }
  const per100 = yawDeg() - y0;
  console.log(`\nmouse: 100 px at ${GAME_CONFIG.cameraSensitivity} rad/px turns the view ${per100.toFixed(1)} deg ` +
    `(a full 1920 px desktop sweep is ${((per100 * 19.2)).toFixed(0)} deg; a full 436 px thumb swipe on the phone is ` +
    `${(0.0095 * 436 * 180 / Math.PI).toFixed(0)} deg)`);
}

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed: ${failures.join(", ")}`);
  process.exitCode = 1;
} else {
  console.log("\nall stick checks passed");
}
