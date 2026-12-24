import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist-harness"); const PORT = 4235;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage(); await page.setViewport({ width: 320, height: 180 });
  await page.goto(`http://127.0.0.1:${PORT}/?yc=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 60000 });
  await new Promise((r) => setTimeout(r, 6000));
  console.log(JSON.stringify(await page.evaluate(() => {
    const nf = window.__nightfall;
    const pick = (n) => { const r = nf.app.root.find((x) => x.name === n); return Array.isArray(r) ? r[0] : r; };
    const y = pick("Yassin");
    let nodes = 0, meshes = 0;
    const names = [];
    if (y) y.forEach((n) => { nodes += 1; if (n.render?.meshInstances) { meshes += n.render.meshInstances.length; names.push(n.name); } });
    const lamps = [];
    nf.app.root.forEach((e) => { if (/LowerStore_Lamp|LowerStore_BedLamp|LowerStore_DoorLight/.test(e.name ?? "")) lamps.push({ name: e.name, light: !!e.light, render: !!(e.render?.meshInstances?.length) }); });
    return { yassinNodes: nodes, yassinMeshInstances: meshes, yassinMeshNodeNames: names, lamps };
  }), null, 2));
} finally { await browser.close(); server.close(); }
