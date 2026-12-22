/** Catch the mesh the COLOR-stream assert is about, at the moment it fires. node scripts/assert-catch-probe.mjs dir:/built */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const dir = process.argv[2].slice(4);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent(req.url.split("?")[0]);
  const file = path.join(dir, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { res.writeHead(404); res.end("no"); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${server.address().port}/`;
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
const page = await browser.newPage();
await page.setViewport({ width: 640, height: 360, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
let fired = null;
page.on("console", (m) => { const t = m.text(); if (/Vertex stream/.test(t) && !fired) fired = t.slice(0, 200); });
const t0 = Date.now();
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
// Poll for the assert, then scan the scene the instant it appears.
let scan = null;
for (let i = 0; i < 120; i++) {
  if (fired) break;
  await new Promise((r) => setTimeout(r, 500));
}
if (fired) {
  scan = await page.evaluate(() => {
    const nf = window.__nightfall;
    if (!nf) return { note: "no handle yet" };
    const bad = [];
    let meshes = 0;
    const all = [];
    const walk = (n) => { all.push(n); for (const c of n.getChildren()) walk(c); };
    walk(nf.app.root);
    for (const n of all) {
      for (const inst of n.render?.meshInstances ?? []) {
        meshes++;
        const vb = inst.mesh?.vertexBuffer;
        if (!vb) continue;
        const counts = {};
        for (const el of vb.format.elements) counts[el.name] = el.numVertices;
        const pos = counts.positions ?? counts.POSITION ?? 0;
        const col = counts.color ?? counts.COLOR ?? null;
        if (col !== null && pos && col !== pos) bad.push({ entity: n.name, material: inst.material?.name, positions: pos, color: col });
      }
    }
    return { meshes, bad: bad.slice(0, 10) };
  });
}
console.log(JSON.stringify({ fired, atSeconds: fired ? Math.round((Date.now() - t0) / 1000) : null, scan }, null, 1));
await browser.close(); server.close();
