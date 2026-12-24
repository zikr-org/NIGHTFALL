/** A creature that is asleep is not drawn. Wake it at shutter, record its state in the filename,
 *  and shoot it from a camera at the room's floor with the torch lit. */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist-harness"); const PORT = 4247;
const WANT = ["zombie", "crawler"];
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?ca=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 60000 });
  const out = {};
  for (const id of WANT) {
    const info = await page.evaluate(async ({ id }) => {
      const nf = window.__nightfall;
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const models = nf.monsters.models;
      const def = models.definitions.find((d) => d.id === id);
      const p = def.spawn ?? def.position ?? { x: 0, y: 0, z: 0 };
      nf.player.setPosition(p.x, (p.y ?? 0) + 0.9, (p.z ?? 0) + 3.46);
      for (let i = 0; i < 100; i += 1) { await wait(250); if (models.loaded.has(id)) break; }
      try { nf.monsters.wake(id); } catch (e) { /* report below */ }
      const entry = models.loaded.get(id);
      if (!entry) return { error: "not loaded" };
      for (let i = 0; i < 10; i += 1) { nf.step(1 / 60, 2); await wait(30); }
      const host = entry.model.parent;
      const h = host ? host.getWorldTransform().getTranslation(new nf.pc.Vec3()) : entry.model.getWorldTransform().getTranslation(new nf.pc.Vec3());
      let minY = Infinity, maxY = -Infinity;
      entry.model.forEach((n) => { const e = n; if (e.render?.meshInstances) for (const mi of e.render.meshInstances) { const bb = mi.aabb; if (bb) { minY = Math.min(minY, bb.getMin().y); maxY = Math.max(maxY, bb.getMax().y); } } });
      const eyeY = h.y + (id === "crawler" ? 0.75 : 1.55);
      nf.followCamera.update = () => {};
      nf.camera.setPosition(h.x, eyeY, h.z + 3.0);
      nf.camera.lookAt(new nf.pc.Vec3(h.x, h.y + (id === "crawler" ? 0.35 : 1.0), h.z));
      const fl = nf.flashlight;
      if (fl) { fl.acquire(); fl.setSuppressed(false); if (!fl.isOn) fl.cycle(); }
      for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
        el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
      }
      for (let i = 0; i < 40; i += 1) { nf.step(1 / 60, 2); await wait(25); }
      const state = (() => { const r = nf.monsters.runtime?.find?.((x) => (x.definition?.id ?? x.id) === id); return r ? (r.state ?? r.ai?.state ?? null) : null; })();
      return { state, roomFloorY: +h.y.toFixed(2), meshMinY: +minY.toFixed(2), meshMaxY: +maxY.toFixed(2), gap: +(minY - h.y).toFixed(2) };
    }, { id });
    const file = `/downloads/awake-${id}-${info.state ?? "unknown"}.png`;
    await page.screenshot({ path: file });
    out[id] = { ...info, file };
  }
  console.log(JSON.stringify(out, null, 2));
} finally { await browser.close(); server.close(); }
