/** Two questions at the corridor pose (0, 1.6, -14) looking up the run:
 *  1. what is the black rectangle - hide each candidate, keep the frame, and let the pixels say which;
 *  2. does a material edit reach the drawn instance, or does the renderer draw a batched copy? */
import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve("dist-harness"); const PORT = 4301;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
const POSE = `(nf) => { const pc = nf.pc; nf.camera.setPosition(0, 1.6, -14); nf.camera.lookAt(new pc.Vec3(0, 1.5, 4)); }`;
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?id4=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 90000 });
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
  });
  await page.screenshot({ path: "/downloads/b4-base.png" });
  for (const name of ["CircuitPanel_Board", "Arch_doorLeaf", "Dado_Band"]) {
    const r = await page.evaluate(async (n) => {
      const nf = window.__nightfall; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const found = [];
      const walk = (e) => { if (e.name === n) found.push(e); for (const ch of e.children) walk(ch); };
      walk(nf.app.root);
      for (const f of found) f.enabled = false;
      for (let i = 0; i < 3; i += 1) { window.__pose(); nf.step(1 / 60, 2); await wait(20); }
      return { name: n, hidden: found.length };
    }, name);
    await page.screenshot({ path: `/downloads/b4-hide-${name}.png` });
    await page.evaluate(async (n) => {
      const nf = window.__nightfall; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const walk = (e) => { if (e.name === n) e.enabled = true; for (const ch of e.children) walk(ch); };
      walk(nf.app.root);
      for (let i = 0; i < 2; i += 1) { window.__pose(); nf.step(1 / 60, 2); await wait(15); }
    }, name);
    console.log(`[hide] ${JSON.stringify(r)}`);
  }
  const mat = await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    let wall = null;
    const walk = (e) => { if (!wall && /^Corridor_PanelJoint_-1_0$/.test(e.name)) wall = e; for (const ch of e.children) walk(ch); };
    walk(nf.app.root);
    if (!wall) return { error: "no wall" };
    const mi = wall.render.meshInstances[0];
    const m = mi.material;
    m.diffuse = new pc.Color(1, 0, 0); m.update();
    const r = nf.app.renderer;
    const batches = r?.batches ?? nf.app.batches ?? [];
    let inBatches = 0;
    for (const b of batches) for (const bm of (b.meshInstances ?? [])) if (bm.material?.name === m.name) inBatches += 1;
    for (let i = 0; i < 3; i += 1) { window.__pose(); nf.step(1 / 60, 2); await wait(20); }
    return { material: m.name, batches: batches.length, instancesSharingNameInBatches: inBatches, batchApi: !!r?.batches };
  });
  console.log(`[mat] ${JSON.stringify(mat)}`);
  await page.screenshot({ path: "/downloads/b4-mat-entity.png" });
} finally { await browser.close(); server.close(); }
