import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import fs from "node:fs";
import path from "node:path";
const DIR = path.resolve("dist-harness"); const PORT = 4441;
const types = { ".html":"text/html",".js":"text/javascript",".css":"text/css",".json":"application/json",".wasm":"application/wasm",".png":"image/png",".webp":"image/webp",".glb":"model/gltf-binary",".mp3":"audio/mpeg",".ogg":"audio/ogg",".wav":"audio/wav",".woff2":"font/woff2" };
const server = createServer(async (req,res)=>{ const rel=decodeURIComponent((req.url??"/").split("?")[0]); const f=path.join(DIR, rel==="/"?"index.html":rel); try{ const b=await readFile(f); res.writeHead(200,{"content-type":types[path.extname(f)]??"application/octet-stream"}); res.end(b);}catch{ try{const b=await readFile(path.join(DIR,"index.html")); res.writeHead(200,{"content-type":"text/html"}); res.end(b);}catch{res.writeHead(404);res.end("no");} } });
await new Promise(r=>server.listen(PORT,"127.0.0.1",r));
const browser = await puppeteer.launch({ executablePath:"/usr/bin/google-chrome", headless:true, args:["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({width:873,height:393});
  await page.goto(`http://127.0.0.1:${PORT}/?bf=${Date.now()}`,{waitUntil:"domcontentloaded",timeout:90000});
  await page.waitForFunction("window.__nightfall && window.__nightfall.player",{timeout:150000,polling:500});
  const out = await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc; const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
    nf.player.setPosition(new pc.Vec3(-12.5, -3.2, -24.4));
    for (let i=0;i<40;i+=1){ nf.step(1/60,2); await wait(12); }
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) { el.style.setProperty("display","none","important"); el.style.setProperty("visibility","hidden","important"); }
    const fl = nf.flashlight; if (fl) { fl.acquire(); fl.setSuppressed(false); if (!fl.isOn) fl.cycle(); }
    nf.followCamera.update = () => {};
    const cam = nf.camera;
    cam.setPosition(-12.5, -3.2 + 1.55, -24.4);
    cam.lookAt(new pc.Vec3(-12.5, -3.2 + 1.35, -26.5));
    if (nf.flashlight?.light) nf.flashlight.light.intensity = 1.8;
    for (let i=0;i<3;i+=1){ nf.step(1/60,2); await wait(20); }
    nf.app.autoRender = false; nf.app.render();
    const c = document.querySelector("canvas");
    const url = c.toDataURL("image/png");
    // luma of the bench region: centre band of the frame where the bench sits
    const off = document.createElement("canvas"); off.width=c.width; off.height=c.height;
    const ctx = off.getContext("2d", { willReadFrequently: true }); ctx.drawImage(c,0,0);
    const px = ctx.getImageData(0,0,c.width,c.height).data;
    let sum=0,n=0,max=0,clipped=0;
    for (let y=90;y<200;y+=1) for (let x=120;x<360;x+=1) { const i=(y*c.width+x)*4; const l=0.2126*px[i]+0.7152*px[i+1]+0.0722*px[i+2]; sum+=l; n+=1; if(l>max) max=l; if(l>=250) clipped+=1; }
    nf.app.autoRender = true;
    return { mean: +(sum/n).toFixed(1), max: +max.toFixed(0), clipped, url };
  });
  const { url, ...info } = out;
  console.log("[bench]", JSON.stringify(info));
  fs.writeFileSync("/downloads/frame-garage-bench.png", Buffer.from(url.split(",")[1], "base64"));
  console.log("[bench] wrote /downloads/frame-garage-bench.png");
} finally { await browser.close(); server.close(); }
