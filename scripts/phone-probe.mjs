/** Does the HUD fit a phone-shaped viewport?
 *
 *  Rectangles only, no frames: the question is whether anything is clipped, overlapping or off
 *  screen at the size the game actually runs at, and that is a DOM measurement. 480x270 is a harness
 *  proxy; 873x393 landscape is the phone the build ships to.
 */
import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve(process.argv[2] ?? "dist"); const PORT = 4307;
const VW = Number(process.argv[3] ?? 873); const VH = Number(process.argv[4] ?? 393);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2", ".jpg": "image/jpeg" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: VW, height: VH });
  await page.goto(`http://127.0.0.1:${PORT}/?pp=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await new Promise((r) => setTimeout(r, 12000));
  const out = await page.evaluate(({ VW, VH }) => {
    const ids = ["hud", "objective-block", "vitals", "threat-chip", "hud-controls", "chapter-card", "alert-lane"];
    const rects = {};
    for (const id of ids) {
      const el = document.getElementById(id);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      rects[id] = [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
    }
    const clip = [];
    for (const [id, [x, y, w, h]] of Object.entries(rects)) {
      if (x < 0 || y < 0 || x + w > VW + 1 || y + h > VH + 1) clip.push(`${id} ${JSON.stringify([x, y, w, h])}`);
    }
    const overlap = (a, b) => {
      const A = rects[a]; const B = rects[b]; if (!A || !B) return null;
      const ox = Math.max(0, Math.min(A[0] + A[2], B[0] + B[2]) - Math.max(A[0], B[0]));
      const oy = Math.max(0, Math.min(A[1] + A[3], B[1] + B[3]) - Math.max(A[1], B[1]));
      return [ox, oy];
    };
    const c = document.querySelector("canvas");
    return {
      viewport: [VW, VH], canvas: c ? [c.width, c.height] : null, rects, clipped: clip,
      overlaps: {
        "vitals x threat-chip": overlap("vitals", "threat-chip"),
        "vitals x hud-controls": overlap("vitals", "hud-controls"),
        "objective x hud-controls": overlap("objective-block", "hud-controls")
      },
      overflow: [...document.querySelectorAll("#objective-block *, #vitals *, #hud-controls *, #threat-chip *")]
        .filter((el) => el.children.length === 0 && (el.textContent || "").trim())
        .map((el) => ({ id: el.id || el.className || el.tagName, text: el.textContent.trim().slice(0, 24), box: Math.round(el.clientWidth), text_w: Math.round(el.scrollWidth), over: el.scrollWidth > el.clientWidth + 1 }))
        .filter((o) => o.over),
      status: document.getElementById("status")?.textContent?.trim().slice(0, 40) ?? null
    };
  }, { VW, VH });
  console.log(`[phone] ${JSON.stringify(out)}`);
} finally { await browser.close(); server.close(); }
