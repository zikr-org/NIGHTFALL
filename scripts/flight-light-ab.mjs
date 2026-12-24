/** The flight from integration's pose at two intensities of the same fitting: the shipped value
 *  and the corridor value it inherited. One boot, one camera, one step count, intensity the only
 *  variable - and the intensity read back out of the running scene before each frame. */
import puppeteer from "puppeteer-core";
import sharp from "sharp";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
const DIR = path.resolve("dist-harness");
const PORT = 4189;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent((req.url ?? "/").split("?")[0]);
  const file = path.join(DIR, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); }
});
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
const shoot = async (page, name) => {
  const f = `/downloads/flight-light-${name}.png`;
  await page.screenshot({ path: f });
  const st = await sharp(f).greyscale().stats();
  const buf = await readFile(f);
  const px = await sharp(f).greyscale().raw().toBuffer();
  let dark = 0; for (const v of px) if (v < 15) dark += 1;
  return { file: f, mean: +st.channels[0].mean.toFixed(2), median: st.channels[0].median, darkPct: +(100 * dark / px.length).toFixed(1), md5: createHash("md5").update(buf).digest("hex").slice(0, 12) };
};
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?ab=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 60000 });
  const pose = await page.evaluate(() => {
    const nf = window.__nightfall;
    nf.player.setPosition(0, -2.3, -24);
    nf.followCamera.update = () => {};
    nf.camera.setPosition(0, 0.35, -15.2);
    nf.camera.lookAt(new nf.pc.Vec3(0, -3.1, -21.0));
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
      el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
    }
    for (let i = 0; i < 120; i += 1) nf.step(1 / 60, 2);
    const found = {};
    nf.app.root.forEach((e) => { if (e.light && /ServicePassage/.test(e.name)) found[e.name] = e; });
    window.__s = found;
    const read = () => Object.fromEntries(Object.entries(found).map(([n, e]) => [n, { intensity: e.light.intensity, range: e.light.range, entity: e.enabled, component: e.light.enabled }]));
    return { shipped: read(), camera: nf.camera.getPosition().toArray().map((v) => +v.toFixed(2)) };
  });
  const a = await shoot(page, "055");
  const set = await page.evaluate(() => {
    const e = window.__s.ServicePassage_Light;
    e.light.intensity = 0.24;
    for (let i = 0; i < 4; i += 1) window.__nightfall.step(1 / 60, 2);
    return { intensity: e.light.intensity, entity: e.enabled, component: e.light.enabled };
  });
  const b = await shoot(page, "024");
  console.log(JSON.stringify({ pose, set, at055: a, at024: b, differ: a.md5 !== b.md5 }, null, 2));
} finally { await browser.close(); server.close(); }
