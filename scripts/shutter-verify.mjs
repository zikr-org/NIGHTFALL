/**
 * Does a player close the shutter and open it again, on this build?
 *
 *   node scripts/shutter-verify.mjs dir:/built-dir
 *
 * The patch applying and the gates passing is not the fix working. This drives the pickup with
 * nothing forced: the leaf as it ships, the player at 1.2 m and 0.8 m, and it reads the prompt,
 * the leaf and the closed collider box after each press.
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
await page.setViewport({ width: 96, height: 144, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "domcontentloaded", timeout: 40000 });
for (let i = 0; i < 90; i++) {
  if (await page.evaluate(() => Boolean(window.__nightfall?.interactions)).catch(() => false)) break;
  await new Promise((r) => setTimeout(r, 1000));
}
await page.keyboard.press("Space");
const out = await page.evaluate(async () => {
  const nf = window.__nightfall;
  const t = nf.interactions?.pickups?.find((p) => p.id === "garage-shutter");
  const leaf = nf.app.root.findByName("Garage_ShutterLeaf");
  const c = nf.level?.garageShutterCollider ?? null;
  const box = () => (c ? `y ${c.min.y.toFixed(2)}..${c.max.y.toFixed(2)} x ${c.min.x.toFixed(2)}..${c.max.x.toFixed(2)}` : "no collider handle");
  const aim = (dist, lift = 0.4) => {
    const p = leaf.getPosition();
    nf.player.setPosition(p.x + dist, p.y - 1.6 + lift, p.z);
    nf.camera.setPosition(p.x + dist, p.y + lift, p.z);
    nf.camera.lookAt(p);
    nf.interactions.currentPickup = null;
    nf.interactions.pendingInteraction = false;
    nf.interactions.update();
    return nf.interactions.currentPickup?.id ?? "(none)";
  };
  const press = (dist) => {
    const sel = aim(dist);
    if (sel !== "garage-shutter") return { selected: sel, pressed: false };
    nf.interactions.pendingInteraction = true;
    nf.interactions.update();
    return { selected: sel, pressed: true };
  };
  const state = () => ({ leaf: leaf.enabled ? "enabled" : "DISABLED", prompt: t.prompt, box: box() });
  const log = [];
  log.push({ step: "as shipped", ...state(), at12: aim(1.2) });
  log.push({ step: "close", ...press(1.2), after: state() });
  log.push({ step: "reopen", ...press(1.2), after: state() });
  log.push({ step: "close again at 0.8", ...press(0.8), after: state() });
  log.push({ step: "reopen again at 0.8", ...press(0.8), after: state() });
  return log;
});
for (const row of out) console.log(JSON.stringify(row));
console.log(`errors ${JSON.stringify(errors.slice(0, 4))}`);
await browser.close(); server.close();
