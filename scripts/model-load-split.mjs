/**
 * Where a creature's load time goes, and what the frame is doing while it happens.
 *
 *   node scripts/model-load-split.mjs dir:/built-dir [seconds]
 *
 * Phone profile, headless. Captures the per-model "load cost" line MonsterModelSystem now
 * prints and samples real frame deltas from the moment the shell reports ready, bucketed by
 * second, so the window between "the building is up" and "the creatures are in it" is measured
 * rather than assumed.
 */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const dir = process.argv[2].slice(4);
const seconds = Number(process.argv[3] || 34);
// A small viewport is the control: if the load times collapse when the rasteriser has fewer
// pixels to fill, the seconds were the renderer blocking the thread, not the parse.
const size = (process.argv[4] || "320x480").split("x").map(Number);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".webp": "image/webp" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent(req.url.split("?")[0]);
  const file = path.join(dir, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { res.writeHead(404); res.end("no"); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${server.address().port}/`;
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
const page = await browser.newPage();
await page.setViewport({ width: size[0], height: size[1], deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const t0 = Date.now();
const lines = [];
page.on("console", (m) => {
  const t = m.text();
  if (/load cost|\[shell\]|\[monsters\].*(mesh|clips)/.test(t)) lines.push(`${Math.round((Date.now() - t0) / 100) / 10}s ${t}`);
});
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 40000 });
// Sample frame deltas from the page, tagged with the wall clock since navigation.
await page.evaluate(() => {
  window.__frames = [];
  const start = performance.now();
  let last = start;
  const tick = () => {
    const now = performance.now();
    window.__frames.push([Math.round(now - start), Math.round(now - last)]);
    last = now;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}).catch(() => {});
await new Promise((r) => setTimeout(r, seconds * 1000));
const frames = await page.evaluate(() => window.__frames ?? []).catch(() => []);
await browser.close(); server.close();

for (const line of lines) console.log(line);
const buckets = new Map();
for (const [t, d] of frames) {
  const b = Math.floor(t / 2000) * 2;
  if (!buckets.has(b)) buckets.set(b, []);
  buckets.get(b).push(d);
}
console.log("\nframe deltas, 2 s buckets (ms):");
for (const b of [...buckets.keys()].sort((a, z) => a - z)) {
  const v = buckets.get(b).sort((a, z) => a - z);
  const p = (q) => v[Math.min(v.length - 1, Math.floor(q * v.length))];
  console.log(`  ${String(b).padStart(3)}s  n=${String(v.length).padStart(3)}  p50 ${p(0.5)}  p95 ${p(0.95)}  max ${v[v.length - 1]}`);
}
