/** The same arm at 2x. If the speckle resolves into the skin's wound texture it is aliasing, not a
 *  shading fault, and the answer is mip bias rather than a bias constant. */
import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve("dist-harness"); const PORT = 4285;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?hr=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });
  const info = await page.evaluate(async () => {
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
    const c = new pc.Vec3(h.x + Math.sin(ang) * 2.0, h.y + 1.45, h.z + Math.cos(ang) * 2.0);
    nf.followCamera.update = () => {};
    nf.player.setPosition(0, -60, 0);
    nf.camera.setPosition(c.x, c.y, c.z);
    nf.camera.lookAt(new pc.Vec3(h.x, h.y + 1.05, h.z));
    const fl = nf.flashlight;
    if (fl) { fl.acquire(); fl.setSuppressed(false); if (!fl.isOn) fl.cycle(); }
    const key = new pc.Entity("hr_key");
    key.addComponent("light", { type: "point", color: new pc.Color(1, 0.94, 0.86), intensity: 1.4, range: 6, castShadows: false });
    key.setPosition((c.x + h.x) / 2, h.y + 2.0, (c.z + h.z) / 2);
    nf.app.root.addChild(key);
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
      el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
    }
    for (let i = 0; i < 8; i += 1) { nf.step(1 / 60, 2); await wait(25); }
    return { state: (() => { const r = nf.monsters.runtime?.find?.((x) => (x.definition?.id ?? x.id) === id); return r ? (r.state ?? r.ai?.state ?? null) : null; })() };
  });
  await page.setViewport({ width: 960, height: 540 });
  await new Promise((r) => setTimeout(r, 800));
  await page.screenshot({ path: "/downloads/arm-hires.png" });
  console.log(JSON.stringify(info));
} finally { await browser.close(); server.close(); }
