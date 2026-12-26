/** Pose-1 is the frame with the black rectangle (49.3% of the centre below 8). Name what is under it
 *  by hiding one candidate at a time and keeping the frame: the removal that changes those pixels is
 *  the thing that was drawn there. */
import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve("dist-harness"); const PORT = 4299;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?ic=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });
  const cands = await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    nf.followCamera.update = () => {};
    nf.player.setPosition(0, -60, 0);
    const fl = nf.flashlight;
    if (fl) { fl.acquire(); fl.setSuppressed(false); if (!fl.isOn) fl.cycle(); }
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
      el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
    }
    const pose = () => { nf.camera.setPosition(0, 1.6, -14); nf.camera.lookAt(new pc.Vec3(0, 1.5, 4)); };
    for (let i = 0; i < 8; i += 1) { pose(); if (fl?.light) fl.light.intensity = 1.8; nf.step(1 / 60, 2); await wait(25); }
    const out = [];
    const walk = (e) => {
      if (e.render?.meshInstances?.length) {
        const p = e.getPosition();
        if (Math.abs(p.x) < 5 && p.z > -22 && p.z < 6 && p.y > -0.5 && p.y < 3.6 && !/Fixture|bezel|panel|hot$/.test(e.name)) out.push({ name: e.name, x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) });
      }
      for (const ch of e.children) walk(ch);
    };
    walk(nf.app.root);
    window.__pose = pose;
    return out;
  });
  console.log(`[cands] ${JSON.stringify(cands)}`);
  const list = cands.slice(0, 10);
  for (let i = 0; i < list.length; i += 1) {
    const r = await page.evaluate(async (name) => {
      const nf = window.__nightfall; const pc = nf.pc; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      let t = null;
      const walk = (e) => { if (!t && e.name === name) t = e; for (const ch of e.children) walk(ch); };
      walk(nf.app.root);
      if (!t) return { error: "missing" };
      t.enabled = false;
      for (let i = 0; i < 3; i += 1) { nf.camera.setPosition(0, 1.6, -14); nf.camera.lookAt(new pc.Vec3(0, 1.5, 4)); nf.step(1 / 60, 2); await wait(20); }
      return { hidden: name };
    }, list[i].name);
    await page.screenshot({ path: `/downloads/cand-${i}.png` });
    await page.evaluate(async (name) => {
      const nf = window.__nightfall; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      let t = null;
      const walk = (e) => { if (!t && e.name === name) t = e; for (const ch of e.children) walk(ch); };
      walk(nf.app.root);
      if (t) t.enabled = true;
      for (let i = 0; i < 2; i += 1) { nf.camera.setPosition(0, 1.6, -14); nf.camera.lookAt(new nf.pc.Vec3(0, 1.5, 4)); nf.step(1 / 60, 2); await wait(15); }
    }, list[i].name);
    console.log(`[cand ${i}] ${list[i].name}`);
  }
  await page.evaluate(async () => { const nf = window.__nightfall; const wait = (ms) => new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 3; i += 1) { nf.camera.setPosition(0, 1.6, -14); nf.camera.lookAt(new nf.pc.Vec3(0, 1.5, 4)); nf.step(1 / 60, 2); await wait(20); } });
  await page.screenshot({ path: "/downloads/cand-base.png" });
} finally { await browser.close(); server.close(); }
