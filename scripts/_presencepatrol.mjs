import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import fs from "node:fs";
import path from "node:path";
const DIR = path.resolve("dist-harness"); const PORT = 4471;
const types = { ".html":"text/html",".js":"text/javascript",".css":"text/css",".json":"application/json",".wasm":"application/wasm",".png":"image/png",".webp":"image/webp",".glb":"model/gltf-binary",".mp3":"audio/mpeg",".ogg":"audio/ogg",".wav":"audio/wav",".woff2":"font/woff2" };
const server = createServer(async (req,res)=>{ const rel=decodeURIComponent((req.url??"/").split("?")[0]); const f=path.join(DIR, rel==="/"?"index.html":rel); try{ const b=await readFile(f); res.writeHead(200,{"content-type":types[path.extname(f)]??"application/octet-stream"}); res.end(b);}catch{ try{const b=await readFile(path.join(DIR,"index.html")); res.writeHead(200,{"content-type":"text/html"}); res.end(b);}catch{res.writeHead(404);res.end("no");} } });
await new Promise(r=>server.listen(PORT,"127.0.0.1",r));
const browser = await puppeteer.launch({ executablePath:"/usr/bin/google-chrome", headless:true, args:["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({width:873,height:393});
  await page.goto(`http://127.0.0.1:${PORT}/?pp=${Date.now()}`,{waitUntil:"domcontentloaded",timeout:90000});
  await page.waitForFunction("window.__nightfall && window.__nightfall.monsters",{timeout:150000,polling:500});

  const patrol = await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc; const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
    // Out of her range entirely: the undercroft, a storey down and 38 m south.
    nf.player.setPosition(new pc.Vec3(0, -3.2, -24.6));
    for (let i=0;i<10;i+=1){ nf.step(1/60,2); await wait(10); }
    const body = nf.monsters.entityFor("presence");
    const samples = [];
    let last = body.getPosition().clone(); let travelled = 0;
    for (let second = 0; second < 90; second += 1) {
      nf.step(1/60, 60);
      const p = body.getPosition();
      travelled += Math.hypot(p.x-last.x, p.z-last.z); last = p.clone();
      if (second % 3 === 0) samples.push({ t: second, z: +p.z.toFixed(2), x: +p.x.toFixed(2) });
    }
    const zs = samples.map((s) => s.z);
    const state = nf.monsters.status.find((e) => e.id === "presence");
    return { samples, travelled: +travelled.toFixed(2), minZ: Math.min(...zs), maxZ: Math.max(...zs), state: state ? state.state : null };
  });
  console.log("[patrol]", JSON.stringify(patrol));
} finally { await browser.close(); server.close(); }
