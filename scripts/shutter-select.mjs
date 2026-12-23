/**
 * Is the shutter pickup selectable, and does the leaf's enabled state decide it?
 *
 *   node scripts/shutter-select.mjs dir:/built-dir
 *
 * A pickup whose entity is disabled cannot be hit by the interaction raycast, so the beat is dead
 * for a player as well as for an audit. This reads the leaf by name, tries the selection with it
 * as it ships, then with it forced on, then presses and reads the result both ways.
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
const out = await page.evaluate(() => {
  const nf = window.__nightfall;
  const leaf = nf.app.root.findByName("Garage_ShutterLeaf");
  const t = nf.interactions?.pickups?.find((p) => p.id === "garage-shutter");
  const p = t.entity.getPosition();
  const trySelect = (dist) => {
    nf.player.setPosition(p.x + dist, p.y - 1.4, p.z);
    nf.camera.setPosition(p.x + dist, p.y + 0.1, p.z);
    nf.camera.lookAt(p);
    nf.interactions.currentPickup = null;
    nf.interactions.pendingInteraction = false;
    nf.interactions.update();
    return nf.interactions.currentPickup?.id ?? "(none)";
  };
  const before = { leafEnabled: leaf?.enabled ?? "?", radius: t?.radius, prompt: t?.prompt, dist12: trySelect(1.2), dist08: trySelect(0.8) };
  // Now the same with the leaf forced on, which is the state a drawn shutter would be in.
  if (leaf) leaf.enabled = true;
  const forced = { dist12: trySelect(1.2), dist08: trySelect(0.8) };
  nf.interactions.pendingInteraction = true;
  nf.interactions.update();
  const after = { prompt: t?.prompt, leafEnabled: leaf?.enabled ?? "?" };
  // And once more, to see the reopen.
  const second = trySelect(1.2);
  if (second === "garage-shutter") { nf.interactions.pendingInteraction = true; nf.interactions.update(); }
  return { before, forced, after, second, promptAfterSecond: t?.prompt, leafAfterSecond: leaf?.enabled ?? "?" };
});
console.log(JSON.stringify(out, null, 1));
console.log(`errors ${JSON.stringify(errors.slice(0, 4))}`);
await browser.close(); server.close();
