import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist-harness"); const PORT = 4451;
const types = { ".html":"text/html",".js":"text/javascript",".css":"text/css",".json":"application/json",".wasm":"application/wasm",".png":"image/png",".webp":"image/webp",".glb":"model/gltf-binary",".mp3":"audio/mpeg",".ogg":"audio/ogg",".wav":"audio/wav",".woff2":"font/woff2" };
const server = createServer(async (req,res)=>{ const rel=decodeURIComponent((req.url??"/").split("?")[0]); const f=path.join(DIR, rel==="/"?"index.html":rel); try{ const b=await readFile(f); res.writeHead(200,{"content-type":types[path.extname(f)]??"application/octet-stream"}); res.end(b);}catch{ try{const b=await readFile(path.join(DIR,"index.html")); res.writeHead(200,{"content-type":"text/html"}); res.end(b);}catch{res.writeHead(404);res.end("no");} } });
await new Promise(r=>server.listen(PORT,"127.0.0.1",r));
const browser = await puppeteer.launch({ executablePath:"/usr/bin/google-chrome", headless:true, args:["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--mute-audio"] });
try {
  const page = await browser.newPage();
  const errs=[]; page.on("console",(m)=>{ const t=m.text(); if(/error|zombie/i.test(t)) errs.push(m.type()+": "+t.slice(0,180)); });
  await page.setViewport({width:873,height:393});
  await page.goto(`http://127.0.0.1:${PORT}/?zp=${Date.now()}`,{waitUntil:"domcontentloaded",timeout:90000});
  await page.waitForFunction("window.__nightfall && window.__nightfall.monsters",{timeout:150000,polling:500});
  const out = await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc; const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
    const m = nf.monsters.models;
    const before = { loaded: [...m.loaded.keys()], deferred: m.deferredCount };
    // The row-garage door pose: player entity moved, camera aimed, exactly as the row tool does.
    nf.player.setPosition(new pc.Vec3(-2.80, -3.20, -24.90));
    nf.camera.setPosition(-2.80, -1.60, -24.90);
    const samples = [];
    for (let i = 0; i < 120; i += 1) {
      nf.step(1/60, 2); await wait(250);
      if (i % 10 === 0) {
        const z = nf.monsters.entityFor("zombie");
        const p = z ? z.getPosition() : null;
        samples.push({ t: (i*0.25).toFixed(1), loaded: [...m.loaded.keys()], deferred: m.deferredCount,
          zombieAt: p ? [+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)] : null,
          dist: p ? +p.distance(nf.player.getPosition()).toFixed(1) : null });
      }
      if (m.loaded.get("zombie")) break;
    }
    // what is actually under the entity
    const z = nf.monsters.entityFor("zombie");
    const kids = z ? z.getChildren().map((c) => ({ name: c.name, enabled: c.enabled })) : null;
    return { before, samples, loadedNow: [...m.loaded.keys()], failed: [...m.failed], deferred: m.deferredCount, kids };
  });
  console.log(JSON.stringify({ ...out, errs }, null, 1));
} finally { await browser.close(); server.close(); }
