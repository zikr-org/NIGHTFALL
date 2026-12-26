import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import fs from "node:fs";
import path from "node:path";
const DIR = path.resolve("dist-harness"); const PORT = 4461;
const types = { ".html":"text/html",".js":"text/javascript",".css":"text/css",".json":"application/json",".wasm":"application/wasm",".png":"image/png",".webp":"image/webp",".glb":"model/gltf-binary",".mp3":"audio/mpeg",".ogg":"audio/ogg",".wav":"audio/wav",".woff2":"font/woff2" };
const server = createServer(async (req,res)=>{ const rel=decodeURIComponent((req.url??"/").split("?")[0]); const f=path.join(DIR, rel==="/"?"index.html":rel); try{ const b=await readFile(f); res.writeHead(200,{"content-type":types[path.extname(f)]??"application/octet-stream"}); res.end(b);}catch{ try{const b=await readFile(path.join(DIR,"index.html")); res.writeHead(200,{"content-type":"text/html"}); res.end(b);}catch{res.writeHead(404);res.end("no");} } });
await new Promise(r=>server.listen(PORT,"127.0.0.1",r));
const browser = await puppeteer.launch({ executablePath:"/usr/bin/google-chrome", headless:true, args:["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({width:873,height:393});
  await page.goto(`http://127.0.0.1:${PORT}/?zd=${Date.now()}`,{waitUntil:"domcontentloaded",timeout:90000});
  await page.waitForFunction("window.__nightfall && window.__nightfall.monsters",{timeout:150000,polling:500});
  const out = await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc; const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
    const m = nf.monsters.models;
    nf.player.setPosition(new pc.Vec3(-2.80, -3.20, -24.90));
    nf.camera.setPosition(-2.80, -1.60, -24.90);
    const t0 = performance.now(); let waited = 0;
    while (!m.isModelLoaded("zombie") && waited < 60000) { nf.step(1/60,2); await wait(250); waited = performance.now()-t0; }
    const loaded = m.isModelLoaded("zombie");
    const z = nf.monsters.entityFor("zombie");
    const p = z.getPosition().clone();
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) { el.style.setProperty("display","none","important"); el.style.setProperty("visibility","hidden","important"); }
    const fl = nf.flashlight; if (fl) { fl.acquire(); fl.setSuppressed(false); if (!fl.isOn) fl.cycle(); }
    nf.followCamera.update = () => {};
    const cam = nf.camera;
    const eye = new pc.Vec3(-2.80, -1.60, -24.90);
    const aim = new pc.Vec3(p.x, p.y + 1.0, p.z);
    for (let i=0;i<3;i+=1){ cam.setPosition(eye); cam.lookAt(aim); if (nf.flashlight?.light) nf.flashlight.light.intensity = 1.8; nf.step(1/60,2); await wait(25); }
    const entry = m.loaded.get("zombie");
    const mis = []; if (entry) entry.model.forEach((n)=>{ const r=n.render; if (r?.meshInstances) mis.push(...r.meshInstances); });
    const c = document.querySelector("canvas"); const W=c.width, H=c.height;
    const off = document.createElement("canvas"); off.width=W; off.height=H;
    const ctx = off.getContext("2d",{willReadFrequently:true});
    nf.app.autoRender = false;
    const grab = () => { nf.app.render(); ctx.drawImage(c,0,0); return ctx.getImageData(0,0,W,H).data; };
    for (const mi of mis) mi.visible = false;
    const a = grab();
    for (const mi of mis) mi.visible = true;
    nf.app.render();
    const url = c.toDataURL("image/png");
    const b = ctx.getImageData(0,0,W,H).data;
    nf.app.autoRender = true;
    let n=0, top=H, bot=-1, left=W, right=-1;
    for (let y=0;y<H;y+=1) for (let x=0;x<W;x+=1) { const i=(y*W+x)*4; const d=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]); if (d>10) { n+=1; if(y<top)top=y; if(y>bot)bot=y; if(x<left)left=x; if(x>right)right=x; } }
    return { loaded, waitedMs: Math.round(waited), meshes: mis.length, pos: [+p.x.toFixed(2),+p.y.toFixed(2),+p.z.toFixed(2)],
      dist: +p.distance(eye).toFixed(2), maskPixels: n, box: bot>=0?[left,top,right,bot]:null, url };
  });
  const { url, ...info } = out;
  console.log("[door]", JSON.stringify(info));
  fs.writeFileSync("/downloads/frame-zombie-door.png", Buffer.from(url.split(",")[1],"base64"));
  console.log("[door] wrote /downloads/frame-zombie-door.png");
} finally { await browser.close(); server.close(); }
