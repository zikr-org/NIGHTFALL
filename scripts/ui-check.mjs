/** What the player actually sees, and where the boxes are.
 *
 *  Records the rectangles of the chapter card, its paragraph, the vitals rows and the companion tag,
 *  takes a frame while the card is up and another after its timer has run, and prints the overlap
 *  between the card's paragraph and the vitals. A card that overlaps a bar is not a timing bug; the
 *  timer is 7.5 s and it is doing its job.
 */
import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve(process.argv[2] ?? "dist"); const PORT = 4303;
const VW = Number(process.argv[3] ?? 480); const VH = Number(process.argv[4] ?? 270);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2", ".jpg": "image/jpeg" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { try { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } catch { res.writeHead(404); res.end("no"); } } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
const rects = () => {
  const ids = ["chapter-card", "chapter-card-line", "chapter-card-title", "vitals", "objective-block", "companion-line", "companion-line-tag", "voice-mode", "hud"];
  const out = {};
  for (const id of ids) {
    const el = document.getElementById(id);
    if (!el) continue;
    const r = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    out[id] = { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), shown: style.display !== "none" && style.visibility !== "hidden" && Number(style.opacity) > 0.01 && r.width > 0 };
  }
  return out;
};
try {
  const page = await browser.newPage();
  await page.setViewport({ width: VW, height: VH });
  await page.goto(`http://127.0.0.1:${PORT}/?ui=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await new Promise((r) => setTimeout(r, 12000));
  await page.mouse.click(Math.round(VW / 2), Math.round(VH * 0.75));
  await new Promise((r) => setTimeout(r, 2500));
  const early = await page.evaluate(rects);
  await page.screenshot({ path: `/downloads/ui-card-up-${VW}x${VH}.png` });
  await page.keyboard.down("w");
  await new Promise((r) => setTimeout(r, 1200));
  await page.keyboard.up("w");
  await new Promise((r) => setTimeout(r, 2000));
  const late = await page.evaluate(rects);
  await page.screenshot({ path: `/downloads/ui-card-gone-${VW}x${VH}.png` });
  console.log(`[ui] early ${JSON.stringify(early)}`);
  console.log(`[ui] late ${JSON.stringify(late)}`);
  const a = early["chapter-card-line"]; const v = early["vitals"];
  if (a && v) {
    const ox = Math.max(0, Math.min(a.x + a.w, v.x + v.w) - Math.max(a.x, v.x));
    const oy = Math.max(0, Math.min(a.y + a.h, v.y + v.h) - Math.max(a.y, v.y));
    console.log(`[ui] overlap chapter-line x vitals = ${ox} x ${oy} px`);
  }
  const cardEarly = early["chapter-card"]?.shown; const cardLate = late["chapter-card"]?.shown;
  console.log(`[ui] card shown early ${cardEarly} late ${cardLate}`);
} finally { await browser.close(); server.close(); }
