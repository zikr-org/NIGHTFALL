/**
 * Which lights actually light the corridor, and where they sit.
 *
 *   node scripts/light-inventory.mjs dir:/built-dir
 *
 * The environment agent reports the addCeilingLight fittings three metres below the corridor
 * floor. This reads every light in the scene with its position and intensity, so the question
 * "what is the corridor's brightness coming from" is answered by the graph and not by the source.
 */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const dir = process.argv[2].slice(4);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".webp": "image/webp" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent(req.url.split("?")[0]);
  const file = path.join(dir, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { res.writeHead(404); res.end("no"); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
const page = await browser.newPage();
await page.setViewport({ width: 96, height: 144, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "domcontentloaded", timeout: 40000 });
for (let i = 0; i < 90; i++) {
  if (await page.evaluate(() => Boolean(window.__nightfall?.app)).catch(() => false)) break;
  await new Promise((r) => setTimeout(r, 1000));
}
const lights = await page.evaluate(() => {
  const nf = window.__nightfall;
  const out = [];
  nf.app.root.forEach((e) => {
    const l = e.light;
    if (!l) return;
    const p = e.getPosition();
    out.push({ name: e.name, type: l.type, x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), intensity: l.intensity, range: l.range, enabled: e.enabled && l.enabled });
  });
  return out;
});
const corridor = lights.filter((l) => Math.abs(l.x) <= 3.2 && l.z >= -15.5 && l.z <= 15.5);
console.log(`[lights] ${lights.length} lights in the scene, ${corridor.length} in the corridor box`);
console.log("[lights] corridor:");
for (const l of corridor) console.log(`  ${l.name} @${l.x},${l.y},${l.z} ${l.type} i=${l.intensity} r=${l.range} ${l.enabled ? "on" : "OFF"}`);
const low = lights.filter((l) => l.y < -2.5);
console.log(`[lights] ${low.length} lights below y -2.5 (the undercroft void):`);
for (const l of low.slice(0, 20)) console.log(`  ${l.name} @${l.x},${l.y},${l.z} i=${l.intensity} ${l.enabled ? "on" : "OFF"}`);
const on = lights.filter((l) => l.enabled && l.intensity > 0);
console.log(`[lights] ${on.length} of ${lights.length} enabled with intensity`);
await browser.close(); server.close();
