import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import fs from "node:fs";
import path from "node:path";
const DIR = path.resolve("dist-harness"); const PORT = 4481;
const types = { ".html":"text/html",".js":"text/javascript",".css":"text/css",".json":"application/json",".wasm":"application/wasm",".png":"image/png",".webp":"image/webp",".glb":"model/gltf-binary",".mp3":"audio/mpeg",".ogg":"audio/ogg",".wav":"audio/wav",".woff2":"font/woff2" };
const server = createServer(async (req,res)=>{ const rel=decodeURIComponent((req.url??"/").split("?")[0]); const f=path.join(DIR, rel==="/"?"index.html":rel); try{ const b=await readFile(f); res.writeHead(200,{"content-type":types[path.extname(f)]??"application/octet-stream"}); res.end(b);}catch{ try{const b=await readFile(path.join(DIR,"index.html")); res.writeHead(200,{"content-type":"text/html"}); res.end(b);}catch{res.writeHead(404);res.end("no");} } });
await new Promise(r=>server.listen(PORT,"127.0.0.1",r));
const browser = await puppeteer.launch({ executablePath:"/usr/bin/google-chrome", headless:true, args:["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({width:873,height:393});
  await page.goto(`http://127.0.0.1:${PORT}/?pf=${Date.now()}`,{waitUntil:"domcontentloaded",timeout:90000});
  await page.waitForFunction("window.__nightfall && window.__nightfall.monsters",{timeout:150000,polling:500});
  const out = await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc; const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
    const m = nf.monsters.models;
    for (let i=0;i<200;i+=1){ if (m.isModelLoaded("presence")) break; nf.step(1/60,2); await wait(120); }
    const body = nf.monsters.entityFor("presence");
    nf.player.setPosition(new pc.Vec3(0, 0, 13.4));
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) { el.style.setProperty("display","none","important"); el.style.setProperty("visibility","hidden","important"); }
    const fl = nf.flashlight; if (fl) { fl.acquire(); fl.setSuppressed(false); if (!fl.isOn) fl.cycle(); }
    nf.followCamera.update = () => {};
    const cam = nf.camera;
    const c = document.querySelector("canvas");
    const shoot = (aimY) => {
      const p = body.getPosition();
      cam.setPosition(0, 1.6, 13.4);
      cam.lookAt(new pc.Vec3(p.x, aimY, p.z));
      if (nf.flashlight?.light) nf.flashlight.light.intensity = 1.8;
      nf.step(1/60, 2);
      nf.app.autoRender = false; nf.app.render();
      const url = c.toDataURL("image/png");
      nf.app.autoRender = true;
      return { url, at: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)], dist: +p.distance(nf.player.getPosition()).toFixed(2) };
    };
    const far = shoot(1.0);
    let steps = 0; const track = []; let prev = body.getPosition().clone();
    while (body.getPosition().distance(nf.player.getPosition()) > 4.0 && steps < 14400) {
      nf.step(1/60, 60); steps += 60;
      const p = body.getPosition(); const st = nf.monsters.status.find((e) => e.id === "presence");
      if ((steps/60) % 5 === 0) track.push({ t: steps/60, z: +p.z.toFixed(2), d: +p.distance(nf.player.getPosition()).toFixed(2), state: st ? st.state : null,
        speed: +(Math.hypot(p.x-prev.x, p.z-prev.z) / 1).toFixed(2) });
      prev = p.clone();
    }
    const near = shoot(1.2);
    const state = nf.monsters.status.find((e) => e.id === "presence");
    return { far: { at: far.at, dist: far.dist, url: far.url }, near: { at: near.at, dist: near.dist, url: near.url }, gameSeconds: steps/60, track, state: state ? state.state : null, loaded: m.isModelLoaded("presence") };
  });
  fs.writeFileSync("/downloads/frame-presence-patrol-far.png", Buffer.from(out.far.url.split(",")[1],"base64"));
  fs.writeFileSync("/downloads/frame-presence-patrol-near.png", Buffer.from(out.near.url.split(",")[1],"base64"));
  console.log("[presence]", JSON.stringify({ far: { at: out.far.at, dist: out.far.dist }, near: { at: out.near.at, dist: out.near.dist }, gameSeconds: out.gameSeconds, state: out.state, loaded: out.loaded }));
} finally { await browser.close(); server.close(); }
