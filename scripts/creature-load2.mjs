import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist-harness"); const PORT = 4205;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage(); await page.setViewport({ width: 320, height: 180 });
  await page.goto(`http://127.0.0.1:${PORT}/?cl2=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 60000 });
  console.log(JSON.stringify(await page.evaluate(() => {
    const nf = window.__nightfall;
    const models = nf.monsters.models;
    const log = [];
    for (const d of models.definitions) {
      const p = d.spawn ?? d.position ?? d.origin;
      if (!p) continue;
      const v = Array.isArray(p) ? { x: p[0], y: p[1], z: p[2] } : p;
      nf.player.setPosition(v.x, (v.y ?? 0) + 0.9, (v.z ?? 0) + 2.5);
      const set = nf.player.getPosition();
      for (let i = 0; i < 120; i += 1) nf.step(1 / 60, 2);
      const after = nf.player.getPosition();
      log.push({ id: d.id, setTo: [+set.x.toFixed(2), +set.y.toFixed(2), +set.z.toFixed(2)], after: [+after.x.toFixed(2), +after.y.toFixed(2), +after.z.toFixed(2)], loaded: models.loaded.has(d.id), distToSpawn: +Math.hypot(after.x - v.x, after.z - (v.z ?? 0)).toFixed(2) });
    }
    return { log, loadedKeys: [...models.loaded.keys()], runtimeIds: (nf.monsters.runtime ?? []).map((r) => r.definition?.id ?? r.id ?? null) };
  }), null, 2));
} finally { await browser.close(); server.close(); }
