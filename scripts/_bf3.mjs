import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import fs from "node:fs";
import path from "node:path";
const IDS = (process.env.IDS ?? "crawler").split(",");
const DIR = path.resolve("dist-harness"); const PORT = 4411;
const types = { ".html":"text/html",".js":"text/javascript",".css":"text/css",".json":"application/json",".wasm":"application/wasm",".png":"image/png",".webp":"image/webp",".glb":"model/gltf-binary",".mp3":"audio/mpeg",".ogg":"audio/ogg",".wav":"audio/wav",".woff2":"font/woff2" };
const server = createServer(async (req,res)=>{ const rel=decodeURIComponent((req.url??"/").split("?")[0]); const f=path.join(DIR, rel==="/"?"index.html":rel); try{ const b=await readFile(f); res.writeHead(200,{"content-type":types[path.extname(f)]??"application/octet-stream"}); res.end(b);}catch{ try{const b=await readFile(path.join(DIR,"index.html")); res.writeHead(200,{"content-type":"text/html"}); res.end(b);}catch{res.writeHead(404);res.end("no");} } });
await new Promise(r=>server.listen(PORT,"127.0.0.1",r));
const browser = await puppeteer.launch({ executablePath:"/usr/bin/google-chrome", headless:true, args:["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({width:873,height:393});
  await page.goto(`http://127.0.0.1:${PORT}/?bf3=${Date.now()}`,{waitUntil:"domcontentloaded",timeout:90000});
  await page.waitForFunction("window.__nightfall && window.__nightfall.monsters",{timeout:150000,polling:500});
  for (const ID of IDS) {
    const res = await page.evaluate(async (ID) => {
      const nf = window.__nightfall; const pc = nf.pc; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const body = nf.monsters.entityFor(ID); if (!body) return { error: "no entity" };
      const p = body.getPosition().clone();
      nf.player.setPosition(new pc.Vec3(p.x, p.y + 0.9, p.z + 4.5));
      const m = nf.monsters.models;
      for (let i = 0; i < 200; i += 1) { if (m.loaded.get(ID)) break; nf.step(1/60, 2); await wait(120); }
      const entry = m.loaded.get(ID); if (!entry) return { error: "not loaded" };
      let meshes = 0; let minY = Infinity, maxY = -Infinity;
      entry.model.forEach((n) => { const r = n.render; if (r?.meshInstances) for (const mi of r.meshInstances) { meshes += 1; if (mi.aabb) { minY = Math.min(minY, mi.aabb.getMin().y); maxY = Math.max(maxY, mi.aabb.getMax().y); } } });
      for (let i = 0; i < 20; i += 1) { nf.step(1/60, 2); await wait(12); }
      for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) { el.style.setProperty("display","none","important"); el.style.setProperty("visibility","hidden","important"); }
      const fl = nf.flashlight; if (fl) { fl.acquire(); fl.setSuppressed(false); if (!fl.isOn) fl.cycle(); }
      nf.followCamera.update = () => {};
      const cam = nf.camera; try { cam.setFov(45); } catch (e) {}
      const midY = Number.isFinite(minY) ? (minY + maxY) / 2 : p.y + 0.8;
      cam.setPosition(p.x + 0.35, midY + 0.55, p.z + 3.0);
      cam.lookAt(new pc.Vec3(p.x, midY, p.z));
      if (nf.flashlight?.light) nf.flashlight.light.intensity = 2.4;
      nf.step(1/60, 2); await wait(25);
      nf.app.autoRender = false; nf.app.render();
      const c = document.querySelector("canvas");
      const frameA = c.toDataURL("image/png");
      nf.app.autoRender = true;
      for (let i = 0; i < 24; i += 1) { nf.step(1/60, 2); await wait(12); }
      nf.app.autoRender = false; nf.app.render();
      const frameB = c.toDataURL("image/png");
      nf.app.autoRender = true;
      const off = document.createElement("canvas"); off.width = c.width; off.height = c.height;
      const ctx = off.getContext("2d", { willReadFrequently: true });
      const toPx = (url) => { const img = new Image(); img.src = url; return img; };
      const st = nf.monsters.status.find((e) => e.id === ID);
      return { loaded: true, meshes, pos: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)], midY: +midY.toFixed(2), state: st ? st.state : null, clips: entry.clips, frameA, frameB };
    }, ID);
    const { frameA, frameB, ...info } = res;
    console.log(`[bf3] ${ID} ${JSON.stringify(info)}`);
    if (frameA) fs.writeFileSync(`/downloads/frame-${ID}-body.png`, Buffer.from(frameA.split(",")[1], "base64"));
    if (frameB) fs.writeFileSync(`/downloads/frame-${ID}-body-b.png`, Buffer.from(frameB.split(",")[1], "base64"));
  }
} finally { await browser.close(); server.close(); }
