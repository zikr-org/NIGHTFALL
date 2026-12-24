/** Same load question, but the event loop is allowed to turn: async loads cannot complete
 *  inside a synchronous step loop, which is what the previous probe did. */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist-harness"); const PORT = 4211;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage(); await page.setViewport({ width: 320, height: 180 });
  const logs = [];
  page.on("console", (m) => { const t = m.text(); if (/monsters/.test(t)) logs.push(t.slice(0, 150)); });
  await page.goto(`http://127.0.0.1:${PORT}/?l3=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 60000 });
  const out = await page.evaluate(async () => {
    const nf = window.__nightfall;
    const models = nf.monsters.models;
    const before = { loaded: [...models.loaded.keys()], deferred: models.deferredCount };
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const spots = models.definitions.map((d) => ({ id: d.id, p: d.spawn ?? d.position ?? d.origin })).filter((s) => s.p);
    const seen = [];
    for (const s of spots) {
      const v = Array.isArray(s.p) ? { x: s.p[0], y: s.p[1], z: s.p[2] } : s.p;
      nf.player.setPosition(v.x, (v.y ?? 0) + 0.9, (v.z ?? 0) + 2.5);
      for (let i = 0; i < 5; i += 1) { nf.step(1 / 60, 2); await wait(120); }
      await wait(900);
      nf.step(1 / 60, 2);
      seen.push({ id: s.id, loaded: models.loaded.has(s.id) });
    }
    await wait(600);
    return { before, seen, after: [...models.loaded.keys()], deferred: models.deferredCount, failed: [...(models.failed ?? [])] };
  });
  console.log(JSON.stringify({ out, logs: logs.slice(0, 14) }, null, 2));
} finally { await browser.close(); server.close(); }
