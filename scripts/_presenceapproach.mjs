import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import fs from "node:fs";
import path from "node:path";
const DIR = path.resolve("dist-harness"); const PORT = 4501;
const types = { ".html":"text/html",".js":"text/javascript",".css":"text/css",".json":"application/json",".wasm":"application/wasm",".png":"image/png",".webp":"image/webp",".glb":"model/gltf-binary",".mp3":"audio/mpeg",".ogg":"audio/ogg",".wav":"audio/wav",".woff2":"font/woff2" };
const server = createServer(async (req,res)=>{ const rel=decodeURIComponent((req.url??"/").split("?")[0]); const f=path.join(DIR, rel==="/"?"index.html":rel); try{ const b=await readFile(f); res.writeHead(200,{"content-type":types[path.extname(f)]??"application/octet-stream"}); res.end(b);}catch{ try{const b=await readFile(path.join(DIR,"index.html")); res.writeHead(200,{"content-type":"text/html"}); res.end(b);}catch{res.writeHead(404);res.end("no");} } });
await new Promise(r=>server.listen(PORT,"127.0.0.1",r));
sweepStaleChrome({ quiet: true });
const browser = await launchGuarded({ executablePath:"/usr/bin/google-chrome", headless:true, args:["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({width:873,height:393});
  await page.goto(`http://127.0.0.1:${PORT}/?pa=${Date.now()}`,{waitUntil:"domcontentloaded",timeout:90000});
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
    const cam = nf.camera; const c = document.querySelector("canvas");
    // Her trait is "gaze": approach() freezes her the moment the player looks at her. So the camera
    // faces away down the corridor while she closes, and only turns when she is close enough.
    cam.setPosition(0, 1.6, 13.4); cam.lookAt(new pc.Vec3(0, 1.4, 20.0));
    const shoot = () => {
      const p = body.getPosition();
      cam.setPosition(0, 1.6, 13.4);
      cam.lookAt(new pc.Vec3(p.x, 1.1, p.z));
      if (nf.flashlight?.light) nf.flashlight.light.intensity = 1.8;
      nf.step(1/60, 2);
      nf.app.autoRender = false; nf.app.render();
      const url = c.toDataURL("image/png"); nf.app.autoRender = true;
      const st = nf.monsters.status.find((e) => e.id === "presence");
      return { url, z: +p.z.toFixed(2), dist: +p.distance(nf.player.getPosition()).toFixed(2), state: st ? st.state : null };
    };
    const trace = []; let shot = null; let closest = 99;
    for (let s = 0; s < 110; s += 1) {
      nf.step(1/60, 60);
      const p = body.getPosition(); const st = nf.monsters.status.find((e) => e.id === "presence");
      const d = p.distance(nf.player.getPosition());
      if (d < closest) closest = d;
      if (s % 5 === 0) trace.push(`${s}s z${p.z.toFixed(1)} d${d.toFixed(1)} ${st ? st.state : "?"}`);
      if (d <= 6.0) { shot = shoot(); break; }
    }
    return { trace, closest: +closest.toFixed(2), shot: shot && { z: shot.z, dist: shot.dist, state: shot.state, url: shot.url } };
  });
  if (out.shot) fs.writeFileSync("/downloads/frame-presence-approach.png", Buffer.from(out.shot.url.split(",")[1],"base64"));
  console.log("[approach]", JSON.stringify({ trace: out.trace, closest: out.closest, shot: out.shot && { z: out.shot.z, dist: out.shot.dist, state: out.shot.state } }));
} finally { await browser.close(); server.close(); }
