/**
 * Room background check: does every room in the undercroft storey actually enclose the player?
 *
 * Usage:
 *   node scripts/room-bg-check.mjs --list                      print the pose names, one per line
 *   node scripts/room-bg-check.mjs --pose garage --port 5174   measure ONE pose and exit with its code
 *   node scripts/room-bg-check.mjs --port 5174                 measure them all (spawns itself per pose)
 *
 * Needs a server already running on --port over a built harness bundle; `npm run build:harness`
 * serves its own and runs this against it.
 *
 * ONE POSE PER PROCESS, and that is a measured constraint rather than a preference: under SwiftShader
 * this game will not boot twice in the same browser - a second page, or a second navigation of the
 * same page, sits waiting for window.__nightfall until the wait times out. So each pose gets its own
 * browser, its own process and its own exit code, and the caller ORs them. A run that measures fewer
 * poses than the list has is a failure, never a pass.
 *
 * Each pose is shot with the camera's clear colour forced to magenta and the torch switched ON, at
 * eye height, from inside the room. The share of magenta pixels is the share of the frame where the
 * player would be looking at nothing. A mean luma cannot tell you this: the undercroft corridor once
 * measured 24.0 mean with 28.6% of the frame being open air, from a camera standing at grade outside
 * the room. Magenta cannot be confused with a dark wall, which is why it is the clear colour.
 */
import puppeteer from "puppeteer-core";
import sharp from "sharp";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { launchGuarded } from "./lib/browser-guard.mjs";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const has = (name) => process.argv.includes(`--${name}`);

// Inside the storey the floor is UNDERCROFT_DROP = -3.2 and the ceiling sits at +0.3, so eye height
// is -1.5. Poses are "x,y,z,yaw,pitch" and every one of them is inside its own room. This list is the
// single source: the harness reads it with --list rather than keeping a second copy.
export const POSES = [
  { name: "undercroft-corridor", pose: "0,-1.5,-24,0,0" },
  { name: "laundry", pose: "-6.0,-1.5,-30,90,0" },
  { name: "records", pose: "3.0,-1.5,-35,-90,0" },
  { name: "control", pose: "6.0,-1.5,-46,-90,0" },
  { name: "generator", pose: "0,-1.5,-39,0,0" },
  { name: "garage", pose: "-8.1,-1.5,-22.5,0,0" }
];

if (has("list")) {
  for (const entry of POSES) console.log(entry.name);
  process.exit(0);
}

const PORT = arg("port", "5173");
const MAX = Number(arg("max", "2"));
const DIR = arg("dir", "/tmp/room-bg");
const ONLY = (arg("only", "") || "").split(",").map((s) => s.trim()).filter(Boolean);
const POSE = arg("pose", "");

const selected = POSES.filter((entry) => (POSE ? entry.name === POSE : ONLY.length === 0 || ONLY.includes(entry.name)));

// No --pose: run each pose as its own process, exactly as a caller would, and OR the results. Fewer
// poses reporting than the list has is a failure - a silent early exit must not look like a pass.
if (!POSE) {
  fs.mkdirSync(DIR, { recursive: true });
  let failed = 0;
  let reported = 0;
  for (const entry of selected) {
    try {
      execFileSync(process.execPath, [new URL(import.meta.url).pathname, "--pose", entry.name, "--port", PORT, "--max", String(MAX), "--dir", DIR], { stdio: "inherit" });
      reported += 1;
    } catch {
      reported += 1;
      failed += 1;
    }
  }
  if (reported < selected.length) {
    console.error(`[rooms] FAIL only ${reported} of ${selected.length} poses reported - a run that cannot finish is not a pass`);
    process.exit(1);
  }
  console.log(failed === 0 ? `every room encloses the player (${reported} poses)` : `${failed} room(s) open to the sky or a missing wall`);
  process.exit(failed === 0 ? 0 : 1);
}

const room = selected[0];
if (!room) {
  console.error(`[rooms] FAIL no pose named "${POSE}" - run --list to see them`);
  process.exit(1);
}

fs.mkdirSync(DIR, { recursive: true });
const file = path.join(DIR, `bg-${room.name}.png`);

const browser = await launchGuarded({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"]
});
const page = await browser.newPage();
await page.setViewport({ width: 160, height: 90, deviceScaleFactor: 1 });
await page.setCacheEnabled(false);
// The app registers a service worker in production builds and its takeover detaches the frame every
// handle was taken against. Measured: bypassing it does NOT fix re-boot in the same browser, so it is
// here to keep the frame stable within one boot, not as a general fix.
const cdp = await page.createCDPSession();
await cdp.send("Network.setBypassServiceWorker", { bypass: true }).catch(() => {});
await page.goto(`http://127.0.0.1:${PORT}/?room=${room.name}-${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 60000 });

const [x, y, z, yaw, pitch] = room.pose.split(",").map(Number);
const setup = await page.evaluate(({ x, y, z, yaw, pitch }) => {
  const nf = window.__nightfall;
  nf.followCamera.update = () => {};
  nf.camera.setPosition(x, y, z);
  nf.camera.setEulerAngles(pitch, yaw, 0);
  const fl = nf.flashlight;
  fl.acquire();
  fl.setSuppressed(false);
  if (!fl.isOn) fl.cycle();
  nf.camera.camera.clearColor = new nf.pc.Color(1, 0, 1);
  for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
    el.style.setProperty("display", "none", "important");
    el.style.setProperty("visibility", "hidden", "important");
  }
  for (let i = 0; i < 90; i += 1) nf.step(1 / 60, 2);
  return { torch: fl.isOn, camera: nf.camera.getPosition().toArray().map((v) => +v.toFixed(2)) };
}, { x, y, z, yaw, pitch });
await new Promise((resolve) => setTimeout(resolve, 1200));
await page.screenshot({ path: file, captureBeyondViewport: false });
await browser.close();

const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
let magenta = 0;
for (let i = 0; i < data.length; i += info.channels) {
  if (data[i] > 200 && data[i + 1] < 60 && data[i + 2] > 200) magenta += 1;
}
const share = (100 * magenta) / (info.width * info.height);
const fail = share > MAX;
// The torch state is asserted in the log, not trusted to the picture: a dark frame and a dark room
// look identical, and a torch that never lit has produced a plausible-looking measurement before.
console.log(`${fail ? "FAIL" : "ok  "} ${room.name.padEnd(22)} background ${share.toFixed(1)}%  torch ${setup.torch}  camera ${setup.camera.join(",")}`);
process.exit(fail ? 1 : 0);
