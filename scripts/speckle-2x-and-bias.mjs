/** Two questions in one pose, so the pair can never differ in the view:
 *   1. the same arm at devicePixelRatio 2 (a real 2x backing store, not a bigger CSS viewport,
 *      which the harness ignores - the canvas stayed 480x270 and the frame came back black);
 *   2. does a shadow normal bias constant move the speckle while the creature stays visible?
 *      Turning castShadows off scene-wide made the creature vanish from the frame, so that A/B
 *      cannot answer it. */
import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve("dist-harness"); const PORT = 4287;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270, deviceScaleFactor: 2 });
  await page.goto(`http://127.0.0.1:${PORT}/?hr=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });
  const s2 = await page.evaluate(async () => {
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
    const ang = Math.atan2(fwd.x, fwd.z);
    const c = new pc.Vec3(h.x + Math.sin(ang) * 3.0, h.y + 1.55, h.z + Math.cos(ang) * 3.0);
    nf.followCamera.update = () => {};
    nf.player.setPosition(0, -60, 0);
    nf.camera.setPosition(c.x, c.y, c.z);
    nf.camera.lookAt(new pc.Vec3(h.x, h.y + 0.9, h.z));
    const fl = nf.flashlight;
    if (fl) { fl.acquire(); fl.setSuppressed(true); if (fl.isOn) fl.cycle(); }
    const key = new pc.Entity("hr_key");
    key.addComponent("light", { type: "point", color: new pc.Color(1, 0.94, 0.86), intensity: 1.6, range: 7, castShadows: false });
    key.setPosition((c.x + h.x) / 2, h.y + 2.2, (c.z + h.z) / 2);
    nf.app.root.addChild(key);
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
      el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
    }
    entry.anim.speed = 0;
    const pin = entry.model.getLocalPosition().clone();
    window.__pin = { model: entry.model, pos: pin };
    const casters = [];
    const walk = (e) => { if (e.light && e.light.castShadows) casters.push(e); for (const ch of e.children) walk(ch); };
    walk(nf.app.root);
    window.__casters = casters;
    for (let i = 0; i < 8; i += 1) { nf.step(1 / 60, 2); entry.model.setLocalPosition(pin.x, pin.y, pin.z); await wait(25); }
    const dev = nf.app.graphicsDevice;
    return { casters: casters.length, dpr: window.devicePixelRatio, canvas: [dev.canvas.width, dev.canvas.height], bias: casters.map((e) => [e.name, e.light.type, +(e.light.shadowBias ?? -1).toFixed(3), +(e.light.shadowNormalBias ?? -1).toFixed(3)]) };
  });
  await page.screenshot({ path: "/downloads/arm-2x.png" });
  console.log("2x:", JSON.stringify(s2));
  const b1 = await page.evaluate(async () => {
    const nf = window.__nightfall; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    for (const e of window.__casters) { e.light.shadowBias = 0.2; e.light.shadowNormalBias = 0; }
    for (let i = 0; i < 6; i += 1) { nf.step(1 / 60, 2); window.__pin.model.setLocalPosition(window.__pin.pos.x, window.__pin.pos.y, window.__pin.pos.z); await wait(25); }
    return window.__casters.map((e) => [e.name, +(e.light.shadowBias ?? -1).toFixed(3), +(e.light.shadowNormalBias ?? -1).toFixed(3)]);
  });
  await page.screenshot({ path: "/downloads/bias-before.png" });
  const b2 = await page.evaluate(async () => {
    const nf = window.__nightfall; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    for (const e of window.__casters) { e.light.shadowNormalBias = 0.08; }
    for (let i = 0; i < 6; i += 1) { nf.step(1 / 60, 2); window.__pin.model.setLocalPosition(window.__pin.pos.x, window.__pin.pos.y, window.__pin.pos.z); await wait(25); }
    return window.__casters.map((e) => [e.name, +(e.light.shadowBias ?? -1).toFixed(3), +(e.light.shadowNormalBias ?? -1).toFixed(3)]);
  });
  await page.screenshot({ path: "/downloads/bias-after.png" });
  console.log("bias before:", JSON.stringify(b1));
  console.log("bias after :", JSON.stringify(b2));
  await page.close();
} finally { await browser.close(); server.close(); }
