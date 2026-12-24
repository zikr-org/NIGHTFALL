/** Patient face frame from where a player stands at her bed, lit by the room's own lamp, torch OFF.
 *  Camera is placed in front of the head bone along its own forward axis, so the face is what is in frame. */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist-harness"); const PORT = 4253;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?fp=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 60000 });
  const info = await page.evaluate(async () => {
    const nf = window.__nightfall;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const models = nf.monsters.models;
    const id = "patient";
    const def = models.definitions.find((d) => d.id === id);
    const p = def.spawn ?? def.position ?? { x: 0, y: 0, z: 0 };
    nf.player.setPosition(p.x, (p.y ?? 0) + 0.9, (p.z ?? 0) + 3.46);
    for (let i = 0; i < 100; i += 1) { await wait(250); if (models.loaded.has(id)) break; }
    try { nf.monsters.wake(id); } catch (e) {}
    const entry = models.loaded.get(id);
    if (!entry) return { error: "not loaded" };
    for (let i = 0; i < 10; i += 1) { nf.step(1 / 60, 2); await wait(30); }
    const host = entry.model.parent;
    const h = host ? host.getWorldTransform().getTranslation(new nf.pc.Vec3()) : entry.model.getWorldTransform().getTranslation(new nf.pc.Vec3());
    // head bone
    let head = null, names = [];
    entry.model.forEach((n) => { if (/head|eye|neck/i.test(n.name)) names.push(n.name); });
    entry.model.forEach((n) => { if (!head && /head/i.test(n.name) && !/eye/i.test(n.name)) head = n; });
    const m = (head ?? entry.model).getWorldTransform();
    const headPos = m.getTranslation(new nf.pc.Vec3());
    const fwd = m.getZ().clone().normalize();
    const floor = h.y;
    const fl = nf.flashlight;
    if (fl) { fl.acquire(); fl.setSuppressed(false); if (fl.isOn) fl.cycle(); }
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
      el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
    }
    for (let i = 0; i < 45; i += 1) { nf.step(1 / 60, 2); await wait(25); }
    // position the camera AFTER the sim has settled: a creature in a moving state walks out of a frame
    // that was composed before it moved. Re-read the head, then shoot within a few frames.
    const headPos2 = (head ?? entry.model).getWorldTransform().getTranslation(new nf.pc.Vec3());
    const fwd2 = (head ?? entry.model).getWorldTransform().getZ().clone().normalize();
    const camPos = new nf.pc.Vec3(headPos2.x + fwd2.x * 1.3, floor + 1.55, headPos2.z + fwd2.z * 1.7);
    nf.followCamera.update = () => {};
    nf.camera.setPosition(camPos.x, camPos.y, camPos.z);
    nf.camera.lookAt(new nf.pc.Vec3(headPos2.x, headPos2.y - 0.10, headPos2.z));
    for (let i = 0; i < 3; i += 1) { nf.step(1 / 60, 2); await wait(25); }
    const cam = nf.camera.camera ?? nf.camera;
    const eyes = [];
    entry.model.forEach((n) => {
      if (!/eye/i.test(n.name)) return;
      const w = n.getWorldTransform().getTranslation(new nf.pc.Vec3());
      const sp = cam.worldToScreen(w, new nf.pc.Vec3());
      eyes.push({ name: n.name, world: [+w.x.toFixed(2), +w.y.toFixed(2), +w.z.toFixed(2)], screen: [+sp.x.toFixed(0), +sp.y.toFixed(0)] });
    });
    const state = (() => { const r = nf.monsters.runtime?.find?.((x) => (x.definition?.id ?? x.id) === id); return r ? (r.state ?? r.ai?.state ?? null) : null; })();
    return { state, names: names.slice(0, 12), floor: +floor.toFixed(2), head: [+headPos.x.toFixed(2), +headPos.y.toFixed(2), +headPos.z.toFixed(2)], fwd: [+fwd.x.toFixed(2), +fwd.y.toFixed(2), +fwd.z.toFixed(2)], cam: [+camPos.x.toFixed(2), +camPos.y.toFixed(2), +camPos.z.toFixed(2)], torchOn: !!(fl && fl.isOn), eyes };
  });
  await page.screenshot({ path: "/downloads/face-patient-torch-close.png" });
  console.log(JSON.stringify(info, null, 2));
} finally { await browser.close(); server.close(); }
