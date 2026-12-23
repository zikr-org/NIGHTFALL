/**
 * Why the shutter beat reads as a MISS, and can the leaf be reopened.
 *
 *   node scripts/shutter-probe.mjs dir:/built-dir
 *
 * Poses the player in the garage, aims at the shutter leaf the way a player would, and records
 * what the interaction system selects, the leaf's own enabled state, the collider box and the
 * pickup's prompt, before and after pressing. Then it presses again to reopen. It also writes two
 * frames: the garage with the shutter open, and with it drawn.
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
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "domcontentloaded", timeout: 40000 });
for (let i = 0; i < 90; i++) {
  if (await page.evaluate(() => Boolean(window.__nightfall?.interactions)).catch(() => false)) break;
  await new Promise((r) => setTimeout(r, 1000));
}
const settle = async (frames = 6) => {
  for (let i = 0; i < frames; i++) { await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null)))).catch(() => {}); await new Promise((r) => setTimeout(r, 250)); }
};
const read = () => page.evaluate(() => {
  const nf = window.__nightfall;
  const leaf = nf.level?.garageShutter ?? nf.app.root.findByName("Garage_ShutterLeaf");
  const c = nf.level?.garageShutterCollider;
  const target = nf.interactions?.pickups?.find((p) => p.id === "garage-shutter");
  return {
    leaf: leaf ? (leaf.enabled ? "drawn" : "up") : "?",
    box: c ? [c.min.x, c.min.y, c.min.z, c.max.x, c.max.y, c.max.z].map((n) => Number(n.toFixed(2))).join(",") : "?",
    prompt: target?.prompt ?? "",
    selected: nf.interactions?.currentPickup?.id ?? "(none)",
    playerNoiseMasked: nf.soundscape?.windMasking ?? null
  };
});
const pose = (cam, look) => page.evaluate((cam, look) => {
  const nf = window.__nightfall;
  nf.player.setPosition(cam[0], cam[1] - 1.6, cam[2]);
  nf.camera.setPosition(cam[0], cam[1], cam[2]);
  nf.camera.lookAt(new nf.pc.Vec3(look[0], look[1], look[2]));
}, cam, look);
const press = () => page.evaluate(() => {
  const nf = window.__nightfall;
  const target = nf.interactions?.pickups?.find((p) => p.id === "garage-shutter");
  if (!target) return "no target";
  const p = target.entity.getPosition();
  nf.player.setPosition(p.x + 1.6, p.y - 1.4, p.z);
  nf.camera.setPosition(p.x + 1.6, p.y + 0.2, p.z);
  nf.camera.lookAt(p);
  nf.interactions.currentPickup = null;
  nf.interactions.pendingInteraction = false;
  nf.interactions.update();
  const selected = nf.interactions.currentPickup?.id ?? "(none)";
  if (selected !== "garage-shutter") return `not selectable (selected ${selected})`;
  nf.interactions.pendingInteraction = true;
  nf.interactions.update();
  return "pressed";
});

console.log(`[shutter] at boot ${JSON.stringify(await read())}`);
await pose([-12.6, 1.75, -19.6], [-3.0, 1.0, -24.4]);
await settle(8);
await page.screenshot({ path: "/downloads/nightfall-garage-shutter-open.png" });
console.log(`[shutter] garage frame written (shutter up)`);

const first = await press();
await settle(6);
console.log(`[shutter] press 1: ${first} -> ${JSON.stringify(await read())}`);
await pose([-12.6, 1.75, -19.6], [-3.0, 1.0, -24.4]);
await settle(8);
await page.screenshot({ path: "/downloads/nightfall-garage-shutter-drawn.png" });

const second = await press();
await settle(6);
console.log(`[shutter] press 2: ${second} -> ${JSON.stringify(await read())}`);

// Can it be selected at all from the corridor side, where a player walking in would be?
const fromCorridor = await page.evaluate(() => {
  const nf = window.__nightfall;
  const target = nf.interactions?.pickups?.find((p) => p.id === "garage-shutter");
  const p = target.entity.getPosition();
  nf.player.setPosition(-1.2, p.y - 1.4, p.z);
  nf.camera.setPosition(-1.2, p.y + 0.2, p.z);
  nf.camera.lookAt(p);
  nf.interactions.currentPickup = null;
  nf.interactions.pendingInteraction = false;
  nf.interactions.update();
  return nf.interactions.currentPickup?.id ?? "(none)";
});
console.log(`[shutter] selectable from the corridor side: ${fromCorridor}`);
console.log(`[shutter] page errors: ${JSON.stringify(errors.slice(0, 5))}`);
await browser.close(); server.close();
