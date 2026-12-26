/** The first version REPLACED meshInstance.material and changed no pixel, while mutating that same
 *  material earlier turned 52,931 pixels red - so the renderer keeps the reference it was given and
 *  a replacement does not reach it. This version mutates instead: diffuse to mid grey, then emissive
 *  to mid grey, and measures the board's own region each time. */
import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve("dist-harness"); const PORT = 4309;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?bf2=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });
  await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    nf.followCamera.update = () => {};
    nf.player.setPosition(0, -60, 0);
    const fl = nf.flashlight;
    if (fl) { fl.acquire(); fl.setSuppressed(false); if (!fl.isOn) fl.cycle(); }
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
      el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
    }
    window.__pose = () => { nf.camera.setPosition(0, 1.6, -14); nf.camera.lookAt(new pc.Vec3(0, 1.5, 4)); };
    for (let i = 0; i < 8; i += 1) { window.__pose(); if (fl?.light) fl.light.intensity = 1.8; nf.step(1 / 60, 2); await wait(25); }
    let board = null;
    const walk = (e) => { if (!board && e.name === "CircuitPanel_Board") board = e; for (const ch of e.children) walk(ch); };
    walk(nf.app.root);
    window.__board = board;
  });
  await page.screenshot({ path: "/downloads/bf2-base.png" });
  await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const m = window.__board.render.meshInstances[0].material;
    m.diffuse = new pc.Color(0.65, 0.65, 0.65);
    m.update();
    for (let i = 0; i < 4; i += 1) { window.__pose(); nf.step(1 / 60, 2); await wait(20); }
  });
  await page.screenshot({ path: "/downloads/bf2-diffuse.png" });
  await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc; const wait = (ms) => new Promise(r => setTimeout(r, ms));
    const m = window.__board.render.meshInstances[0].material;
    m.emissive = new pc.Color(0.6, 0.6, 0.6);
    m.emissiveIntensity = 1;
    m.update();
    for (let i = 0; i < 4; i += 1) { window.__pose(); nf.step(1 / 60, 2); await wait(20); }
  });
  await page.screenshot({ path: "/downloads/bf2-emissive.png" });
} finally { await browser.close(); server.close(); }
