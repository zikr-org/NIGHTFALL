import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import fs from "node:fs";
import path from "node:path";
const DIR = path.resolve("/workspace/NIGHTFALL/dist-harness"); const PORT = 4381;
const types = { ".html":"text/html",".js":"text/javascript",".css":"text/css",".json":"application/json",".wasm":"application/wasm",".png":"image/png",".webp":"image/webp",".glb":"model/gltf-binary",".mp3":"audio/mpeg",".ogg":"audio/ogg",".wav":"audio/wav",".woff2":"font/woff2" };
const server = createServer(async (req,res)=>{ const rel=decodeURIComponent((req.url??"/").split("?")[0]); const f=path.join(DIR, rel==="/"?"index.html":rel); try{ const b=await readFile(f); res.writeHead(200,{"content-type":types[path.extname(f)]??"application/octet-stream"}); res.end(b);}catch{ try{const b=await readFile(path.join(DIR,"index.html")); res.writeHead(200,{"content-type":"text/html"}); res.end(b);}catch{res.writeHead(404);res.end("no");} } });
await new Promise(r=>server.listen(PORT,"127.0.0.1",r));
const browser = await puppeteer.launch({ executablePath:"/usr/bin/google-chrome", headless:true, args:["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--mute-audio"] });

async function boot(label, waitMs) {
  const page = await browser.newPage();
  const errs = [];
  page.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 220)); });
  page.on("pageerror", (e) => errs.push("pageerror: " + String(e).slice(0, 200)));
  await page.setViewport({ width: 873, height: 393 });
  await page.goto(`http://127.0.0.1:${PORT}/?sv=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 150000, polling: 500 });
  const table = await page.evaluate(async (waitMs) => {
    const nf = window.__nightfall; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    try { nf.monsters.loadAll(); } catch (e) {}
    const ids = nf.monsters.models.definitions.map((d) => d.id);
    for (let i = 0; i < 90; i += 1) { await wait(500); const m = nf.monsters.models; if (m.deferredCount === 0) break; }
    const m = nf.monsters.models;
    const rows = ids.map((id) => {
      const loaded = !!m.loaded.get(id);
      let fallback = null;
      try { const f = m.fallbacks.get(id); fallback = f ? { enabled: f.enabled, name: f.name } : null; } catch (e) {}
      return { id, loaded, fallback };
    });
    // The stalker is mounted on the AI entity, not spawned by the director.
    let stalker = null;
    try {
      const root = nf.stalkerRoot;
      let meshes = 0; let names = [];
      root.forEach((n) => { const r = n.render; if (r && r.meshInstances) { meshes += r.meshInstances.length; names.push(n.name); } });
      stalker = { meshes, sample: names.slice(0, 6), hasModel: !!nf.stalkerModel };
    } catch (e) { stalker = { error: String(e).slice(0, 120) }; }
    return { rows, stalker, loadedKeys: [...m.loaded.keys()], failed: [...m.failed] };
  }, waitMs);
  await page.close();
  return { label, errs, table };
}
const a = await boot("A", 45000);
console.log(JSON.stringify(a, null, 1));
await browser.close(); server.close();
