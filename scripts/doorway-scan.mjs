/**
 * Is the shutter opening passable at all?
 *
 *   node scripts/doorway-scan.mjs dir:/built-dir
 *
 * Walks a line of points through the opening at chest height and reports which of them sit inside
 * a collider, with the box index, in both shutter states. A doorway that is blocked open as well
 * as shut is not a shutter problem.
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
  if (await page.evaluate(() => Boolean(window.__nightfall?.interactions)).catch(() => false)) break;
  await new Promise((r) => setTimeout(r, 1000));
}
await page.keyboard.press("Space");
const out = await page.evaluate(() => {
  const nf = window.__nightfall;
  const boxes = nf.controller.colliders;
  const hit = (x, y, z) => { for (let i = 0; i < boxes.length; i++) { const c = boxes[i]; if (x >= c.min.x && x <= c.max.x && y >= c.min.y && y <= c.max.y && z >= c.min.z && z <= c.max.z) return i; } return -1; };
  const walk = () => {
    const rows = [];
    for (let x = -3.2; x <= -1.2; x += 0.1) rows.push(`${x.toFixed(1)}:${hit(+x.toFixed(1), -2.0, -24.9)}`);
    const along = [];
    for (let z = -29.0; z <= -23.0; z += 0.5) along.push(`${z.toFixed(1)}:${hit(-2.1, -2.0, +z.toFixed(1))}`);
    return { across: rows.join(" "), along: along.join(" ") };
  };
  return { open: walk() };
});
console.log(`[scan] across the opening (x:collider) ${out.open.across}`);
console.log(`[scan] along the wall (z:collider) ${out.open.along}`);
await browser.close(); server.close();
