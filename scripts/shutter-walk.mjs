/**
 * The half of the shutter fix that matters: is the doorway actually blocked when it is shut.
 *
 *   node scripts/shutter-walk.mjs dir:/built-dir
 *
 * Reads the collider boxes off the controller (the level object is not on the debug handle), shuts
 * the shutter through the pickup, samples the doorway at both edges and the middle at foot and
 * chest height, then opens it and samples again. A point inside a collider box is a point the
 * player cannot stand in, which is what "stopped" means for a doorway.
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
  const t = nf.interactions.pickups.find((p) => p.id === "garage-shutter");
  const leaf = nf.app.root.findByName("Garage_ShutterLeaf");
  const boxes = nf.controller.colliders.map((c, i) => ({ i, min: c.min.clone(), max: c.max.clone() }));
  // The shutter's own box is the one that moves when the shutter does; find it by identity over a
  // toggle rather than by guessing its numbers.
  const snapshotBoxes = () => boxes.map((b) => `${b.min.x},${b.min.y},${b.min.z},${b.max.x},${b.max.y},${b.max.z}`);
  const before = snapshotBoxes();
  const press = () => {
    const p = leaf.getPosition();
    nf.player.setPosition(p.x + 1.2, p.y - 1.6, p.z);
    nf.camera.setPosition(p.x + 1.2, p.y + 0.3, p.z);
    nf.camera.lookAt(p);
    nf.interactions.currentPickup = null; nf.interactions.pendingInteraction = false; nf.interactions.update();
    if (nf.interactions.currentPickup?.id !== "garage-shutter") return `not selectable (${nf.interactions.currentPickup?.id ?? "none"})`;
    nf.interactions.pendingInteraction = true; nf.interactions.update();
    return "pressed";
  };
  const moved = () => nf.controller.colliders.map((c, i) => ({ i, min: c.min.clone(), max: c.max.clone() }))
    .filter((b, i) => `${b.min.x},${b.min.y},${b.min.z},${b.max.x},${b.max.y},${b.max.z}` !== before[i]);
  const leafPos0 = leaf.getPosition();
  const sampleOpen = () => {
    const hits = [];
    for (const z of [-23.5, -24.9, -26.4]) for (const y of [-3.0, -1.9]) {
      const idx = nf.controller.colliders.findIndex((c) => leafPos0.x >= c.min.x && leafPos0.x <= c.max.x && y >= c.min.y && y <= c.max.y && z >= c.min.z && z <= c.max.z);
      hits.push({ z, y, by: idx });
    }
    return hits;
  };
  const baseline = sampleOpen();
  const p1 = press();
  const changed = moved();
  const box = changed[0] ?? null;
  const inside = (x, y, z) => nf.controller.colliders.some((c) => x >= c.min.x && x <= c.max.x && y >= c.min.y && y <= c.max.y && z >= c.min.z && z <= c.max.z);
  const leafPos = leaf.getPosition();
  const samples = [];
  for (const z of [-23.5, -24.9, -26.4]) {
    for (const y of [-3.0, -1.9]) {
      samples.push({ z, y, at: inside(leafPos.x, y, z) });
    }
  }
  const shut = { press: p1, prompt: t.prompt, leaf: leaf.enabled ? "enabled" : "DISABLED", box: box ? `${box.min.x.toFixed(2)}..${box.max.x.toFixed(2)} x, ${box.min.y.toFixed(2)}..${box.max.y.toFixed(2)} y, ${box.min.z.toFixed(2)}..${box.max.z.toFixed(2)} z` : "no box moved", blocked: samples.filter((s) => s.at).length, samples };
  const p2 = press();
  const after = { press: p2, prompt: t.prompt, leaf: leaf.enabled ? "enabled" : "DISABLED", blocked: (() => { let n = 0; for (const z of [-23.5, -24.9, -26.4]) for (const y of [-3.0, -1.9]) if (inside(leafPos.x, y, z)) n++; return n; })() };
  // The torch, through its own pickup, so "on with no battery" cannot be an artefact of my forcing.
  const ft = nf.interactions.pickups.find((p) => p.id === "flashlight");
  const fp = ft.entity.getPosition();
  nf.player.setPosition(fp.x, fp.y - 1.4, fp.z + 1.0);
  nf.camera.setPosition(fp.x, fp.y + 0.1, fp.z + 1.0);
  nf.camera.lookAt(fp);
  nf.interactions.currentPickup = null; nf.interactions.pendingInteraction = false; nf.interactions.update();
  const took = nf.interactions.currentPickup?.id === "flashlight";
  if (took) { nf.interactions.pendingInteraction = true; nf.interactions.update(); }
  const f = nf.flashlight;
  const torch = { took, on: f.isOn, owned: f.hasFlashlight, battery: f.batteryPercent };
  const boxOf = (i) => { const c = nf.controller.colliders[i]; return c ? `${c.min.x.toFixed(2)}..${c.max.x.toFixed(2)} x, ${c.min.y.toFixed(2)}..${c.max.y.toFixed(2)} y, ${c.min.z.toFixed(2)}..${c.max.z.toFixed(2)} z` : null; };
  const openAgain = sampleOpen();
  return { baseline, baselineBoxes: [...new Set(baseline.map((h) => h.by))].filter((i) => i >= 0).map((i) => `${i}: ${boxOf(i)}`), shut, after, openAgain, openAgainBoxes: [...new Set(openAgain.map((h) => h.by))].filter((i) => i >= 0).map((i) => `${i}: ${boxOf(i)}`), torch, total: nf.controller.colliders.length };
});
console.log(JSON.stringify(out, null, 1));
console.log(`errors ${JSON.stringify(errors.slice(0, 4))}`);
await browser.close(); server.close();
