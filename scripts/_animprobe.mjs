import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("/workspace/NIGHTFALL/dist-harness"); const PORT = 4371;
const types = { ".html":"text/html",".js":"text/javascript",".css":"text/css",".json":"application/json",".wasm":"application/wasm",".png":"image/png",".webp":"image/webp",".glb":"model/gltf-binary",".mp3":"audio/mpeg",".ogg":"audio/ogg",".wav":"audio/wav",".woff2":"font/woff2" };
const server = createServer(async (req,res)=>{ const rel=decodeURIComponent((req.url??"/").split("?")[0]); const f=path.join(DIR, rel==="/"?"index.html":rel); try{ const b=await readFile(f); res.writeHead(200,{"content-type":types[path.extname(f)]??"application/octet-stream"}); res.end(b);}catch{ try{const b=await readFile(path.join(DIR,"index.html")); res.writeHead(200,{"content-type":"text/html"}); res.end(b);}catch{res.writeHead(404);res.end("no");} } });
await new Promise(r=>server.listen(PORT,"127.0.0.1",r));
const browser = await puppeteer.launch({ executablePath:"/usr/bin/google-chrome", headless:true, args:["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--mute-audio"] });
const page = await browser.newPage();
await page.setViewport({width:873,height:393});
await page.goto(`http://127.0.0.1:${PORT}/?ap=${Date.now()}`,{waitUntil:"domcontentloaded",timeout:90000});
await page.waitForFunction("window.__nightfall && window.__nightfall.pc",{timeout:150000,polling:500});
const out = await page.evaluate(async () => {
  const { pc, app } = window.__nightfall;
  const load = (n) => new Promise((res) => { const a = new pc.Asset(n, "container", { url: `/models/${n}.glb` }); a.on("load", () => res(a)); a.on("error", (e) => res({ error: String(e) })); app.assets.add(a); app.assets.load(a); setTimeout(() => res({ error: "timeout" }), 40000); });
  const report = {};
  for (const n of ["presence", "crawler", "patient"]) {
    const asset = await load(n);
    if (asset.error) { report[n] = { error: asset.error }; continue; }
    const container = asset.resource;
    const model = container.instantiateRenderEntity();
    app.root.addChild(model);
    model.addComponent("anim", { activate: true });
    const anim = model.anim;
    const rows = [];
    for (const clip of container.animations) {
      const track = clip.resource;
      const name = (track && track.name) || clip.name;
      let err = null; let stack = null; let errFixed = null;
      try { anim.assignAnimation(name, track); } catch (e) { err = String(e && e.message || e); stack = (e && e.stack || "").split("\n").slice(0, 4).join(" | "); }
      const clean = String(name).replace(/[.\/\\:]/g, "_");
      try { anim.assignAnimation(clean, track); } catch (e) { errFixed = String(e && e.message || e); }
      rows.push({ trackName: track && track.name || null, used: name, err, errFixed, stack });
    }
    report[n] = { clips: rows, anims: container.animations.length };
  }
  return report;
});
console.log(JSON.stringify(out, null, 1));
await browser.close(); server.close();
