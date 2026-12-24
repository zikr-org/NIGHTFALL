/** Pixel evidence that a creature is drawn, with the player out of the sightline.
 *  usage: node scripts/creature-pixel.mjs <dir> <creature-id>
 *  Loads the creature by placing the player inside its 26 m radius and letting the event loop
 *  turn until loaded (a synchronous step loop starves the async load and produced a false
 *  negative once already). Then the camera goes to the creature and the player behind it. */
import puppeteer from "puppeteer-core";
import sharp from "sharp";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve(process.argv[2] ?? "dist-harness");
const ID = (process.argv[3] ?? "warden").toLowerCase();
const PORT = Number(process.argv[4] ?? 4213);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { try { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } catch { res.writeHead(404).end(); } } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
const diff = async (a, b) => {
  const [pa, pb] = await Promise.all([sharp(a).greyscale().raw().toBuffer(), sharp(b).greyscale().raw().toBuffer()]);
  let n = 0, maxd = 0, minx = 1e9, miny = 1e9, maxx = -1, maxy = -1; const w = 480;
  for (let i = 0; i < pa.length; i += 1) { const d = Math.abs(pa[i] - pb[i]); if (d > 4) { n += 1; if (d > maxd) maxd = d; const x = i % w, y = (i / w) | 0; if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y; } }
  return { changedPx: n, pct: +(100 * n / pa.length).toFixed(2), maxDelta: maxd, bbox: maxx >= 0 ? [minx, miny, maxx - minx + 1, maxy - miny + 1] : null };
};
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  const logs = [];
  page.on("console", (m) => { const t = m.text(); if (new RegExp(ID).test(t) && /monsters/.test(t)) logs.push(t.slice(0, 140)); });
  await page.goto(`http://127.0.0.1:${PORT}/?cp=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 60000 });
  const setup = await page.evaluate(async ({ id }) => {
    const nf = window.__nightfall;
    const models = nf.monsters.models;
    const def = models.definitions.find((d) => d.id === id);
    if (!def) return { error: "no definition", ids: models.definitions.map((d) => d.id) };
    const p = def.spawn ?? def.position ?? def.origin ?? { x: 0, y: 0, z: 0 };
    const v = Array.isArray(p) ? { x: p[0], y: p[1], z: p[2] } : p;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const t0 = performance.now();
    nf.player.setPosition(v.x, (v.y ?? 0) + 0.9, (v.z ?? 0) + 6);
    let waited = 0;
    while (!models.loaded.has(id) && waited < 40000) { await wait(250); waited = performance.now() - t0; }
    const entry = models.loaded.get(id);
    if (!entry) return { error: "never loaded", waited };
    const t = entry.model.getWorldTransform().getTranslation();
    // player behind the camera, out of the sightline
    nf.player.setPosition(t.x, t.y + 0.9, t.z + 7.5);
    nf.followCamera.update = () => {};
    nf.camera.setPosition(t.x + 0.6, t.y + 1.5, t.z + 3.2);
    nf.camera.lookAt(new nf.pc.Vec3(t.x, t.y + 0.95, t.z));
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
      el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
    }
    for (let i = 0; i < 20; i += 1) { nf.step(1 / 60, 2); await wait(40); }
    let instances = 0;
    entry.model.forEach((n) => { if (n.render?.meshInstances) instances += n.render.meshInstances.length; });
    window.__c = entry;
    return { waited: Math.round(waited), world: [+t.x.toFixed(2), +t.y.toFixed(2), +t.z.toFixed(2)], instances, camera: nf.camera.getPosition().toArray().map((x) => +x.toFixed(2)) };
  }, { id: ID });
  const on = `/downloads/pixel-${ID}-on.png`;
  await page.screenshot({ path: on });
  await page.evaluate(async () => {
    const entry = window.__c; let n = 0;
    entry.model.forEach((node) => { if (node.render?.meshInstances) for (const m of node.render.meshInstances) { m.visible = false; n += 1; } });
    for (let i = 0; i < 4; i += 1) { window.__nightfall.step(1 / 60, 2); await new Promise((r) => setTimeout(r, 40)); }
  });
  const off = `/downloads/pixel-${ID}-off.png`;
  await page.screenshot({ path: off });
  console.log(JSON.stringify({ dir: DIR.split("/").pop(), creature: ID, setup, on, off, difference: await diff(on, off), logs }, null, 2));
} finally { await browser.close(); server.close(); }
