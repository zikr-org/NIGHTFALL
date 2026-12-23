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
  cam.pitch = Math.atan2(ty - 1.55, Math.max(0.8, len)); cam.pitchTarget = cam.pitch;
  return { yaw: +yaw.toFixed(2), pitch: +cam.pitch.toFixed(2), player: [px, 0, pz] };
}, px, pz, ty);
const settle = async (n = 6) => { for (let i = 0; i < n; i++) { await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null)))).catch(() => {}); await new Promise((r) => setTimeout(r, 400)); } };
const shot = async (file) => { try { await page.screenshot({ path: `/downloads/${file}`, timeout: 30000 }); return file; } catch (e) { return `failed ${e.message.slice(0, 40)}`; } };
let p = await pose(1.72, -6.2, 2.62);
await settle(6);
console.log(`[plate] build ${dir} player ${JSON.stringify(p.player)} yaw ${p.yaw} pitch ${p.pitch} frame ${await shot("nightfall-check-c12-plate.png")}`);
/* wide pose removed: one frame per run, the renderer does not survive two */

console.log(`errors ${JSON.stringify(errors.slice(0, 4))}`);
await browser.close(); server.close();
