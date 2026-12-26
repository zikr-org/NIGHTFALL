/** Four rooms at the values the room table now actually gives them, one page load, one frame each.
 *  Method per docs/LIGHT-BUDGET.md: camera INSIDE the room, eye height derived from that room's own
 *  floor entity at run time, torch at the shipping 1.8 restored before every frame. Prints the floor,
 *  the derived eye and the ceiling beside every frame so a pose a storey out cannot pass unnoticed. */
import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve("dist-harness"); const PORT = 4291;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
const ROOMS = [
  { id: "ward", light: /^WardLight_Left$/, floor: /^Floor_Main$/, out: "/downloads/lb-ward.png" },
  { id: "undercroft", light: /^Undercroft_Light_One$/, floor: null, out: "/downloads/lb-undercroft.png" },
  { id: "generator", light: /^Generator_Room_Light$/, floor: /^Generator_Room_Floor$/, out: "/downloads/lb-generator.png" },
  { id: "corridor", light: /^Corridor_Practical_0$/, floor: /^Floor_Main$/, out: "/downloads/lb-corridor.png" }
];
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?lb=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });
  await page.evaluate(async () => { const nf = window.__nightfall; for (let i = 0; i < 20; i += 1) { nf.step(1 / 60, 2); await new Promise((r) => setTimeout(r, 20)); } });
  for (const room of ROOMS) {
    const info = await page.evaluate(async (spec) => {
      const nf = window.__nightfall; const pc = nf.pc;
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const lightRe = new RegExp(spec.light.source); const floorRe = spec.floor ? new RegExp(spec.floor.source) : null;
      let light = null; let floor = null;
      const walk = (e) => {
        if (!light && lightRe.test(e.name) && e.light) light = e;
        if (!floor && floorRe.test(e.name)) floor = e;
        for (const ch of e.children) walk(ch);
      };
      walk(nf.app.root);
      if (!floor) {
        // no name to trust: take the highest floor surface that sits below the fitting
        let best = null; let bestY = -Infinity;
        const scan = (e) => {
          if (/floor/i.test(e.name) && e.render) { const y = e.getWorldTransform().getTranslation(new pc.Vec3()).y; if (light && y < light.getWorldTransform().getTranslation(new pc.Vec3()).y - 0.5 && y > bestY) { best = e; bestY = y; } }
          for (const ch of e.children) scan(ch);
        };
        scan(nf.app.root);
        floor = best;
      }
      if (!light || !floor) return { error: `missing ${light ? "floor" : "light"} for ${spec.id}` };
      const lp = light.getWorldTransform().getTranslation(new pc.Vec3());
      const fp = floor.getWorldTransform().getTranslation(new pc.Vec3());
      const eye = fp.y + 1.6;
      // stand 3 m from under the fitting on the room's floor, looking at it: the room's own lit
      // surface is in frame and the camera is inside the volume, not on top of it
      const c = new pc.Vec3(lp.x, eye, lp.z + 3.0);
      nf.followCamera.update = () => {};
      nf.player.setPosition(0, -60, 0);
      nf.camera.setPosition(c.x, c.y, c.z);
      nf.camera.lookAt(new pc.Vec3(lp.x, lp.y - 0.9, lp.z));
      const fl = nf.flashlight;
      if (fl) { fl.acquire(); fl.setSuppressed(false); if (!fl.isOn) fl.cycle(); }
      for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
        el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
      }
      for (let i = 0; i < 8; i += 1) {
        // restore every light this probe may have touched, and the torch, before the frame
        if (fl && fl.light) fl.light.intensity = 1.8;
        nf.camera.setPosition(c.x, c.y, c.z);
        nf.camera.lookAt(new pc.Vec3(lp.x, lp.y - 0.9, lp.z));
        nf.step(1 / 60, 2);
        await wait(25);
      }
      return { id: spec.id, floorName: floor.name, floorY: +fp.y.toFixed(2), eyeY: +eye.toFixed(2), lightY: +lp.y.toFixed(2), intensity: +(light.light.intensity ?? -1).toFixed(3), range: +(light.light.range ?? -1).toFixed(2) };
    }, { id: room.id, light: { source: room.light.source }, floor: { source: room.floor.source } });
    console.log(`[budget] ${JSON.stringify(info)}`);
    if (!info.error) await page.screenshot({ path: room.out });
  }
  // and the ward with the patient in it: she is the reason the ward matters
  const w = await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const models = nf.monsters.models; const id = "patient";
    const def = models.definitions.find((d) => d.id === id);
    const p = def.spawn ?? def.position ?? { x: 0, y: 0, z: 0 };
    nf.player.setPosition(p.x, (p.y ?? 0) + 0.9, (p.z ?? 0) + 3.46);
    for (let i = 0; i < 80; i += 1) { await wait(250); if (models.loaded.has(id)) break; }
    const entry = models.loaded.get(id);
    if (!entry) return { error: "not loaded" };
    for (let i = 0; i < 20; i += 1) { nf.step(1 / 60, 2); await wait(20); }
    try { nf.monsters.wake(id); } catch (e) {}
    for (let i = 0; i < 6; i += 1) { nf.step(1 / 60, 2); await wait(20); }
    const host = entry.model.parent;
    const h = host ? host.getWorldTransform().getTranslation(new pc.Vec3()) : entry.model.getWorldTransform().getTranslation(new pc.Vec3());
    const fwd = entry.model.getWorldTransform().getZ().clone().normalize();
    const ang = Math.atan2(fwd.x, fwd.z);
    const c = new pc.Vec3(h.x + Math.sin(ang) * 2.6, h.y + 1.6, h.z + Math.cos(ang) * 2.6);
    nf.followCamera.update = () => {};
    nf.player.setPosition(0, -60, 0);
    const fl = nf.flashlight;
    if (fl) { fl.acquire(); fl.setSuppressed(false); if (!fl.isOn) fl.cycle(); }
    for (let i = 0; i < 8; i += 1) {
      if (fl && fl.light) fl.light.intensity = 1.8;
      nf.camera.setPosition(c.x, c.y, c.z);
      nf.camera.lookAt(new pc.Vec3(h.x, h.y + 1.0, h.z));
      nf.step(1 / 60, 2);
      await wait(25);
    }
    return { id: "ward-patient", x: +h.x.toFixed(2), y: +h.y.toFixed(2), z: +h.z.toFixed(2) };
  });
  console.log(`[budget] ${JSON.stringify(w)}`);
  await page.screenshot({ path: "/downloads/lb-ward-patient.png" });
} finally { await browser.close(); server.close(); }
