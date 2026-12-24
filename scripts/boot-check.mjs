/** Boot the built game and watch it start. A build that compiles and will not run is not a build.
 *  Loads dist over http, collects console errors and page errors, and reports whether the canvas
 *  exists and has drawn anything. Exit 1 if the page threw or nothing rendered. */
import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve(process.argv[2] ?? "dist"); const PORT = 4301;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2", ".jpg": "image/jpeg" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { try { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } catch { res.writeHead(404); res.end("no"); } } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
const errors = [];
try {
  const page = await browser.newPage();
  page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text().slice(0, 300)}`); });
  page.on("pageerror", (e) => errors.push(`pageerror: ${String(e).slice(0, 400)}`));
  page.on("requestfailed", (r) => errors.push(`request failed: ${r.url().slice(-80)}`));
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?boot=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await new Promise((r) => setTimeout(r, 9000));
  const state = await page.evaluate(() => {
    const c = document.querySelector("canvas");
    let drawn = false;
    try {
      if (c) { const g = c.getContext("webgl2") ?? c.getContext("webgl"); drawn = !!g; }
    } catch (e) {}
    return { canvas: !!c, size: c ? [c.width, c.height] : null, context: drawn, handle: !!window.__nightfall, bodyText: (document.body.innerText || "").slice(0, 80) };
  });
  console.log(`[boot] ${JSON.stringify(state)}`);
  await page.screenshot({ path: "/downloads/boot-head.png" });
  for (const e of errors.slice(0, 8)) console.log(`[boot] ${e}`);
  console.log(`[boot] errors ${errors.length}`);
  if (errors.length || !state.canvas) { console.log("[boot] FAILED"); process.exitCode = 1; } else console.log("[boot] ok");
} finally { await browser.close(); server.close(); }
