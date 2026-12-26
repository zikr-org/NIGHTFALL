/** Shadows on vs shadows off, same pose, same light: does the speckle on the patient's limbs move?
 *  A binary answer to "is this shadow acne", which moving the light cannot give you. */
import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve("dist-harness"); const PORT = 4283;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?sa=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });
  const setup = await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const models = nf.monsters.models; const id = "patient";
    const def = models.definitions.find((d) => d.id === id);
    const p = def.spawn ?? def.position ?? { x: 0, y: 0, z: 0 };
    nf.player.setPosition(p.x, (p.y ?? 0) + 0.9, (p.z ?? 0) + 3.46);
    for (let i = 0; i < 80; i += 1) { await wait(250); if (models.loaded.has(id)) break; }
    const entry = models.loaded.get(id);
    if (!entry) return { error: "not loaded" };
    for (let i = 0; i < 24; i += 1) { nf.step(1 / 60, 2); await wait(20); }
    try { nf.monsters.wake(id); } catch (e) {}
    for (let i = 0; i < 4; i += 1) { nf.step(1 / 60, 2); await wait(20); }
    const host = entry.model.parent;
    const h = host ? host.getWorldTransform().getTranslation(new pc.Vec3()) : entry.model.getWorldTransform().getTranslation(new pc.Vec3());
    const fwd = entry.model.getWorldTransform().getZ().clone().normalize();
    const ang = 0 + Math.atan2(fwd.x, fwd.z);
    const c = new pc.Vec3(h.x + Math.sin(ang) * 3.0, h.y + 1.55, h.z + Math.cos(ang) * 3.0);
    nf.followCamera.update = () => {};
    nf.player.setPosition(0, -60, 0);
    nf.camera.setPosition(c.x, c.y, c.z);
    nf.camera.lookAt(new pc.Vec3(h.x, h.y + 0.9, h.z));
    const fl = nf.flashlight;
    if (fl) { fl.acquire(); fl.setSuppressed(true); if (fl.isOn) fl.cycle(); }
    const key = new pc.Entity("ab_key");
    key.addComponent("light", { type: "point", color: new pc.Color(1, 0.94, 0.86), intensity: 1.6, range: 7, castShadows: false });
    key.setPosition((c.x + h.x) / 2, h.y + 2.2, (c.z + h.z) / 2);
    nf.app.root.addChild(key);
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
      el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
    }
    // FREEZE HER. The first version of this test stepped six frames between the two shots and the
    // creature walked out of frame, so the pair differed in her position as well as in the shadows
    // and proved nothing. Speed zero and the position pinned before the A shot.
    nf.app.timeScale = 0; // freeze the whole app: nf.step alone does not stop her moving between the two shots
    entry.anim.speed = 0;
    const pin = entry.model.getLocalPosition().clone();
    window.__pin = { model: entry.model, pos: pin };
    if (host) window.__pinHost = { e: host, pos: host.getWorldTransform().getTranslation(new pc.Vec3()).clone() };
    window.__cam = { p: [c.x, c.y, c.z], t: [h.x, h.y + 0.9, h.z] };
    for (let i = 0; i < 6; i += 1) { nf.step(1 / 60, 2); entry.model.setLocalPosition(pin.x, pin.y, pin.z); await wait(25); }
    // how many shadow-casting lights are in the scene at all?
    let casters = 0;
    const walk = (e) => { if (e.light && e.light.castShadows) casters += 1; for (const ch of e.children) walk(ch); };
    walk(nf.app.root);
    return { casters };
  });
  await page.screenshot({ path: "/downloads/bias3-on.png" });
  const p1 = await page.evaluate(() => { const p = window.__pin.model.getLocalPosition(); return [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)]; });
  console.log("position at A:", JSON.stringify(p1));
  const off = await page.evaluate(async () => {
    const nf = window.__nightfall;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    let turned = 0;
    const walk = (e) => { if (e.light && e.light.castShadows) { e.light.shadowNormalBias = 0.08; turned += 1; } for (const ch of e.children) walk(ch); };
    walk(nf.app.root);
    const pc2 = nf.pc;
    for (let i = 0; i < 6; i += 1) {
      nf.step(1 / 60, 2);
      window.__pin.model.setLocalPosition(window.__pin.pos.x, window.__pin.pos.y, window.__pin.pos.z);
      if (window.__pinHost) window.__pinHost.e.setPosition(window.__pinHost.pos.x, window.__pinHost.pos.y, window.__pinHost.pos.z);
      // the camera drifted between the two shots in the first attempt, which made the pair differ in
      // the view as well as in the shadows; re-assert it every frame
      nf.followCamera.update = () => {};
      nf.camera.setPosition(window.__cam.p[0], window.__cam.p[1], window.__cam.p[2]);
      nf.camera.lookAt(new pc2.Vec3(window.__cam.t[0], window.__cam.t[1], window.__cam.t[2]));
      await wait(25);
    }
    const p2 = window.__pin.model.getLocalPosition();
    return { turned, pinnedDelta: +Math.hypot(p2.x - window.__pin.pos.x, p2.y - window.__pin.pos.y, p2.z - window.__pin.pos.z).toFixed(3) };
  });
  await page.screenshot({ path: "/downloads/bias3-off.png" });
  console.log(JSON.stringify({ ...setup, ...off }, null, 1));
} finally { await browser.close(); server.close(); }
