import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist-harness"); const PORT = 4223;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage(); await page.setViewport({ width: 320, height: 180 });
  await page.goto(`http://127.0.0.1:${PORT}/?k=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall", { timeout: 60000 });
  console.log(JSON.stringify(await page.evaluate(() => {
    const nf = window.__nightfall;
    const out = { keys: Object.keys(nf) };
    const c = nf.companion;
    out.companion = c ? { keys: Object.keys(c), isPresent: c.isPresent ?? null } : null;
    const lvl = nf.level ?? null;
    out.level = lvl ? { keys: Object.keys(lvl).slice(0, 20), door: !!lvl.lowerStoreDoor, doorPos: lvl.lowerStoreDoor?.getPosition().toArray().map((v) => +v.toFixed(2)) } : null;
    out.button = !!document.querySelector("#interact-action");
    return out;
  }), null, 2));
} finally { await browser.close(); server.close(); }
