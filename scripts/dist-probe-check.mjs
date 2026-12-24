import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist"); const PORT = 4217;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  for (const q of ["", "?debug", "?debug=1"]) {
    const page = await browser.newPage(); await page.setViewport({ width: 320, height: 180 });
    const glbs = [];
    page.on("response", (r) => { if (/\.glb/.test(r.url())) glbs.push(r.status()); });
    await page.goto(`http://127.0.0.1:${PORT}/${q}`, { waitUntil: "domcontentloaded", timeout: 45000 });
    await new Promise((r) => setTimeout(r, 9000));
    const has = await page.evaluate(() => ({ nightfall: !!window.__nightfall, nfDebug: !!window.__nfDebug, keys: window.__nightfall ? Object.keys(window.__nightfall).slice(0, 12) : null }));
    console.log(JSON.stringify({ query: q || "(none)", ...has, glbRequests: glbs.length, glbStatuses: [...new Set(glbs)] }));
    await page.close();
  }
} finally { await browser.close(); server.close(); }
