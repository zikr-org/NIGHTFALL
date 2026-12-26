import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("/workspace/NIGHTFALL/dist-harness"); const PORT = 4361;
const types = { ".html":"text/html",".js":"text/javascript",".css":"text/css",".json":"application/json",".wasm":"application/wasm",".png":"image/png",".webp":"image/webp",".glb":"model/gltf-binary",".mp3":"audio/mpeg",".ogg":"audio/ogg",".wav":"audio/wav",".woff2":"font/woff2" };
const server = createServer(async (req,res)=>{ const rel=decodeURIComponent((req.url??"/").split("?")[0]); const f=path.join(DIR, rel==="/"?"index.html":rel); try{ const b=await readFile(f); res.writeHead(200,{"content-type":types[path.extname(f)]??"application/octet-stream"}); res.end(b);}catch{ try{const b=await readFile(path.join(DIR,"index.html")); res.writeHead(200,{"content-type":"text/html"}); res.end(b);}catch{res.writeHead(404);res.end("no");} } });
await new Promise(r=>server.listen(PORT,"127.0.0.1",r));
const browser = await puppeteer.launch({ executablePath:"/usr/bin/google-chrome", headless:true, args:["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--mute-audio"] });
const page = await browser.newPage();
await page.setViewport({width:873,height:393});
await page.goto(`http://127.0.0.1:${PORT}/?cp=${Date.now()}`,{waitUntil:"domcontentloaded",timeout:90000});
await page.waitForFunction("window.__nightfall && window.__nightfall.pc",{timeout:150000,polling:500});
const out = await page.evaluate(async () => {
  const { pc, app } = window.__nightfall;
  const names = ["presence", "crawler", "crawler_anc", "patient", "patient_anc", "warden"];
  const results = {};
  for (const n of names) {
    results[n] = await new Promise((resolve) => {
      const asset = new pc.Asset(n, "container", { url: `/models/${n}.glb` });
      asset.on("load", () => { let inst = null; let err = null; try { inst = asset.resource.instantiateRenderEntity(); } catch (e) { err = String(e).slice(0, 120); } resolve({ ok: true, instanced: !!inst, err }); });
      asset.on("error", (e) => resolve({ ok: false, err: String(e).slice(0, 160) }));
      app.assets.add(asset); app.assets.load(asset);
      setTimeout(() => resolve({ ok: false, err: "timeout 30s" }), 30000);
    });
  }
  return results;
});
console.log(JSON.stringify(out, null, 1));
await browser.close(); server.close();
