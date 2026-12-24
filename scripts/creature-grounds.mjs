/** Where every creature's meshes actually are, against the floor of the room it stands in.
 *  usage: node scripts/creature-grounds.mjs <label> */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist-harness"); const PORT = 4241;
const LABEL = process.argv[2] ?? "run";
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage(); await page.setViewport({ width: 320, height: 180 });
  await page.goto(`http://127.0.0.1:${PORT}/?cg=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 60000 });
  const out = await page.evaluate(async () => {
    const nf = window.__nightfall;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const models0 = nf.monsters.models;
    nf.monsters.loadAll();
    for (let i = 0; i < 160; i += 1) { await wait(250); if (models0.loaded.size >= 6 && models0.deferredCount === 0) break; }
    const rows = [];
    const models = nf.monsters.models;
    for (const [id, entry] of models.loaded.entries()) {
      let minY = Infinity, maxY = -Infinity, instances = 0;
      entry.model.forEach((n) => {
        const e = n;
        if (e.render?.meshInstances) for (const mi of e.render.meshInstances) {
          instances += 1;
          const bb = mi.aabb; if (!bb) continue;
          minY = Math.min(minY, bb.getMin().y); maxY = Math.max(maxY, bb.getMax().y);
        }
      });
      const host = entry.model.parent;
      const hy = host ? host.getWorldTransform().getTranslation(new nf.pc.Vec3()).y : null;
      rows.push({ id, hostY: hy === null ? null : +hy.toFixed(2), meshMinY: +minY.toFixed(2), meshMaxY: +maxY.toFixed(2), height: +(maxY - minY).toFixed(2), gap: hy === null ? null : +(minY - hy).toFixed(2), instances });
    }
    return rows;
  });
  console.log(JSON.stringify({ label: LABEL, rows: out }, null, 2));
} finally { await browser.close(); server.close(); }
