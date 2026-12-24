/** Which creatures load, and where, as the player walks the level? Teleports the player to each
 *  definition's own spawn and reports whether that creature ends up in `loaded`. */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist-harness"); const PORT = 4203;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage(); await page.setViewport({ width: 320, height: 180 });
  await page.goto(`http://127.0.0.1:${PORT}/?cl=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 60000 });
  console.log(JSON.stringify(await page.evaluate(() => {
    const nf = window.__nightfall;
    const models = nf.monsters.models;
    const defs = models.definitions.map((d) => ({ id: d.id, keys: Object.keys(d), spawn: d.spawn ?? d.position ?? d.origin ?? null }));
    const before = [...models.loaded.keys()];
    const tries = [];
    for (const d of models.definitions) {
      const p = d.spawn ?? d.position ?? d.origin;
      if (!p) continue;
      const v = Array.isArray(p) ? { x: p[0], y: p[1], z: p[2] } : p;
      nf.player.setPosition(v.x, (v.y ?? 0) + 0.9, (v.z ?? 0) + 3);
      for (let i = 0; i < 90; i += 1) nf.step(1 / 60, 2);
      const entry = models.loaded.get(d.id);
      const t = entry?.model?.getWorldTransform().getTranslation();
      tries.push({ id: d.id, loaded: !!entry, world: t ? [+t.x.toFixed(2), +t.y.toFixed(2), +t.z.toFixed(2)] : null, spawn: v });
    }
    return { defs, before, after: [...models.loaded.keys()], tries };
  }), null, 2));
} finally { await browser.close(); server.close(); }
