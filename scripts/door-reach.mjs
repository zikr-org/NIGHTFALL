/** Why is the lower-store door not the target? Prints every input the ranking uses, for every
 *  pickup within reach, from the player's own camera. */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist-harness"); const PORT = 4233;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage(); await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?dr=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 60000 });
  const out = await page.evaluate(async () => {
    const nf = window.__nightfall;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    nf.player.setPosition(-1.2, -2.3, -50.8);
    nf.player.setEulerAngles(0, 90, 0);
    for (let i = 0; i < 40; i += 1) { nf.step(1 / 60, 2); await wait(30); }
    const cam = nf.camera.getPosition();
    const fwd = nf.camera.forward.clone().normalize();
    const pp = nf.player.getPosition();
    const rows = [];
    const pickups = nf.pickups ?? nf.level?.pickups ?? null;
    const list = pickups ? [...pickups] : [];
    for (const t of list) {
      if (!t.entity) continue;
      const tp = t.entity.getPosition();
      const d = tp.distance(pp);
      const to = tp.clone().sub(cam);
      const dist = to.length();
      const dir = to.clone().mulScalar(1 / dist);
      const dot = dir.dot(fwd);
      const angle = (Math.acos(Math.min(1, Math.max(-1, dot))) * 180) / Math.PI;
      rows.push({ id: t.id, playerDistance: +d.toFixed(2), camDistance: +dist.toFixed(2), dot: +dot.toFixed(3), angle: +angle.toFixed(1), reach: d <= 3.25, inFront: dot > 0, angleOk: angle <= 60, score: +(angle + d * 4).toFixed(2) });
    }
    rows.sort((a, b) => a.score - b.score);
    return { camera: cam.toArray().map((v) => +v.toFixed(2)), forward: fwd.toArray().map((v) => +v.toFixed(2)), player: pp.toArray().map((v) => +v.toFixed(2)), count: rows.length, rows: rows.slice(0, 8) };
  });
  console.log(JSON.stringify(out, null, 2));
} finally { await browser.close(); server.close(); }
