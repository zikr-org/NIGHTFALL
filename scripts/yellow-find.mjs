/** Name every mesh instance on the patient whose material is yellow, with its screen position. */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist-harness"); const PORT = 4257;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?yf=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 60000 });
  const info = await page.evaluate(async () => {
    const nf = window.__nightfall;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const models = nf.monsters.models;
    const id = "patient";
    const def = models.definitions.find((d) => d.id === id);
    const p = def.spawn ?? def.position ?? { x: 0, y: 0, z: 0 };
    nf.player.setPosition(p.x, (p.y ?? 0) + 0.9, (p.z ?? 0) + 3.46);
    for (let i = 0; i < 100; i += 1) { await wait(250); if (models.loaded.has(id)) break; }
    try { nf.monsters.wake(id); } catch (e) {}
    const entry = models.loaded.get(id);
    for (let i = 0; i < 30; i += 1) { nf.step(1 / 60, 2); await wait(25); }
    const rows = [];
    entry.model.forEach((n) => {
      const mis = n.render?.meshInstances;
      if (!mis) return;
      for (const mi of mis) {
        const mat = mi.material;
        const d = mat?.diffuse;
        const e = mat?.emissive;
        rows.push({
          node: n.name,
          mesh: mi.mesh?.name ?? null,
          material: mat?.name ?? null,
          diffuse: d ? [+d.r.toFixed(2), +d.g.toFixed(2), +d.b.toFixed(2)] : null,
          emissive: e ? [+e.r.toFixed(2), +e.g.toFixed(2), +e.b.toFixed(2)] : null,
          emissiveIntensity: mat?.emissiveIntensity ?? null,
          hasMap: !!mat?.diffuseMap,
          tris: mi.mesh?.primitive?.[0]?.count ? mi.mesh.primitive[0].count / 3 : null,
        });
      }
    });
    return { count: rows.length, rows };
  });
  console.log(JSON.stringify(info, null, 1));
} finally { await browser.close(); server.close(); }
