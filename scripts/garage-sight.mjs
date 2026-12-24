/** Doorway hide-and-show in the garage, torch off: can the player see the zombie before he moves?
 *  Two frames from the same camera, one with him enabled and one with him hidden. */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist-harness"); const PORT = 4267;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?gs=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 60000 });
  const info = await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const models = nf.monsters.models; const id = "zombie";
    const def = models.definitions.find((d) => d.id === id);
    const p = def.spawn ?? def.position ?? { x: 0, y: 0, z: 0 };
    nf.player.setPosition(p.x, (p.y ?? 0) + 0.9, (p.z ?? 0) + 3.46);
    for (let i = 0; i < 120; i += 1) { await wait(250); if (models.loaded.has(id)) break; }
    const entry = models.loaded.get(id);
    if (!entry) return { error: "not loaded" };
    for (let i = 0; i < 30; i += 1) { nf.step(1 / 60, 2); await wait(25); }
    try { nf.monsters.wake(id); } catch (e) { /* reported in state */ }
    // doorway: just inside the shutter opening, at the player's eye, torch off
    const from = new pc.Vec3(-2.6, -3.2 + 1.55, -24.6);
    nf.player.setPosition(-2.6, -3.2 + 0.9, -24.6);
    nf.followCamera.update = () => {};
    nf.camera.setPosition(from.x, from.y, from.z);
    const him = entry.model.getPosition();
    nf.camera.lookAt(new pc.Vec3(-11.5, him.y + 0.9, -21.0));
    const fl = nf.flashlight;
    if (fl) { fl.acquire(); fl.setSuppressed(true); if (fl.isOn) fl.cycle(); }
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
      el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
    }
    for (let i = 0; i < 3; i += 1) { nf.step(1 / 60, 2); await wait(25); }
    // where he lands on screen, so the pixel box is his and not a guess
    const cam = nf.camera.camera ?? nf.camera;
    const pts = [];
    entry.model.forEach((n) => { if (n.render?.meshInstances) for (const mi of n.render.meshInstances) { const bb = mi.aabb; if (!bb) continue; const c = bb.center.clone(); const w = mi.node.getWorldTransform().transformPoint(c); const s = cam.worldToScreen(w, new pc.Vec3()); if (Number.isFinite(s.x) && Number.isFinite(s.y)) pts.push([s.x, s.y]); } });
    const box = pts.length ? { x0: Math.max(0, Math.floor(Math.min(...pts.map((q) => q[0])) - 4)), x1: Math.min(479, Math.ceil(Math.max(...pts.map((q) => q[0])) + 4)), y0: Math.max(0, Math.floor(Math.min(...pts.map((q) => q[1])) - 4)), y1: Math.min(269, Math.ceil(Math.max(...pts.map((q) => q[1])) + 4)) } : null;
    return { state: (() => { const r = nf.monsters.runtime?.find?.((x) => (x.definition?.id ?? x.id) === id); return r ? (r.state ?? r.ai?.state ?? null) : null; })(), torchOn: !!(fl && fl.isOn), camera: [+from.x.toFixed(2), +from.y.toFixed(2), +from.z.toFixed(2)], box };
  });
  await page.screenshot({ path: "/downloads/garage-doorway-with.png" });
  await page.evaluate(() => {
    const nf = window.__nightfall; const models = nf.monsters.models; const entry = models.loaded.get("zombie");
    entry.model.enabled = false;
    for (let i = 0; i < 6; i += 1) nf.step(1 / 60, 2);
  });
  await new Promise((r) => setTimeout(r, 400));
  await page.screenshot({ path: "/downloads/garage-doorway-without.png" });
  console.log(JSON.stringify(info, null, 1));
} finally { await browser.close(); server.close(); }
