/** The shipped bundle, pixels only. dist exposes no monster API, so this walks the scene graph
 *  for the Monster_<id> entity, waits real time for its model to appear, puts the camera on it
 *  with the player behind the camera, and diffs against a frame with its mesh instances hidden.
 *  usage: node scripts/dist-creature-pixel.mjs <id> */
import puppeteer from "puppeteer-core";
import sharp from "sharp";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist"); const PORT = 4219;
const ID = (process.argv[2] ?? "warden").toLowerCase();
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
const diff = async (a, b) => {
  const [pa, pb] = await Promise.all([sharp(a).greyscale().raw().toBuffer(), sharp(b).greyscale().raw().toBuffer()]);
  let n = 0, maxd = 0, minx = 1e9, miny = 1e9, maxx = -1, maxy = -1; const w = 480;
  for (let i = 0; i < pa.length; i += 1) { const d = Math.abs(pa[i] - pb[i]); if (d > 4) { n += 1; if (d > maxd) maxd = d; const x = i % w, y = (i / w) | 0; if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y; } }
  return { changedPx: n, pct: +(100 * n / pa.length).toFixed(2), maxDelta: maxd, bbox: maxx >= 0 ? [minx, miny, maxx - minx + 1, maxy - miny + 1] : null };
};
try {
  const page = await browser.newPage(); await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?debug`, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForFunction("window.__nfDebug && window.__nfDebug.app", { timeout: 45000 });
  await new Promise((r) => setTimeout(r, 6000));
  const setup = await page.evaluate(async ({ id }) => {
    const d = window.__nfDebug;
    const app = d.app;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    // app.root.find returns an ARRAY in this engine build - HospitalLook.ts:833 indexes [0] for the
    // same reason - so take the first match rather than treating the result as the entity.
    const pick = (fn) => { const r = app.root.find(fn); return Array.isArray(r) ? r[0] : r; };
    const host = pick((n) => n.name === `Monster_${id}`) ?? pick((n) => (n.name ?? "").toLowerCase().includes(id));
    if (!host) return { error: "no entity", names: app.root.children.map((c) => c.name).filter((n) => /^Monster/.test(n ?? "")) };
    // stand the player near it so the director loads it, then let real time pass
    const V = d.camera.getPosition().constructor;
    const h = host.getWorldTransform().getTranslation();
    d.player.setPosition(h.x, h.y + 0.9, h.z + 6);
    let meshes = 0;
    for (let i = 0; i < 80; i += 1) { await wait(250); meshes = 0; host.forEach((n) => { if (n.render?.meshInstances) meshes += n.render.meshInstances.length; }); if (meshes > 4) break; }
    const t = host.getWorldTransform().getTranslation();
    d.player.setPosition(t.x, t.y + 0.9, t.z + 7.5);
    d.followCamera.update = () => {};
    d.camera.setPosition(t.x + 0.6, t.y + 1.5, t.z + 3.2);
    d.camera.lookAt(new V(t.x, t.y + 0.95, t.z));
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
      el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
    }
    await wait(800);
    // Assert the target is actually in the viewport before any pixel is compared: a 0-pixel diff
    // from a camera that is not pointed at the thing is the fault that has produced three wrong
    // numbers tonight, so the projection is checked first and reported either way.
    const camComp = d.camera.camera;
    const V2 = d.camera.getPosition().constructor;
    const out = new V2();
    camComp.worldToScreen(new V(t.x, t.y + 0.95, t.z), out);
    const fwd = d.camera.forward;
    const onScreen = out.x >= 0 && out.x <= 480 && out.y >= 0 && out.y <= 270 && out.z > 0;
    window.__host = host;
    return { meshes, world: [+t.x.toFixed(2), +t.y.toFixed(2), +t.z.toFixed(2)], hostName: host.name, camera: d.camera.getPosition().toArray().map((x) => +x.toFixed(2)), screen: [+out.x.toFixed(0), +out.y.toFixed(0), +out.z.toFixed(2)], forward: [+fwd.x.toFixed(2), +fwd.y.toFixed(2), +fwd.z.toFixed(2)], onScreen };
  }, { id: ID });
  console.log(JSON.stringify({ creature: ID, setup }, null, 2));
  const on = `/downloads/dist-${ID}-on.png`;
  await page.screenshot({ path: on });
  const hid = await page.evaluate(async () => {
    let n = 0;
    window.__host.forEach((node) => { if (node.render?.meshInstances) for (const m of node.render.meshInstances) { m.visible = false; n += 1; } });
    await new Promise((r) => setTimeout(r, 600));
    return { hidden: n };
  });
  const off = `/downloads/dist-${ID}-off.png`;
  await page.screenshot({ path: off });
  console.log(JSON.stringify({ creature: ID, hid, on, off, difference: await diff(on, off) }, null, 2));
} finally { await browser.close(); server.close(); }
