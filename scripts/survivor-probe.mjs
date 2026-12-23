/** What is the survivor, on a phone profile? node scripts/survivor-probe.mjs dir:/built */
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
await page.setViewport({ width: 320, height: 480, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const net = [];
page.on("response", (r) => { if (r.status() >= 400) net.push(`${r.status()} ${r.url().slice(-70)}`); });
page.on("requestfailed", (r) => net.push(`FAILED ${r.url().slice(-70)} ${r.failure()?.errorText}`));
const errs = [];
page.on("pageerror", (e) => errs.push(e.message.slice(0, 160)));
page.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 160)); });
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
for (let i = 0; i < 40; i++) {
  const ok = await page.evaluate(() => Boolean(window.__nfPlayerModel) || Boolean(window.__nightfall?.app?.__shellReady)).catch(() => false);
  if (ok) break;
  await new Promise((r) => setTimeout(r, 1500));
}
const out = await page.evaluate(async () => {
  const nf = window.__nightfall;
  const player = nf.player;
  const parts = [];
  for (const child of player.getChildren()) {
    let meshes = 0;
    const mats = new Set();
    const walk = (n) => { for (const mi of n.render?.meshInstances ?? []) { meshes++; if (mi.material?.name) mats.add(mi.material.name); } for (const c of n.getChildren()) walk(c); };
    walk(child);
    parts.push({ name: child.name, enabled: child.enabled, meshes, materials: [...mats].slice(0, 4) });
  }
  const frames = [];
  await new Promise((resolve) => {
    let last = performance.now();
    const tick = () => { const now = performance.now(); frames.push(now - last); last = now; if (frames.length < 30) requestAnimationFrame(tick); else resolve(); };
    requestAnimationFrame(tick);
    setTimeout(resolve, 3000);
  });
  const sorted = [...frames].sort((a, b) => a - b) ;
  let entities = 0;
  const count = (n) => { entities++; for (const c of n.getChildren()) count(c); };
  count(nf.app.root);
  return {
    playerModel: window.__nfPlayerModel ?? null,
    tier: nf.render && nf.render.tier,
    isMobile: nf.touch ? nf.touch.isActive : null,
    playerParts: parts,
    entities,
    frameMs: { median: Math.round(sorted[Math.floor(sorted.length / 2)] * 10) / 10, p95: Math.round(sorted[Math.floor(sorted.length * 0.95)] * 10) / 10 },
    drawCalls: nf.app.stats?.drawCalls ?? null
  };
});
console.log(JSON.stringify({ ...out, net: net.slice(0, 6), errs: errs.slice(0, 6) }, null, 1));
await browser.close(); server.close();
