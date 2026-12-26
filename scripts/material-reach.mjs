/** Does a material edit reach the pixel? Tint one entity's instance, shoot, then tint every instance
 *  that shares the material name including any batch, shoot again, and compare. The answer decides
 *  whether the materials lane can edit what is drawn. */
import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve("dist-harness"); const PORT = 4303;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?mr=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });
  const info = await page.evaluate(async () => {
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
    let target = null;
    const walk = (e) => { if (!target && e.name === "CircuitPanel_Board") target = e; for (const ch of e.children) walk(ch); };
    walk(nf.app.root);
    if (!target) return { error: "no board" };
    const mi = target.render.meshInstances[0];
    window.__target = target;
    window.__matName = mi.material?.name ?? "(unnamed)";
    return { board: target.name, material: window.__matName, instancesOnEntity: target.render.meshInstances.length, batches: (nf.app.renderer?.batches ?? []).length };
  });
  console.log(`[mat] ${JSON.stringify(info)}`);
  await page.screenshot({ path: "/downloads/mr-base.png" });
  await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const mi = window.__target.render.meshInstances[0];
    mi.material.diffuse = new pc.Color(1, 0, 0);
    mi.material.emissive = new pc.Color(1, 0, 0);
    mi.material.update();
    for (let i = 0; i < 3; i += 1) { window.__pose(); nf.step(1 / 60, 2); await wait(20); }
  });
  await page.screenshot({ path: "/downloads/mr-entity.png" });
  const all = await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const name = window.__matName;
    let touched = 0;
    const tint = (m) => { if (!m) return; m.diffuse = new pc.Color(1, 0, 0); m.emissive = new pc.Color(1, 0, 0); m.update(); touched += 1; };
    const walk = (e) => { const mis = e.render?.meshInstances; if (mis) for (const m of mis) if ((m.material?.name ?? "(unnamed)") === name) tint(m.material); for (const ch of e.children) walk(ch); };
    walk(nf.app.root);
    for (let i = 0; i < 3; i += 1) { window.__pose(); nf.step(1 / 60, 2); await wait(20); }
    return { touched };
  });
  console.log(`[mat] tinted ${JSON.stringify(all)}`);
  await page.screenshot({ path: "/downloads/mr-all.png" });
} finally { await browser.close(); server.close(); }
