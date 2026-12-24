/** Where is each creature, and is anything about it set not to draw? Numbers only. */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist-harness");
const PORT = 4197;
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
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 320, height: 180 });
  await page.goto(`http://127.0.0.1:${PORT}/?cw=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 60000 });
  const out = await page.evaluate(() => {
    const nf = window.__nightfall;
    const rows = [];
    for (const entry of nf.monsters.models.loaded.values()) {
      const t = entry.model.getWorldTransform().getTranslation();
      let inst = 0, vis = 0, layers = new Set(), disabledNodes = 0;
      entry.model.forEach((n) => {
        if (n.render?.meshInstances) {
          inst += n.render.meshInstances.length;
          for (const m of n.render.meshInstances) { if (m.visible) vis += 1; layers.add(m.layer?.name ?? "?"); }
        }
        if (n.render && n.render.enabled === false) disabledNodes += 1;
      });
      rows.push({
        id: entry.id ?? null, state: entry.state ?? null, enabled: entry.model.enabled,
        parent: entry.model.parent?.name ?? null, world: [+t.x.toFixed(2), +t.y.toFixed(2), +t.z.toFixed(2)],
        local: entry.model.getLocalPosition().toArray().map((v) => +v.toFixed(2)),
        groundBaseY: entry.groundBaseY ?? null, instances: inst, visibleInstances: vis,
        layers: [...layers], disabledNodes, clips: entry.anim?.assets ? Object.keys(entry.anim.assets) : null,
        animPlaying: entry.anim?.playing ?? null
      });
    }
    const cam = nf.camera.getPosition();
    return { count: rows.length, rows, camera: [+cam.x.toFixed(2), +cam.y.toFixed(2), +cam.z.toFixed(2)], player: nf.player.getPosition().toArray().map((v) => +v.toFixed(2)), layerNames: nf.app.scene.layers.layerList.map((l) => l.name) };
  });
  console.log(JSON.stringify(out, null, 2));
} finally { await browser.close(); server.close(); }
