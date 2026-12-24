import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist-harness"); const PORT = 4207;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage(); await page.setViewport({ width: 320, height: 180 });
  const failed = [];
  page.on("requestfailed", (r) => failed.push({ url: r.url().slice(-60), err: r.failure()?.errorText }));
  page.on("response", (r) => { if (/\.glb/.test(r.url())) failed.push({ glb: r.url().slice(-40), status: r.status() }); });
  await page.goto(`http://127.0.0.1:${PORT}/?en=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 60000 });
  const before = await page.evaluate(() => ({ deferred: window.__nightfall.monsters.models.deferredCount, loaded: [...window.__nightfall.monsters.models.loaded.keys()], urls: window.__nightfall.monsters.models.definitions.map((d) => ({ id: d.id, url: d.modelUrl ?? d.url ?? null })) }));
  const forced = await page.evaluate(async () => {
    const models = window.__nightfall.monsters.models;
    const out = {};
    for (const id of ["patient", "crawler", "warden", "zombie", "stalker"]) {
      try { models.ensureLoaded(id); } catch (e) { out[id] = String(e).slice(0, 120); }
    }
    for (let i = 0; i < 180; i += 1) window.__nightfall.step(1 / 60, 2);
    return { after: [...models.loaded.keys()], deferred: models.deferredCount, out };
  });
  console.log(JSON.stringify({ before, forced, glbFailures: failed.filter((f) => f.status && f.status !== 200) }, null, 2));
} finally { await browser.close(); server.close(); }
