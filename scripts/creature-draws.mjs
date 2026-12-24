/** Does a creature draw where the game actually puts it?
 *  No relocation: the camera goes to the creature's own world position, which is the only
 *  placement the director will not overwrite. One creature per process, two shots per creature,
 *  creature the only variable. usage: node scripts/creature-draws.mjs <id-fragment> */
import puppeteer from "puppeteer-core";
import sharp from "sharp";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist-harness");
const PORT = 4199;
const WANT = (process.argv[2] ?? "patient").toLowerCase();
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent((req.url ?? "/").split("?")[0]);
  const file = path.join(DIR, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); }
});
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
const diff = async (a, b) => {
  const [pa, pb] = await Promise.all([sharp(a).greyscale().raw().toBuffer(), sharp(b).greyscale().raw().toBuffer()]);
  let n = 0, maxd = 0, minx = 1e9, miny = 1e9, maxx = -1, maxy = -1;
  const w = 480;
  for (let i = 0; i < pa.length; i += 1) { const d = Math.abs(pa[i] - pb[i]); if (d > 4) { n += 1; if (d > maxd) maxd = d; const x = i % w, y = (i / w) | 0; if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y; } }
  return { changedPx: n, pct: +(100 * n / pa.length).toFixed(2), maxDelta: maxd, bbox: maxx >= 0 ? [minx, miny, maxx - minx + 1, maxy - miny + 1] : null };
};
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?cd=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 60000 });
  const setup = await page.evaluate(({ want }) => {
    const nf = window.__nightfall;
    const all = [...nf.monsters.models.loaded.entries()];
    const hit = all.find(([key]) => String(key).toLowerCase().includes(want));
    if (!hit) return { error: "no creature matched", keys: all.map(([k]) => k) };
    const [key, entry] = hit;
    const t = entry.model.getWorldTransform().getTranslation();
    const px = t.x, py = t.y, pz = t.z;
    // camera 3.5 m away on +x, at chest height, looking at the creature
    nf.followCamera.update = () => {};
    nf.camera.setPosition(px + 3.2, py + 1.2, pz + 1.4);
    nf.camera.lookAt(new nf.pc.Vec3(px, py + 0.9, pz));
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
      el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
    }
    for (let i = 0; i < 12; i += 1) nf.step(1 / 60, 2);
    const after = entry.model.getWorldTransform().getTranslation();
    let instances = 0;
    entry.model.forEach((n) => { if (n.render?.meshInstances) instances += n.render.meshInstances.length; });
    window.__creature = entry;
    return { key, world: [+t.x.toFixed(2), +t.y.toFixed(2), +t.z.toFixed(2)], afterSteps: [+after.x.toFixed(2), +after.y.toFixed(2), +after.z.toFixed(2)], instances, camera: nf.camera.getPosition().toArray().map((v) => +v.toFixed(2)) };
  }, { want: WANT });
  const on = `/downloads/draw-${WANT}-on.png`;
  await page.screenshot({ path: on });
  const hid = await page.evaluate(() => {
    const entry = window.__creature;
    let n = 0;
    entry.model.forEach((node) => { if (node.render?.meshInstances) for (const m of node.render.meshInstances) { m.visible = false; n += 1; } });
    for (let i = 0; i < 3; i += 1) window.__nightfall.step(1 / 60, 2);
    return { hidden: n };
  });
  const off = `/downloads/draw-${WANT}-off.png`;
  await page.screenshot({ path: off });
  const d = await diff(on, off);
  console.log(JSON.stringify({ creature: WANT, setup, hid, on, off, difference: d, draws: d.changedPx > 0 }, null, 2));
} finally { await browser.close(); server.close(); }
