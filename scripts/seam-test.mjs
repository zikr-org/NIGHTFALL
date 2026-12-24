/** Is the vertical seam at the centre of the frame screen-space or world-space?
 *
 *  A clean vertical line at x = 240 of 480, lighter on one side, full height, is too central to be
 *  architecture. If it is a shadow cascade split or a post-process boundary it lives in screen space
 *  and stays at x = 240 when the camera moves; if it is geometry it stays at the same world place and
 *  slides across the frame. Two frames, one answer.
 *
 *  Production build, so no harness handle: the camera is moved by holding W, which is what a player
 *  does, and the two frames are compared by where the discontinuity sits.
 */
import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve(process.argv[2] ?? "dist"); const PORT = 4302;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2", ".jpg": "image/jpeg" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { try { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } catch { res.writeHead(404); res.end("no"); } } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?seam=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await new Promise((r) => setTimeout(r, 8000));
  // start play: the boot screen asks for one press
  await page.mouse.click(240, 200);
  await new Promise((r) => setTimeout(r, 4000));
  await page.screenshot({ path: "/downloads/seam-a.png" });
  await page.keyboard.down("w");
  await new Promise((r) => setTimeout(r, 1200));
  await page.keyboard.up("w");
  await new Promise((r) => setTimeout(r, 600));
  await page.screenshot({ path: "/downloads/seam-b.png" });
  console.log("[seam] shot seam-a and seam-b");
} finally { await browser.close(); server.close(); }
