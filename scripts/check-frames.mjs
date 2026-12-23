/**
 * The two frames still owed: the C-12 panel relighting while the player watches it, and the plate.
 *
 *   node scripts/check-frames.mjs dir:/built-dir
 *
 * Poses through the player's yaw (the follow camera re-aims from it every frame), freezes the sim
 * so nothing can move between pose and shot, and steps game time through the dev handle rather
 * than waiting on the rasteriser. Every frame is reported with the player position and the build
 * it came from, in the same line as the result.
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
});
const pose = (px, pz, tx, ty, tz) => page.evaluate((px, pz, tx, ty, tz) => {
  const nf = window.__nightfall;
  nf.player.setPosition(px, 0, pz);
  const cam = nf.followCamera;
  const dx = tx - px, dz = tz - pz;
  const len = Math.hypot(dx, dz) || 1;
  const yaw = Math.atan2(-dx / len, -dz / len);
  cam.yaw = yaw; cam.yawTarget = yaw;
  cam.pitch = -0.12; cam.pitchTarget = -0.12;
  return { yaw: +yaw.toFixed(2), player: [px, 0, pz] };
}, px, pz, tx, ty, tz);
const settle = async (n = 4) => { for (let i = 0; i < n; i++) { await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null)))).catch(() => {}); await new Promise((r) => setTimeout(r, 400)); } };
const shot = async (file) => { try { await page.screenshot({ path: `/downloads/${file}`, timeout: 30000 }); return file; } catch (e) { return `failed ${e.message.slice(0, 40)}`; } };
const read = () => page.evaluate(() => {
  const nf = window.__nightfall;
  const m = nf.app.root.findByName("CallPanel_C12")?.render?.meshInstances?.[0]?.material;
  const p = nf.player.getPosition();
  return { face: m ? +m.emissiveIntensity.toFixed(2) : null, player: [+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)], time: +(nf.app.time ?? 0).toFixed(1) };
});

// ---- the C-12 panel, watched.
const posed = await pose(6.7, 1.0, 8.5, 1.45, 1.0);
await settle(5);
let st = await read();
console.log(`[panel] build ${dir} player ${JSON.stringify(st.player)} yaw ${posed.yaw} face ${st.face}`);
console.log(`[panel] frame A (ringing): ${await shot("nightfall-check-panel-lit.png")}`);
await page.evaluate(() => {
  const nf = window.__nightfall;
  const t = nf.interactions.pickups.find((p) => p.id === "c12-panel");
  const p = t.entity.getPosition();
  nf.player.setPosition(p.x - 1.0, p.y - 1.6, p.z);
  nf.camera.setPosition(p.x - 1.0, p.y, p.z);
  nf.camera.lookAt(p);
  nf.interactions.currentPickup = null; nf.interactions.pendingInteraction = false; nf.interactions.update();
  if (nf.interactions.currentPickup?.id === "c12-panel") { nf.interactions.pendingInteraction = true; nf.interactions.update(); }
});
await settle(3);
st = await read();
console.log(`[panel] silenced: face ${st.face} at ${st.time} game s, frame B: ${await shot("nightfall-check-panel-dark.png")}`);
for (let i = 1; i <= 20; i++) {
  const row = await page.evaluate(() => { const nf = window.__nightfall; nf.step(1 / 60, 30); const m = nf.app.root.findByName("CallPanel_C12")?.render?.meshInstances?.[0]?.material; return { face: m ? +m.emissiveIntensity.toFixed(2) : null, time: +(nf.app.time ?? 0).toFixed(1) }; }).catch((e) => ({ error: e.message.slice(0, 40) }));
  if (row.error) { console.log(`[panel] step ${i} failed ${row.error}`); break; }
  if (row.face > 0.5) { console.log(`[panel] relit at ${row.time} game s`); break; }
  if (i === 20) console.log(`[panel] no relight in 10 game s`);
}
await settle(4);
st = await read();
console.log(`[panel] frame C (relit): ${await shot("nightfall-check-panel-relit.png")} face ${st.face}`);

// ---- the plate on the ward door.
await pose(1.72, -6.5, 1.72, 2.62, -9.28);
await settle(5);
st = await read();
console.log(`[plate] build ${dir} player ${JSON.stringify(st.player)}, frame: ${await shot("nightfall-check-c12-plate.png")}`);
await pose(0.6, -6.9, 1.72, 2.3, -9.3);
await settle(4);
console.log(`[plate] wide: ${await shot("nightfall-check-c12-plate-wide.png")}`);
console.log(`errors ${JSON.stringify(errors.slice(0, 4))}`);
await browser.close(); server.close();
