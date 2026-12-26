import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist-harness"); const PORT = 4421;
const types = { ".html":"text/html",".js":"text/javascript",".css":"text/css",".json":"application/json",".wasm":"application/wasm",".png":"image/png",".webp":"image/webp",".glb":"model/gltf-binary",".mp3":"audio/mpeg",".ogg":"audio/ogg",".wav":"audio/wav",".woff2":"font/woff2" };
const server = createServer(async (req,res)=>{ const rel=decodeURIComponent((req.url??"/").split("?")[0]); const f=path.join(DIR, rel==="/"?"index.html":rel); try{ const b=await readFile(f); res.writeHead(200,{"content-type":types[path.extname(f)]??"application/octet-stream"}); res.end(b);}catch{ try{const b=await readFile(path.join(DIR,"index.html")); res.writeHead(200,{"content-type":"text/html"}); res.end(b);}catch{res.writeHead(404);res.end("no");} } });
await new Promise(r=>server.listen(PORT,"127.0.0.1",r));
const browser = await puppeteer.launch({ executablePath:"/usr/bin/google-chrome", headless:true, args:["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--mute-audio"] });
try {
  const page = await browser.newPage();
  const errs = [];
  page.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 200)); });
  await page.setViewport({width:873,height:393});
  await page.goto(`http://127.0.0.1:${PORT}/?lt=${Date.now()}`,{waitUntil:"domcontentloaded",timeout:90000});
  await page.waitForFunction("window.__nightfall && window.__nightfall.monsters",{timeout:150000,polling:500});
  const out = await page.evaluate(async () => {
    const nf = window.__nightfall; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const m = nf.monsters.models; const ids = m.definitions.map((d) => d.id);
    try { nf.monsters.loadAll(); } catch (e) {}
    let last = -1, stable = 0;
    for (let i = 0; i < 240; i += 1) {
      nf.step(1/60, 2); await wait(120);
      if (m.loaded.size === last) { stable += 1; if (stable > 25 && m.deferredCount === 0) break; } else { stable = 0; last = m.loaded.size; }
    }
    return { ids, loaded: ids.filter((id) => m.loaded.get(id)), missing: ids.filter((id) => !m.loaded.get(id)),
      failed: [...m.failed], deferred: m.deferredCount,
      clips: Object.fromEntries(ids.filter((id) => m.loaded.get(id)).map((id) => [id, m.loaded.get(id).clips])) };
  });
  console.log(JSON.stringify({ ...out, errs }, null, 1));
} finally { await browser.close(); server.close(); }
