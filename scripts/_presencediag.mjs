import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist-harness"); const PORT = 4491;
const types = { ".html":"text/html",".js":"text/javascript",".css":"text/css",".json":"application/json",".wasm":"application/wasm",".png":"image/png",".webp":"image/webp",".glb":"model/gltf-binary",".mp3":"audio/mpeg",".ogg":"audio/ogg",".wav":"audio/wav",".woff2":"font/woff2" };
const server = createServer(async (req,res)=>{ const rel=decodeURIComponent((req.url??"/").split("?")[0]); const f=path.join(DIR, rel==="/"?"index.html":rel); try{ const b=await readFile(f); res.writeHead(200,{"content-type":types[path.extname(f)]??"application/octet-stream"}); res.end(b);}catch{ try{const b=await readFile(path.join(DIR,"index.html")); res.writeHead(200,{"content-type":"text/html"}); res.end(b);}catch{res.writeHead(404);res.end("no");} } });
await new Promise(r=>server.listen(PORT,"127.0.0.1",r));
const browser = await puppeteer.launch({ executablePath:"/usr/bin/google-chrome", headless:true, args:["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({width:873,height:393});
  await page.goto(`http://127.0.0.1:${PORT}/?pd=${Date.now()}`,{waitUntil:"domcontentloaded",timeout:90000});
  await page.waitForFunction("window.__nightfall && window.__nightfall.monsters",{timeout:150000,polling:500});
  const out = await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc; const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
    const body = nf.monsters.entityFor("presence");
    const run = (label, playerPos) => {
      nf.player.setPosition(playerPos);
      const samples = [];
      for (let s = 0; s < 60; s += 1) {
        nf.step(1/60, 60);
        const p = body.getPosition(); const st = nf.monsters.status.find((e) => e.id === "presence");
        if (s % 2 === 0) samples.push(`${s}s z${p.z.toFixed(1)} ${st ? st.state : "?"}`);
      }
      return { label, samples };
    };
    const far = run("player in undercroft", new pc.Vec3(0, -3.2, -24.6));
    // reset her to spawn for the second run
    body.setPosition(0, 0, -13);
    const near = run("player at north end", new pc.Vec3(0, 0, 13.4));
    return { far, near };
  });
  console.log("[diag]", JSON.stringify(out));
} finally { await browser.close(); server.close(); }
