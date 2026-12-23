/**
 * The C-12 plate, close, through the harness camera hold.
 *
 *   node scripts/plate-frame.mjs dir:/built-dir
 *
 * nf.capture.hold() stops the follow camera writing before it places the camera, so the pose
 * survives to the render. The pose is read back AFTER the frame - position, forward vector,
 * distance and angle off the plate - and printed with the frame, because the failure this replaces
 * was four frames in which those numbers were never compared to the picture.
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
await page.setViewport({ width: 320, height: 480, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "domcontentloaded", timeout: 40000 });
for (let i = 0; i < 90; i++) {
  if (await page.evaluate(() => Boolean(window.__nightfall?.capture)).catch(() => false)) break;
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
const settle = async (n = 5) => { for (let i = 0; i < n; i++) { await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null)))).catch(() => {}); await new Promise((r) => setTimeout(r, 350)); } };
const shot = async (file, clip) => { try { await page.screenshot({ path: `/downloads/${file}`, ...(clip ? { clip } : {}), timeout: 30000 }); return file; } catch (e) { return `failed ${e.message.slice(0, 40)}`; } };

const PLATE = [8.5, 1.45, 1.0];
// Oblique rather than head-on: the head-on pose put something large and dark across the plate.
const held = await page.evaluate((p) => window.__nightfall.capture.hold(p[0] - 1.9, p[1] + 0.05, p[2], p[0], p[1], p[2]), PLATE);
await settle(6);
const preRead = await page.evaluate((p) => window.__nightfall.capture.read(p[0], p[1], p[2]), PLATE).catch((e) => ({ error: e.message.slice(0, 40) }));
console.log(`[plate] camera before the frame ${JSON.stringify(preRead)}`);
const frame = await shot("nightfall-check-c12-panel-close.png");
const read = await page.evaluate((p) => window.__nightfall.capture.read(p[0], p[1], p[2]), PLATE);
const spot = await page.evaluate((p) => { const nf = window.__nightfall; const v = nf.camera.camera.worldToScreen(new nf.pc.Vec3(p[0], p[1], p[2])); return { x: Math.round(v.x), y: Math.round(v.y) }; }, PLATE);
const cx = Math.max(0, Math.min(320 - 160, spot.x - 80)), cy = Math.max(0, Math.min(480 - 160, spot.y - 80));
const crop = await shot("nightfall-check-c12-panel-close-crop.png", { x: cx, y: cy, width: 160, height: 160 });
console.log(`[plate] build ${dir} held ${JSON.stringify(held)}`);
console.log(`[plate] frame ${frame} | crop ${crop} around screen ${spot.x},${spot.y}`);
console.log(`[plate] renderer camera after the frame ${JSON.stringify(read)}`);
await page.evaluate(() => window.__nightfall.capture.release());
await settle(2);
console.log(`[plate] released: ${JSON.stringify(await page.evaluate(() => window.__nightfall.capture.read(0, 0, 0)))}`);
console.log(`errors ${JSON.stringify(errors.slice(0, 4))}`);
await browser.close(); server.close();
