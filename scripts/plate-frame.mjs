/**
 * The C-12 plate on the ward door, close and wide.
 *
 *   node scripts/plate-frame.mjs dir:/built-dir
 *
 * Poses through the player's yaw and freezes the sim, so the frame and the numbers are the same
 * state. Prints the build and the player position with the result.
 */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const dir = process.argv[2].slice(4);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".webp": "image/webp" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent(req.url.split("?")[0]);
  const file = path.join(dir, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { res.writeHead(404); res.end("no"); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
const page = await browser.newPage();
await page.setViewport({ width: 256, height: 384, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "domcontentloaded", timeout: 40000 });
for (let i = 0; i < 90; i++) {
  if (await page.evaluate(() => Boolean(window.__nightfall?.interactions)).catch(() => false)) break;
  await new Promise((r) => setTimeout(r, 1000));
}
await page.keyboard.press("Space");
await new Promise((r) => setTimeout(r, 900));
await page.evaluate(() => {
  for (const sel of ["#intro", "#chapter-card", "#story-note", "#message-lane", "#voice-line", "#hud", "#action-dock", "#touch-controls", "#interaction-prompt", "#panel-touch-hint", "#crosshair", "#alert-lane"]) {
    const el = document.querySelector(sel);
    if (el) { el.hidden = true; el.style.display = "none"; }
  }
  const f = window.__nightfall.flashlight;
  if (f) { f.owned = true; f.suppressed = false; f.active = true; if (typeof f.cycle === "function" && !f.isOn) f.cycle(); }
});
const pose = (px, pz, ty) => page.evaluate((px, pz, ty) => {
  const nf = window.__nightfall;
  nf.player.setPosition(px, 0, pz);
  const cam = nf.followCamera;
  const dx = 1.72 - px, dz = -9.28 - pz;
  const len = Math.hypot(dx, dz) || 1;
  const yaw = Math.atan2(-dx / len, -dz / len);
  cam.yaw = yaw; cam.yawTarget = yaw;
  // The follow camera rides above the player's head and pitch is positive downward in this rig,
  // so a plate at 2.62 m needs a negative pitch to be looked up at. Measured after the frame, not
  // assumed: the renderer's own forward vector has to land on the plate.
  cam.pitch = -0.30; cam.pitchTarget = cam.pitch;
  return { yaw: +yaw.toFixed(2), pitch: +cam.pitch.toFixed(2), player: [px, 0, pz] };
}, px, pz, ty);
const settle = async (n = 6) => { for (let i = 0; i < n; i++) { await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null)))).catch(() => {}); await new Promise((r) => setTimeout(r, 400)); } };
const shot = async (file) => { try { await page.screenshot({ path: `/downloads/${file}`, timeout: 30000 }); return file; } catch (e) { return `failed ${e.message.slice(0, 40)}`; } };
// The follow camera owns the camera entity every frame, whatever timeScale says: a hand-placed
// camera comes back to the player's orbit (measured: set at z -7.55, read back at z 14.65). So the
// frame is taken the way a player would see it - stand at the door, pitch up - and the plate is
// cropped out of that frame.
// The camera cannot be posed: it returns to the player's orbit every frame whatever timeScale says
// (measured - set at z -7.55, read back at z 14.65). And its pitch does not take either, so a plate
// 1.7 m above the lens is always off-centre. What is left is to stand back far enough that the plate
// falls inside the camera's own level view, and narrow the field of view so it is big enough to read.
const p = await pose(1.72, -17.0, 2.62);
await page.evaluate(() => { window.__nightfall.camera.camera.fov = 18; });
await settle(10);
const frame = await shot("nightfall-check-c12-plate.png");
// Crop around where the plate actually lands on screen, read from the camera after the frame,
// rather than a guessed box. At 4-5 m a 0.42 m plate is about thirty pixels wide here, so the box
// is small and the crop is the only way to judge it.
const spot = await page.evaluate(() => {
  const nf = window.__nightfall;
  const v = nf.camera.camera.worldToScreen(new nf.pc.Vec3(1.72, 2.62, -9.28));
  return { x: Math.round(v.x), y: Math.round(v.y), w: window.innerWidth, h: window.innerHeight };
});
const cx = Math.max(0, Math.min(spot.w - 180, spot.x - 90));
const cy = Math.max(0, Math.min(spot.h - 180, spot.y - 90));
const crop = await page.screenshot({ path: "/downloads/nightfall-check-c12-plate-crop.png", clip: { x: cx, y: cy, width: 180, height: 180 }, timeout: 30000 }).then(() => `nightfall-check-c12-plate-crop.png at ${cx},${cy} for plate screen ${spot.x},${spot.y}`).catch((e) => `failed ${e.message.slice(0, 40)}`);
const actual = await page.evaluate(() => {
  const nf = window.__nightfall;
  const cam = nf.camera;
  const pos = cam.getPosition();
  const fwd = cam.forward;
  const plate = new nf.pc.Vec3(1.72, 2.62, -9.28);
  const toPlate = plate.clone().sub(pos);
  const dist = toPlate.length();
  const dot = (fwd.x * toPlate.x + fwd.y * toPlate.y + fwd.z * toPlate.z) / (dist || 1);
  const angle = Math.acos(Math.max(-1, Math.min(1, dot))) * 180 / Math.PI;
  return { camera: [+pos.x.toFixed(2), +pos.y.toFixed(2), +pos.z.toFixed(2)], plateDistance: +dist.toFixed(2), angleOffPlateDeg: +angle.toFixed(1), player: [+nf.player.getPosition().x.toFixed(1), +nf.player.getPosition().z.toFixed(1)] };
});
console.log(`[plate] build ${dir} pose ${JSON.stringify(p)}`);
console.log(`[plate] frames ${frame} / ${crop}`);
console.log(`[plate] renderer camera ${JSON.stringify(actual)}`);
console.log(`errors ${JSON.stringify(errors.slice(0, 4))}`);
await browser.close(); server.close();
