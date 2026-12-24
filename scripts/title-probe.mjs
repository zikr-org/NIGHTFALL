/** Which element actually draws the doubled title.
 *
 *  Reading the markup says several elements could own that line. This asks the renderer: walk a grid
 *  of points across the top band, take elementFromPoint at each, and report the distinct elements
 *  with their text, rect and computed font. Whatever the pixels belong to will be in that list, and
 *  anything that only looks like a candidate will not be.
 */
import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve(process.argv[2] ?? "dist"); const PORT = 4305;
const VW = Number(process.argv[3] ?? 480); const VH = Number(process.argv[4] ?? 270);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2", ".jpg": "image/jpeg" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: VW, height: VH });
  await page.goto(`http://127.0.0.1:${PORT}/?tp=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await new Promise((r) => setTimeout(r, 7000));
  await page.mouse.click(Math.round(VW / 2), Math.round(VH * 0.75));
  await new Promise((r) => setTimeout(r, 3000));
  const out = await page.evaluate(({ VW, VH }) => {
    // The HUD is pointer-events: none so the touch layer gets every touch, which also means
    // elementFromPoint skips its text. For the duration of this probe every element is hittable.
    const probe = document.createElement("style");
    probe.textContent = "* { pointer-events: auto !important; }";
    document.head.appendChild(probe);
    const seen = new Map();
    for (let y = 8; y < Math.min(VH * 0.35, 140); y += 4) {
      for (let x = 8; x < VW - 8; x += 6) {
        const el = document.elementFromPoint(x, y);
        if (!el) continue;
        const key = `${el.tagName}#${el.id}.${el.className}`;
        if (seen.has(key)) { seen.get(key).hits += 1; continue; }
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        seen.set(key, {
          key, hits: 1, text: (el.textContent || "").trim().slice(0, 60),
          rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
          font: `${s.fontSize}/${s.letterSpacing}/${s.fontWeight}`, dir: s.direction,
          opacity: s.opacity, display: s.display, zIndex: s.zIndex
        });
      }
    }
    return [...seen.values()].sort((a, b) => b.hits - a.hits).slice(0, 8);
  }, { VW, VH });
  for (const o of out) console.log(`[title] ${o.hits.toString().padStart(3)} hits  ${o.key.slice(0, 46)}  rect ${JSON.stringify(o.rect)}  font ${o.font} dir ${o.dir} z ${o.zIndex}  "${o.text}"`);
  await page.screenshot({ path: `/downloads/title-probe-${VW}x${VH}.png` });
  console.log("[title] shot");
} finally { await browser.close(); server.close(); }
