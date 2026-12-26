import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import fs from "node:fs";
import path from "node:path";
const ID = process.env.ID ?? "patient"; const OUT = process.env.OUT ?? `/downloads/frame-${ID}-body.png`;
const DIR = path.resolve("dist-harness"); const PORT = 4391;
const types = { ".html":"text/html",".js":"text/javascript",".css":"text/css",".json":"application/json",".wasm":"application/wasm",".png":"image/png",".webp":"image/webp",".glb":"model/gltf-binary",".mp3":"audio/mpeg",".ogg":"audio/ogg",".wav":"audio/wav",".woff2":"font/woff2" };
const server = createServer(async (req,res)=>{ const rel=decodeURIComponent((req.url??"/").split("?")[0]); const f=path.join(DIR, rel==="/"?"index.html":rel); try{ const b=await readFile(f); res.writeHead(200,{"content-type":types[path.extname(f)]??"application/octet-stream"}); res.end(b);}catch{ try{const b=await readFile(path.join(DIR,"index.html")); res.writeHead(200,{"content-type":"text/html"}); res.end(b);}catch{res.writeHead(404);res.end("no");} } });
await new Promise(r=>server.listen(PORT,"127.0.0.1",r));
const browser = await puppeteer.launch({ executablePath:"/usr/bin/google-chrome", headless:true, args:["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({width:873,height:393});
  await page.goto(`http://127.0.0.1:${PORT}/?bf=${Date.now()}`,{waitUntil:"domcontentloaded",timeout:90000});
  await page.waitForFunction("window.__nightfall && window.__nightfall.monsters",{timeout:150000,polling:500});
  const res = await page.evaluate(async (ID, OPT) => {
    const nf = window.__nightfall; const pc = nf.pc; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const body = nf.monsters.entityFor(ID);
    if (!body) return { error: "no entity" };
    const p = body.getPosition().clone();
    nf.player.setPosition(new pc.Vec3(p.x + 0.8, p.y + 0.9, p.z + 3.2));
    nf.monsters.wake(ID);
    const m = nf.monsters.models;
    for (let i = 0; i < 160; i += 1) { if (m.loaded.get(ID)) break; await wait(250); }
    const loaded = !!m.loaded.get(ID);
    for (let i = 0; i < 8; i += 1) { nf.step(1/60, 2); await wait(15); }
    const entry = m.loaded.get(ID);
    let meshes = 0; let minY = Infinity, maxY = -Infinity;
    if (entry) entry.model.forEach((n) => { const r = n.render; if (r?.meshInstances) for (const mi of r.meshInstances) { meshes += 1; if (mi.aabb) { minY = Math.min(minY, mi.aabb.getMin().y); maxY = Math.max(maxY, mi.aabb.getMax().y); } } });
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) { el.style.setProperty("display","none","important"); el.style.setProperty("visibility","hidden","important"); }
    const fl = nf.flashlight; if (fl) { fl.acquire(); fl.setSuppressed(false); if (!fl.isOn) fl.cycle(); }
    nf.followCamera.update = () => {};
    const cam = nf.camera;
    try { cam.setFov(OPT.fov); } catch (e) {}
    const cy = Number.isFinite(minY) ? (minY + maxY) / 2 : p.y + 0.9;
    const height = Number.isFinite(minY) ? maxY - minY : 1.8;
    const d = Math.max(OPT.minDist, height * OPT.distK);
    for (let i = 0; i < 3; i += 1) {
      cam.setPosition(p.x + d * OPT.sx, cy + OPT.lift, p.z + d * OPT.sz);
      cam.lookAt(new pc.Vec3(p.x, cy, p.z));
      if (nf.flashlight?.light) nf.flashlight.light.intensity = 2.4;
      nf.step(1/60, 2); await wait(25);
    }
    nf.app.autoRender = false; nf.app.render();
    const c = document.querySelector("canvas");
    const url = c.toDataURL("image/png");
    nf.app.autoRender = true;
    return { loaded, meshes, pos: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)], minY: Number.isFinite(minY) ? +minY.toFixed(2) : null, maxY: Number.isFinite(maxY) ? +maxY.toFixed(2) : null, url };
  }, ID, { sx: Number(process.env.SIDE_X ?? "0.55"), sz: Number(process.env.SIDE_Z ?? "0.85"), lift: Number(process.env.LIFT ?? "0.25"), minDist: Number(process.env.MIN_DIST ?? "2.2"), distK: Number(process.env.DIST_K ?? "1.7"), fov: Number(process.env.FOV ?? "40") });
  const { url, ...info } = res;
  console.log(`[bodyframe] ${ID} ${JSON.stringify(info)}`);
  if (url) { fs.writeFileSync(OUT, Buffer.from(url.split(",")[1], "base64")); console.log(`[bodyframe] wrote ${OUT}`); }
} finally { await browser.close(); server.close(); }
