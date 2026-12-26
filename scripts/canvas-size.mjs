/** What resolution does the game actually render at? The line and the values, not an argument. */
import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve("dist-harness"); const PORT = 4313;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  for (const [w, h, dpr] of [[873, 393, 2.75]]) {
    const page = await browser.newPage();
    await page.setViewport({ width: w, height: h, deviceScaleFactor: dpr });
    await page.goto(`http://127.0.0.1:${PORT}/?cs=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 90000 });
    await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });
    const info = await page.evaluate(async () => {
      const nf = window.__nightfall; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      for (let i = 0; i < 10; i += 1) { nf.step(1 / 60, 2); await wait(20); }
      const dev = nf.app.graphicsDevice;
      const c = dev.canvas;
      return {
        inner: [window.innerWidth, window.innerHeight],
        dpr: window.devicePixelRatio,
        cssCanvas: [c.clientWidth, c.clientHeight],
        backingStore: [c.width, c.height],
        maxPixelRatio: dev.maxPixelRatio ?? null,
        appMaxPixelRatio: nf.app.maxPixelRatio ?? null,
        fillMode: nf.app.fillMode ?? null,
        resolution: nf.app.resolution ?? null
      };
    });
    console.log(`[canvas] viewport ${w}x${h} dpr ${dpr} -> ${JSON.stringify(info)}`);
    await page.close();
  }
} finally { await browser.close(); server.close(); }
