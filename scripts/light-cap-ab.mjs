/** Does a light in this build change pixels? Same frame three times: the room's own fitting at
 *  its shipped intensity, the same fitting at 6, and the player's torch beam forced on. */
import puppeteer from "puppeteer-core";
import sharp from "sharp";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
const DIR = path.resolve("dist-harness");
const PORT = 4188;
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
const md5 = (f) => createHash("md5").update(require$buf(f)).digest("hex");
function require$buf(f) { return globalThis.__buf?.[f]; }
const shoot = async (page, name) => {
  const f = `/downloads/lightcap-${name}.png`;
  await page.screenshot({ path: f });
  const st = await sharp(f).greyscale().stats();
  const buf = await readFile(f);
  return { file: f, mean: +st.channels[0].mean.toFixed(2), md5: createHash("md5").update(buf).digest("hex").slice(0, 12) };
};
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?ab=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 60000 });
  const setup = await page.evaluate(() => {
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
    nf.app.root.forEach((e) => { if (e.light) found[e.name] = e; });
    window.__l = found;
    return { names: Object.keys(found).length, room: !!found.ServicePassage_Light, beam: !!found.PlayerFlashlightBeam };
  });
  const a = await shoot(page, "a-room");
  await page.evaluate(() => { window.__l.ServicePassage_Light.light.intensity = 6; for (let i = 0; i < 4; i += 1) window.__nightfall.step(1 / 60, 2); });
  const b = await shoot(page, "b-room6");
  await page.evaluate(() => { window.__l.ServicePassage_Light.light.intensity = 0.24; const e = window.__l.PlayerFlashlightBeam; e.enabled = true; if (e.light) e.light.enabled = true; for (let i = 0; i < 4; i += 1) window.__nightfall.step(1 / 60, 2); });
  const c = await shoot(page, "c-beam");
  console.log(JSON.stringify({ setup, a, b, c, changedIntensity: a.md5 !== b.md5, changedBeam: a.md5 !== c.md5 }, null, 2));
} finally { await browser.close(); server.close(); }
