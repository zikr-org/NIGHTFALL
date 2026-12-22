/** Counts what the built scene actually holds. Usage: node scripts/arch-probe.mjs dir:/path/to/dist [waitSec] */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const TARGET = process.argv[2];
const WAIT = Number(process.argv[3] ?? 25);
const root = TARGET.slice(4);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent(req.url.split("?")[0]);
  const file = path.join(root, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { res.writeHead(404); res.end("no"); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${server.address().port}/`;
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { const t = m.text(); if (/arch|architecture|bake/i.test(t) || m.type() === "error") errors.push(`${new Date().toISOString().slice(11,19)} ${m.type()}: ${t.slice(0, 240)}`); });
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
await new Promise((r) => setTimeout(r, WAIT * 1000));
const out = await page.evaluate(() => {
  const nf = window.__nightfall;
  if (!nf) return { nf: false };
  const app = nf.app;
  const all = [];
  const walk = (n) => { all.push(n); for (const c of n.getChildren()) walk(c); };
  walk(app.root);
  const arch = all.filter((n) => /^Arch_/.test(n.name));
  const matNames = new Map();
  let meshes = 0, untitled = 0;
  for (const n of all) {
    const mi = n.render?.meshInstances;
    if (!mi) continue;
    for (const m of mi) { meshes++; const name = m.material?.name ?? ""; matNames.set(name, (matNames.get(name) ?? 0) + 1); if (name === "Untitled") untitled++; }
  }
  // What the batched shell actually carries: a material with a map is clad, a name is how anything
  // else can find it. Batch id comes from the entity, not from the batcher's own bookkeeping.
  const batches = new Map();
  for (const n of all) {
    const r = n.render;
    if (!r || r.batchGroupId === null || r.batchGroupId === undefined) continue;
    const g = batches.get(r.batchGroupId) ?? { id: r.batchGroupId, entities: 0, instances: 0, mapped: 0, named: 0, names: new Set() };
    g.entities++;
    for (const m of r.meshInstances) {
      g.instances++;
      if (m.material?.diffuseMap) g.mapped++;
      const nm = m.material?.name ?? "";
      if (nm && nm !== "Untitled") { g.named++; g.names.add(nm); }
    }
    batches.set(r.batchGroupId, g);
  }
  return { nf: true, entities: all.length, archCount: arch.length, archNames: arch.map((n) => n.name).slice(0, 12),
    batches: [...batches.values()].map((g) => ({ ...g, names: [...g.names].slice(0, 8) })),
    meshes, untitled, matNames: [...matNames.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25) };
});
console.log(JSON.stringify({ url, wait: WAIT, ...out, errors: errors.slice(0, 8) }, null, 1));
await browser.close(); server.close();
