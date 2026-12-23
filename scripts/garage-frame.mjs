/**
 * The garage frame: shutter, car, columns, and where the fighter stands.
 *
 *   node scripts/garage-frame.mjs dir:/built-dir
 *
 * The garage is unlit, so the frame is only worth taking with the torch in hand: it drives the
 * flashlight pickup first, then poses. It also prints every entity in the garage box and the
 * fighter's position, because "is there a route out that does not go through it" is a question
 * about geometry, not about the picture.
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
await new Promise((r) => setTimeout(r, 1200));
const drove = await page.evaluate(() => {
  const nf = window.__nightfall;
  const t = nf.interactions?.pickups?.find((p) => p.id === "flashlight");
  if (!t) return "no flashlight pickup";
  const p = t.entity.getPosition();
  nf.player.setPosition(p.x, p.y - 1.4, p.z + 1.0);
  nf.camera.setPosition(p.x, p.y + 0.1, p.z + 1.0);
  nf.camera.lookAt(p);
  nf.interactions.currentPickup = null;
  nf.interactions.pendingInteraction = false;
  nf.interactions.update();
  const sel = nf.interactions.currentPickup?.id ?? "(none)";
  if (sel !== "flashlight") return `not selectable (${sel})`;
  nf.interactions.pendingInteraction = true;
  nf.interactions.update();
  return "took the flashlight";
});
console.log(`[garage] ${drove}`);
await page.keyboard.press("f");
await new Promise((r) => setTimeout(r, 600));
const lit = await page.evaluate(() => window.__nightfall.flashlight?.isOn ?? "?");
console.log(`[garage] torch on: ${lit}`);
const pose = (cam, look) => page.evaluate((cam, look) => {
  const nf = window.__nightfall;
  nf.player.setPosition(cam[0], cam[1] - 1.6, cam[2]);
  nf.camera.setPosition(cam[0], cam[1], cam[2]);
  nf.camera.lookAt(new nf.pc.Vec3(look[0], look[1], look[2]));
}, cam, look);
const settle = async (n) => { for (let i = 0; i < n; i++) { await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null)))).catch(() => {}); await new Promise((r) => setTimeout(r, 400)); } };
await pose([-13.2, 1.75, -18.8], [-3.2, 1.0, -24.6]);
await settle(6);
await page.screenshot({ path: "/downloads/nightfall-garage-frame.png" });
await pose([-6.0, 1.7, -19.4], [-2.4, 1.2, -24.9]);
await settle(6);
await page.screenshot({ path: "/downloads/nightfall-garage-shutter-frame.png" });
const scene = await page.evaluate(() => {
  const nf = window.__nightfall;
  const inBox = [];
  nf.app.root.forEach((e) => {
    const p = e.getPosition?.();
    if (!p) return;
    if (p.x >= -14.4 && p.x <= -1.9 && p.z >= -27.2 && p.z <= -17.8 && p.y > -4.2 && p.y < 0.6) inBox.push(`${e.name}@${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}`);
  });
  const player = nf.player.getPosition();
  return { count: inBox.length, names: inBox.slice(0, 60), player: `${player.x.toFixed(1)},${player.y.toFixed(1)},${player.z.toFixed(1)}` };
});
console.log(`[garage] ${scene.count} entities in the garage box:`);
console.log(scene.names.join("\n"));
console.log(`errors ${JSON.stringify(errors.slice(0, 4))}`);
await browser.close(); server.close();
