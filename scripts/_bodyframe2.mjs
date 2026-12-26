/** Body frame of one creature, with the camera placed where the body is actually visible. */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import fs from "node:fs";
import path from "node:path";
const IDS = (process.env.IDS ?? "patient,crawler").split(",");
const DIR = path.resolve("dist-harness"); const PORT = 4401;
const types = { ".html":"text/html",".js":"text/javascript",".css":"text/css",".json":"application/json",".wasm":"application/wasm",".png":"image/png",".webp":"image/webp",".glb":"model/gltf-binary",".mp3":"audio/mpeg",".ogg":"audio/ogg",".wav":"audio/wav",".woff2":"font/woff2" };
const server = createServer(async (req,res)=>{ const rel=decodeURIComponent((req.url??"/").split("?")[0]); const f=path.join(DIR, rel==="/"?"index.html":rel); try{ const b=await readFile(f); res.writeHead(200,{"content-type":types[path.extname(f)]??"application/octet-stream"}); res.end(b);}catch{ try{const b=await readFile(path.join(DIR,"index.html")); res.writeHead(200,{"content-type":"text/html"}); res.end(b);}catch{res.writeHead(404);res.end("no");} } });
await new Promise(r=>server.listen(PORT,"127.0.0.1",r));
const browser = await puppeteer.launch({ executablePath:"/usr/bin/google-chrome", headless:true, args:["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({width:873,height:393});
  await page.goto(`http://127.0.0.1:${PORT}/?bf2=${Date.now()}`,{waitUntil:"domcontentloaded",timeout:90000});
  await page.waitForFunction("window.__nightfall && window.__nightfall.monsters",{timeout:150000,polling:500});
  for (const ID of IDS) {
    const res = await page.evaluate(async (ID) => {
      const nf = window.__nightfall; const pc = nf.pc; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const body = nf.monsters.entityFor(ID); if (!body) return { error: "no entity" };
      const p = body.getPosition().clone();
      nf.player.setPosition(new pc.Vec3(p.x, p.y + 0.9, p.z + 4.0));
      const m = nf.monsters.models;
      for (let i = 0; i < 200; i += 1) { if (m.loaded.get(ID)) break; await wait(250); }
      const entry = m.loaded.get(ID); if (!entry) return { error: "not loaded" };
      const mis = []; entry.model.forEach((n) => { const r = n.render; if (r?.meshInstances) mis.push(...r.meshInstances); });
      for (let i = 0; i < 30; i += 1) { nf.step(1/60, 2); await wait(15); }
      for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) { el.style.setProperty("display","none","important"); el.style.setProperty("visibility","hidden","important"); }
      const fl = nf.flashlight; if (fl) { fl.acquire(); fl.setSuppressed(false); if (!fl.isOn) fl.cycle(); }
      nf.followCamera.update = () => {};
      const cam = nf.camera; try { cam.setFov(38); } catch (e) {}
      const c = document.querySelector("canvas"); const W = c.width, H = c.height;
      const off = document.createElement("canvas"); off.width = W; off.height = H;
      const ctx = off.getContext("2d", { willReadFrequently: true });
      nf.app.autoRender = false;
      const grabPixels = () => { nf.app.render(); ctx.drawImage(c, 0, 0); return ctx.getImageData(0, 0, W, H).data; };
      const maskCount = () => {
        for (const mi of mis) mi.visible = false;
        const a = grabPixels();
        for (const mi of mis) mi.visible = true;
        const b = grabPixels();
        let n = 0, top = H, bot = -1, left = W, right = -1;
        for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
          const i = (y * W + x) * 4;
          if (Math.abs(a[i]-b[i]) + Math.abs(a[i+1]-b[i+1]) + Math.abs(a[i+2]-b[i+2]) > 10) { n += 1; if (y < top) top = y; if (y > bot) bot = y; if (x < left) left = x; if (x > right) right = x; }
        }
        return { n, box: bot >= 0 ? [left, top, right, bot] : null };
      };
      let best = null;
      for (const az of [0, 90, 180, 270]) {
        for (const d of [2.8]) {
          const rad = az * Math.PI / 180;
          cam.setPosition(p.x + Math.sin(rad) * d, p.y + 1.25, p.z + Math.cos(rad) * d);
          cam.lookAt(new pc.Vec3(p.x, p.y + 0.55, p.z));
          if (nf.flashlight?.light) nf.flashlight.light.intensity = 2.4;
          nf.step(1/60, 2); await wait(12);
          const mask = maskCount();
          if (!best || mask.n > best.mask.n) best = { az, d, mask };
        }
      }
      const rad = best.az * Math.PI / 180;
      cam.setPosition(p.x + Math.sin(rad) * best.d, p.y + 1.25, p.z + Math.cos(rad) * best.d);
      cam.lookAt(new pc.Vec3(p.x, p.y + 0.55, p.z));
      nf.step(1/60, 2); await wait(20);
      const frameA = (() => { nf.app.render(); return c.toDataURL("image/png"); })();
      const a = grabPixels();
      nf.app.autoRender = true;
      for (let i = 0; i < 24; i += 1) { nf.step(1/60, 2); await wait(15); }
      nf.app.autoRender = false;
      const frameB = (() => { nf.app.render(); return c.toDataURL("image/png"); })();
      const b = grabPixels();
      nf.app.autoRender = true;
      let moved = 0, maxDelta = 0;
      for (let i = 0; i < a.length; i += 4) { const d = Math.abs(a[i]-b[i]) + Math.abs(a[i+1]-b[i+1]) + Math.abs(a[i+2]-b[i+2]); if (d > 8) moved += 1; if (d > maxDelta) maxDelta = d; }
      const state = nf.monsters.status.find((e) => e.id === ID);
      return { loaded: true, meshes: mis.length, pos: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)], az: best.az, dist: best.d,
        maskPixels: best.mask.n, box: best.mask.box, state: state ? state.state : null,
        clips: entry.clips, moved, movedPct: +(100 * moved / (a.length / 4)).toFixed(2), maxDelta,
        frameA, frameB };
    }, ID);
    const { frameA, frameB, ...info } = res;
    console.log(`[body] ${ID} ${JSON.stringify(info)}`);
    if (frameA) { fs.writeFileSync(`/downloads/frame-${ID}-body.png`, Buffer.from(frameA.split(",")[1], "base64")); console.log(`[body] wrote /downloads/frame-${ID}-body.png`); }
    if (frameB) { fs.writeFileSync(`/downloads/frame-${ID}-body-b.png`, Buffer.from(frameB.split(",")[1], "base64")); console.log(`[body] wrote /downloads/frame-${ID}-body-b.png`); }
  }
} finally { await browser.close(); server.close(); }
