/** Counts the lights the scene creates, the lights each layer actually lists, and what the
 *  clustered-lighting parameters say, at the shipping torch. Numbers only, no pixels. */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist-harness");
const PORT = 4187;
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
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?lc=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 60000 });
  const out = await page.evaluate(() => {
    const nf = window.__nightfall;
    const app = nf.app ?? nf.pc?.app;
    const scene = app.scene;
    const lp = scene.lightingParams ?? scene._lightingParams ?? null;
    const byType = {};
    const list = [];
    let total = 0;
    app.root.forEach((e) => {
      const l = e.light;
      if (!l) return;
      total += 1;
      const k = `${l.type}`;
      byType[k] = byType[k] ?? { created: 0, enabled: 0, castShadows: 0 };
      byType[k].created += 1;
      if (l.enabled) byType[k].enabled += 1;
      if (l.castShadows) byType[k].castShadows += 1;
      list.push({ name: e.name, type: l.type, enabled: l.enabled, intensity: +(l.intensity ?? 0).toFixed(2), range: +(l.range ?? 0).toFixed(2), shadows: !!l.castShadows, layer: e.layers?.[0] ?? null, inScene: !!e.enabled });
    });
    const layers = {};
    for (const name of ["World", "Skybox", "Fog", "Depth", "UI"]) {
      const L = scene.layers.getLayerByName(name);
      if (!L) continue;
      let cl = 0, nc = 0;
      try { cl = L.getLightList(true)?.length ?? 0; nc = L.getLightList(false)?.length ?? 0; } catch {}
      layers[name] = { clustered: cl, nonClustered: nc, enabled: L.enabled };
    }
    const fl = nf.flashlight;
    let torch = null;
    try {
      const ent = fl.entity ?? fl.lightEntity ?? null;
      const c = ent?.light;
      torch = { hasEntity: !!ent, name: ent?.name, type: c?.type, enabled: c?.enabled, intensity: c?.intensity, range: c?.range, inner: c?.innerConeAngle, outer: c?.outerConeAngle, shadows: !!c?.castShadows, layers: ent?.layers?.slice?.(), parent: ent?.parent?.name, on: fl.isOn };
    } catch (e) { torch = { error: String(e).slice(0, 120) }; }
    return { clustered: scene.clusteredLightingEnabled, engine: window.pc?.version ?? null, hasParams: !!lp, cells: lp ? lp.cells?.toArray?.() : null, maxLightsPerCell: lp ? lp.maxLightsPerCell : null, total, byType, layers, torch, named: list.filter((l) => /torch|flash|spot|flight|service/i.test(l.name ?? "")).slice(0, 20), firstFew: list.slice(0, 6) };
  });
  console.log(JSON.stringify(out, null, 2));
} finally { await browser.close(); server.close(); }
