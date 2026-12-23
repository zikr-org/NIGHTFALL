/**
 * The garage frame, posed through the player, not the camera.
 *
 *   node scripts/garage-frame2.mjs dir:/built-dir [yaw] [pitch]
 *
 * ThirdPersonCamera recomputes the camera from the player's yaw and pitch every update, so any
 * camera entity that is posed by hand is overwritten before the render. This sets the player and
 * the camera's own yaw and pitch, waits for the frames to settle, takes the shot, and only then
 * reads where the shutter, the car, the columns and the fighter landed - from the same state the
 * frame was taken in.
 */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const dir = process.argv[2].slice(4);
const yawArg = Number(process.argv[3] ?? -Math.PI / 2);
const pitchArg = Number(process.argv[4] ?? -0.12);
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
  if (await page.evaluate(() => Boolean(window.__nightfall?.interactions)).catch(() => false)) break;
  await new Promise((r) => setTimeout(r, 1000));
}
await page.keyboard.press("Space");
await new Promise((r) => setTimeout(r, 800));
await page.evaluate(() => {
  for (const sel of ["#intro", "#chapter-card", "#story-note", "#message-lane", "#voice-line", "#hud", "#action-dock", "#touch-controls", "#interaction-prompt", "#panel-touch-hint", "#crosshair"]) {
    const el = document.querySelector(sel);
    if (el) { el.hidden = true; el.style.display = "none"; }
  }
});
// Torch in hand: the garage has one fitting and it is not enough to read a room by.
const torch = await page.evaluate(() => {
  const f = window.__nightfall.flashlight;
  if (!f) return "no flashlight";
  f.owned = true; f.suppressed = false; f.active = true;
  if (typeof f.cycle === "function" && !f.isOn) f.cycle();
  return { on: f.isOn, owned: f.hasFlashlight, battery: f.batteryPercent };
});
console.log(`[garage] torch ${JSON.stringify(torch)}`);
const placed = await page.evaluate((targetX, targetZ) => {
  const nf = window.__nightfall;
  const cam = nf.followCamera;
  const px = -10.6, pz = -20.6;
  nf.player.setPosition(px, -3.05, pz);
  // The camera sits behind the player and looks at him, so its view direction is -(sin yaw, cos yaw).
  // To look at a target, solve that rather than guessing an angle.
  const dx = targetX - px, dz = targetZ - pz;
  const len = Math.hypot(dx, dz) || 1;
  const yaw = Math.atan2(-dx / len, -dz / len);
  cam.yaw = yaw; cam.yawTarget = yaw;
  cam.pitch = -0.10; cam.pitchTarget = -0.10;
  return { yaw: +yaw.toFixed(2), player: [px, pz] };
}, -2.2, -24.9);
console.log(`[garage] placed ${JSON.stringify(placed)}`);
const settle = async (n) => { for (let i = 0; i < n; i++) { await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null)))).catch(() => {}); await new Promise((r) => setTimeout(r, 400)); } };
await settle(8);
// Freeze the simulation so nothing can re-aim the camera between the pose and the shot. Rendering
// continues; only update() stops.
const frozen = await page.evaluate(() => { const nf = window.__nightfall; nf.app.timeScale = 0; return nf.app.timeScale; });
console.log(`[garage] timeScale ${frozen}`);
console.log(`[garage] frame: ${await (async () => { try { await page.screenshot({ path: "/downloads/nightfall-garage-frame.png", timeout: 30000 }); return "nightfall-garage-frame.png"; } catch (e) { return `failed ${e.message.slice(0, 50)}`; } })()}`);
const after = await page.evaluate(() => {
  const nf = window.__nightfall;
  const cam = nf.followCamera;
  const camera = nf.camera;
  const project = (v) => { const s = camera.camera.worldToScreen(v); return { x: Math.round(s.x), y: Math.round(s.y), on: s.z > 0 && s.x >= 0 && s.x <= 320 && s.y >= 0 && s.y <= 480 }; };
  const at = (name) => { const e = nf.app.root.findByName(name); const p = e?.getPosition(); return p ? project(p) : null; };
  const fighter = (() => { let f = null; nf.app.root.forEach((e) => { if (!f && e.name === "Monster_zombie") { const p = e.getPosition(); f = { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) }; } }); return f; })();
  const player = nf.player.getPosition();
  return {
    yaw: +cam.yaw.toFixed(2), pitch: +cam.pitch.toFixed(2),
    camera: (() => { const p = camera.getPosition(); return { x: +p.x.toFixed(1), y: +p.y.toFixed(1), z: +p.z.toFixed(1) }; })(),
    player: { x: +player.x.toFixed(1), y: +player.y.toFixed(1), z: +player.z.toFixed(1) },
    shutter: at("Garage_ShutterLeaf"), car: at("Garage_Car_Body"), columnNear: at("Garage_Column_1"), columnFar: at("Garage_Column_0"),
    fighter, fighterOnScreen: fighter ? project(new nf.pc.Vec3(fighter.x, fighter.y + 1.0, fighter.z)) : null,
    fighterToPlayer: fighter ? +Math.hypot(fighter.x - player.x, fighter.z - player.z).toFixed(1) : null,
    fighterToShutter: fighter ? +Math.hypot(fighter.x + 2.2, fighter.z + 24.9).toFixed(1) : null,
    fighterState: nf.monsters?.stateOf?.("zombie") ?? nf.monsterDirector?.stateOf?.("zombie") ?? "?"
  };
});
console.log(JSON.stringify(after, null, 1));
console.log(`errors ${JSON.stringify(errors.slice(0, 4))}`);
await browser.close(); server.close();
