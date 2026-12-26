/** Find the pose that shows the black rectangle, then name what is under those pixels by hiding
 *  candidates one at a time and comparing the frames. AABB ray picking returned the architecture
 *  kit's merged meshes at negative distances, which names nothing, so this is hide-and-show only. */
import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve("dist-harness"); const PORT = 4297;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
const YAW = [[0, -26], [0, 4], [14, -14], [-14, -14]]; // look targets: down the run, back up it, and both side walls
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?ib=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });
  await page.evaluate(async () => {
    const nf = window.__nightfall; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    nf.followCamera.update = () => {};
    nf.player.setPosition(0, -60, 0);
    const fl = nf.flashlight;
    if (fl) { fl.acquire(); fl.setSuppressed(false); if (!fl.isOn) fl.cycle(); }
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
      el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
    }
    for (let i = 0; i < 10; i += 1) { nf.step(1 / 60, 2); await wait(25); }
  });
  for (let k = 0; k < YAW.length; k += 1) {
    await page.evaluate(async (t) => {
      const nf = window.__nightfall; const pc = nf.pc; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      for (let i = 0; i < 6; i += 1) {
        nf.camera.setPosition(0, 1.6, -14);
        nf.camera.lookAt(new pc.Vec3(t[0], 1.5, t[1]));
        if (nf.flashlight?.light) nf.flashlight.light.intensity = 1.8;
        nf.step(1 / 60, 2); await wait(25);
      }
    }, YAW[k]);
    await page.screenshot({ path: `/downloads/pose-${k}.png` });
  }
  // candidates: anything with geometry near the corridor axis in that stretch
  const cands = await page.evaluate(() => {
    const nf = window.__nightfall;
    const out = [];
    const walk = (e) => {
      if (e.render?.meshInstances?.length) {
        const p = e.getPosition();
        if (Math.abs(p.x) < 4 && p.z > -32 && p.z < -13 && p.y > -0.5 && p.y < 3.4 && !/^Light_|Fixture|bezel|panel|hot$/.test(e.name)) out.push({ name: e.name, x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) });
      }
      for (const ch of e.children) walk(ch);
    };
    walk(nf.app.root);
    return out.slice(0, 40);
  });
  console.log(`[cands] ${JSON.stringify(cands)}`);
} finally { await browser.close(); server.close(); }
