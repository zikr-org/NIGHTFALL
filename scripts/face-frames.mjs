/** The two face frames: patient at her bed lit by the room's own lamp (torch off), crawler from 1.2 m.
 *  Reports each eye node's screen position so "the eyes are in the frame" is a measurement, not an opinion. */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist-harness"); const PORT = 4251;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?ff=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 60000 });
  const out = {};
  const shots = [
    { id: "patient", dist: 1.25, eye: 1.55, aim: 0.80, torch: false, label: "bedside-lamp" },
    { id: "crawler", dist: 1.20, eye: 1.55, aim: 0.25, torch: true, label: "prone-1m2" },
  ];
  for (const s of shots) {
    const info = await page.evaluate(async ({ s }) => {
      const nf = window.__nightfall;
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const models = nf.monsters.models;
      const def = models.definitions.find((d) => d.id === s.id);
      if (!def) return { error: "no definition" };
      const p = def.spawn ?? def.position ?? { x: 0, y: 0, z: 0 };
      nf.player.setPosition(p.x, (p.y ?? 0) + 0.9, (p.z ?? 0) + 3.46);
      for (let i = 0; i < 100; i += 1) { await wait(250); if (models.loaded.has(s.id)) break; }
      try { nf.monsters.wake(s.id); } catch (e) { /* reported below */ }
      const entry = models.loaded.get(s.id);
      if (!entry) return { error: "not loaded" };
      for (let i = 0; i < 10; i += 1) { nf.step(1 / 60, 2); await wait(30); }
      const host = entry.model.parent;
      const h = host ? host.getWorldTransform().getTranslation(new nf.pc.Vec3()) : entry.model.getWorldTransform().getTranslation(new nf.pc.Vec3());
      nf.followCamera.update = () => {};
      nf.camera.setPosition(h.x, h.y + s.eye, h.z + s.dist);
      nf.camera.lookAt(new nf.pc.Vec3(h.x, h.y + s.aim, h.z));
      const fl = nf.flashlight;
      if (fl) {
        if (s.torch) { fl.acquire(); fl.setSuppressed(false); if (!fl.isOn) fl.cycle(); }
        else { fl.acquire(); fl.setSuppressed(true); if (fl.isOn) fl.cycle(); }
      }
      for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
        el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
      }
      for (let i = 0; i < 45; i += 1) { nf.step(1 / 60, 2); await wait(25); }
      // eye nodes: world position and where they land on a 480x270 screen
      const eyes = [];
      entry.model.forEach((n) => {
        if (!/eye/i.test(n.name)) return;
        const w = n.getWorldTransform().getTranslation(new nf.pc.Vec3());
        const cam = nf.camera.camera ?? nf.camera; const sp = cam.worldToScreen(w, new nf.pc.Vec3());
        eyes.push({ name: n.name, world: [+w.x.toFixed(2), +w.y.toFixed(2), +w.z.toFixed(2)], screen: [+sp.x.toFixed(0), +sp.y.toFixed(0)] });
      });
      let minY = Infinity, maxY = -Infinity;
      entry.model.forEach((n) => { if (n.render?.meshInstances) for (const mi of n.render.meshInstances) { const bb = mi.aabb; if (bb) { minY = Math.min(minY, bb.getMin().y); maxY = Math.max(maxY, bb.getMax().y); } } });
      const state = (() => { const r = nf.monsters.runtime?.find?.((x) => (x.definition?.id ?? x.id) === s.id); return r ? (r.state ?? r.ai?.state ?? null) : null; })();
      return { state, roomFloorY: +h.y.toFixed(2), meshMinY: +minY.toFixed(2), meshMaxY: +maxY.toFixed(2), gap: +(minY - h.y).toFixed(2), torchOn: !!(fl && fl.isOn), eyes };
    }, { s });
    const file = `/downloads/face-${s.id}-${s.label}.png`;
    await page.screenshot({ path: file });
    out[s.id] = { ...info, file };
  }
  console.log(JSON.stringify(out, null, 2));
} finally { await browser.close(); server.close(); }
