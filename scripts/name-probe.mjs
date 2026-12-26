/** Print every entity whose name matches an argument regex, with whether it carries a mesh.
 *  A census delta of N has to be nameable, and counting calls in the source is not naming them. */
import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const pattern = process.argv[2] ?? "Laundry_Light";
const DIR = path.resolve("dist-harness"); const PORT = 4293;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?np=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });
  await page.evaluate(async () => { const nf = window.__nightfall; for (let i = 0; i < 16; i += 1) { nf.step(1 / 60, 2); await new Promise((r) => setTimeout(r, 20)); } });
  const rows = await page.evaluate((pat) => {
    const nf = window.__nightfall; const re = new RegExp(pat);
    const out = [];
    const walk = (e) => { if (re.test(e.name)) out.push({ name: e.name, mesh: !!e.render?.meshInstances?.length, parent: e.parent?.name ?? null }); for (const c of e.children) walk(c); };
    walk(nf.app.root);
    return out;
  }, pattern);
  console.log(JSON.stringify(rows));
} finally { await browser.close(); server.close(); }
