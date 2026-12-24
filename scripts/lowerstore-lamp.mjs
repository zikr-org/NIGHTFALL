import puppeteer from "puppeteer-core";
import sharp from "sharp";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist-harness"); const PORT = 4227;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage(); await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?ll=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 60000 });
  const info = await page.evaluate(async () => {
    const nf = window.__nightfall;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const found = [];
    nf.app.root.forEach((e) => { if (/LowerStore_Lamp|Yassin/i.test(e.name ?? "")) { const t = e.getWorldTransform().getTranslation(); found.push({ name: e.name, pos: [+t.x.toFixed(2), +t.y.toFixed(2), +t.z.toFixed(2)], light: e.light ? { i: e.light.intensity, r: e.light.range, enabled: e.light.enabled } : null, enabled: e.enabled }); } });
    // camera inside the store, looking at the made-up bed, player out of the way
    nf.player.setPosition(-3.0, -2.3, -52.3);
    nf.followCamera.update = () => {};
    nf.camera.setPosition(-4.2, -1.9, -52.3);
    nf.camera.lookAt(new nf.pc.Vec3(-6.4, -2.6, -52.3));
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
      el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
    }
    for (let i = 0; i < 20; i += 1) { nf.step(1 / 60, 2); await wait(30); }
    return { found, camera: nf.camera.getPosition().toArray().map((v) => +v.toFixed(2)) };
  });
  const file = "/downloads/lowerstore-interior.png";
  await page.screenshot({ path: file });
  const st = await sharp(file).greyscale().stats();
  console.log(JSON.stringify({ info, file, meanLuma: +st.channels[0].mean.toFixed(2) }, null, 2));
} finally { await browser.close(); server.close(); }
