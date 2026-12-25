/**
 * One frame of one creature, captured without racing the compositor.
 *
 * page.screenshot and CDP captureScreenshot both wait for a surface frame, and under software
 * rendering that wait is unbounded - three runs reached the scene, framed the creature and then
 * sat in the capture until they were killed. So: stop the loop, draw one frame ourselves and read
 * the canvas in the same tick. A capture that depends on the compositor is a capture that races
 * the animation.
 *
 * Env: FRAME_ID (creature id), FRAME_CLIP (optional clip to play first), FRAME_STEPS (frames to
 * advance after starting it), FRAME_DIST (metres; negative puts the camera on the other side of the
 * head, which is where the face is on these rigs), FRAME_FOV, FRAME_OUT.
 */
import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import fs from "node:fs";
import path from "node:path";

sweepStaleChrome({ quiet: true });
const DIR = path.resolve("dist-harness");
const PORT = 4327;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent((req.url ?? "/").split("?")[0]);
  const file = path.join(DIR, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); }
});
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });

const ID = process.env.FRAME_ID ?? "patient";
const CLIP = process.env.FRAME_CLIP ?? "";
const STEPS = Number(process.env.FRAME_STEPS ?? "7");
const DIST = Number(process.env.FRAME_DIST ?? "-1.8");
const FOV = Number(process.env.FRAME_FOV ?? "34");
const OUT = process.env.FRAME_OUT ?? `/downloads/frame-${ID}.png`;

try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?frame=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });
  const res = await page.evaluate(async ({ ID, CLIP, STEPS, DIST, FOV, STEP_BETWEEN }) => {
    const nf = window.__nightfall; const pc = nf.pc; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    // Not every creature lives in nf.monsters.models: the stalker is level.stalker / nf.stalkerModel,
    // because the director drives him directly. The home is a parameter rather than a special case,
    // because the next creature with an unusual home will be the same problem.
    const models = nf.monsters.models; const def = models.definitions.find((d) => d.id === ID);
    const root = ID === "stalker" ? nf.stalkerRoot : null;
    const p = def?.spawn ?? (root ? root.getPosition() : { x: 0, y: 0, z: 0 });
    nf.player.setPosition(p.x, (p.y ?? 0) + 0.9, p.z + 2.2);
    let entry = null; let meshes = 0;
    for (let i = 0; i < 40; i += 1) {
      await wait(250);
      if (root) {
        let anim = null;
        root.forEach((n) => { if (!anim && n.anim) anim = n.anim; });
        entry = { model: root, anim };
      } else {
        entry = models.loaded.get(ID) ?? null;
      }
      if (!entry) continue;
      meshes = 0;
      entry.model.forEach((n) => { const r = n.render; if (r && r.meshInstances) for (const mi of r.meshInstances) if (mi.visible) meshes += 1; });
      if (meshes > 0) break;
    }
    if (!entry) return { error: "never loaded" };
    for (let i = 0; i < 6; i += 1) { nf.step(1 / 60, 2); await wait(15); }
    if (!root) { try { nf.monsters.wake(ID); } catch (e) {} }
    for (let i = 0; i < 4; i += 1) { nf.step(1 / 60, 2); await wait(15); }
    const anims = entry.anim ? Object.keys(entry.anim.animationsMap ?? {}) : [];
    let played = null;
    if (CLIP && entry.anim?.baseLayer) {
      try { entry.anim.baseLayer.play(CLIP); entry.anim.playing = true; played = CLIP; } catch (e) { played = "err:" + String(e).slice(0, 80); }
      for (let i = 0; i < STEPS; i += 1) { nf.step(1 / 60, 2); await wait(20); }
      entry.anim.playing = false;
    }
    const heads = []; entry.model.forEach((n) => { if (/head/i.test(n.name || "")) heads.push(n); });
    // Never the staging parent: stalker_primitive_head is what a graph caught mid-attach shows.
    const head = heads.find((n) => !/primitive/i.test(n.name || "")) ?? heads[0];
    const w = head ? head.getWorldTransform().getTranslation(new pc.Vec3()) : entry.model.getPosition();
    nf.followCamera.update = () => {};
    const fl = nf.flashlight; if (fl) { fl.acquire(); fl.setSuppressed(false); if (!fl.isOn) fl.cycle(); }
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
      el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
    }
    const cam = nf.camera;
    try { if (cam.setFov) cam.setFov(FOV); } catch (e) {}
    for (let i = 0; i < 2; i += 1) {
      cam.setPosition(w.x, w.y - 0.45, w.z + DIST);
      cam.lookAt(new pc.Vec3(w.x, w.y - 0.55, w.z));
      if (nf.flashlight?.light) nf.flashlight.light.intensity = 2.2;
      nf.step(1 / 60, 2); await wait(25);
    }
    // stop the loop, draw one frame, read the canvas - all in this tick
    nf.app.autoRender = false;
    const grab = () => {
      nf.app.render();
      const c = document.querySelector("canvas");
      const off = document.createElement("canvas");
      off.width = c.width; off.height = c.height;
      const ctx = off.getContext("2d");
      ctx.drawImage(c, 0, 0);
      return { url: c.toDataURL("image/png"), px: ctx.getImageData(0, 0, c.width, c.height).data };
    };
    let a = null; let b = null; let err = null; let moved = 0; let maxDelta = 0;
    try {
      a = grab();
      if (STEP_BETWEEN > 0) {
        nf.app.autoRender = true;
        for (let i = 0; i < STEP_BETWEEN; i += 1) { nf.step(1 / 60, 2); await wait(20); }
        nf.app.autoRender = false;
        b = grab();
        for (let i = 0; i < a.px.length; i += 4) {
          const d = Math.abs(a.px[i] - b.px[i]) + Math.abs(a.px[i + 1] - b.px[i + 1]) + Math.abs(a.px[i + 2] - b.px[i + 2]);
          if (d > 8) moved += 1;
          if (d > maxDelta) maxDelta = d;
        }
      }
    } catch (e) { err = String(e).slice(0, 120); }
    nf.app.autoRender = true;
    const total = a ? a.px.length / 4 : 0;
    return { meshes, anims: anims.slice(0, 12), played, head: head?.name ?? null, pos: [+w.x.toFixed(2), +w.y.toFixed(2), +w.z.toFixed(2)], err,
      moved, total, movedPct: total ? +(100 * moved / total).toFixed(2) : 0, maxDelta, dataUrl: a?.url ?? null, dataUrl2: b?.url ?? null };
  }, { ID, CLIP, STEPS, DIST, FOV, STEP_BETWEEN: Number(process.env.FRAME_STEP_BETWEEN ?? "0") });
  const { dataUrl, dataUrl2, ...info } = res;
  console.log(`[frame] ${JSON.stringify(info)}`);
  if (dataUrl) { fs.writeFileSync(OUT, Buffer.from(dataUrl.split(",")[1], "base64")); console.log(`[frame] wrote ${OUT}`); }
  if (dataUrl2) { fs.writeFileSync(OUT.replace(/\.png$/, "-b.png"), Buffer.from(dataUrl2.split(",")[1], "base64")); console.log(`[frame] wrote ${OUT.replace(/\.png$/, "-b.png")}`); }
} finally { await browser.close(); server.close(); }
