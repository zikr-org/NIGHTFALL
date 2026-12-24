import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve("dist-harness"); const PORT = 4296;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?ab=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });
  const info = await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const models = nf.monsters.models; const id = "patient";
    const def = models.definitions.find((d) => d.id === id);
    const p = def.spawn ?? def.position ?? { x: 0, y: 0, z: 0 };
    nf.player.setPosition(p.x, (p.y ?? 0) + 0.9, (p.z ?? 0) + 3.46);
    for (let i = 0; i < 80; i += 1) { await wait(250); if (models.loaded.has(id)) break; }
    const entry = models.loaded.get(id);
    if (!entry) return { error: "not loaded" };
    for (let i = 0; i < 24; i += 1) { nf.step(1 / 60, 2); await wait(20); }
    try { nf.monsters.wake(id); } catch (e) {}
    // the overlays come off before any frame counts: the chapter card and the HUD sat across the
    // first shot of this and it measured the card, which is the presence fault in a new coat
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
      el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
    }
    for (let i = 0; i < 6; i += 1) { nf.step(1 / 60, 2); await wait(20); }
    if (entry.anim) { try { entry.anim.playing = false; } catch (e) {} }
    // THE FOLLOW CAMERA OWNS THE CAMERA. Without this the player's camera is put back on every step
    // and any placement is silently discarded - which is what happened to the first two frames.
    nf.followCamera.update = () => {};
    nf.player.setPosition(0, -60, 0);
    nf.step(1 / 60, 2); await wait(20);
    // the bone
    const bones = []; const walkB = (n) => { if (/hand$/i.test(n.name)) bones.push(n); for (const c of n.children) walkB(c); }; walkB(entry.model);
    const bone = bones[0];
    const bw = bone ? bone.getWorldTransform().getTranslation(new pc.Vec3()) : null;
    // the drawn box: every mesh instance on her, its local aabb transformed to world
    const root = entry.model;
    const insts = [];
    const walkM = (e) => { const r = e.render; if (r?.meshInstances) for (const mi of r.meshInstances) insts.push({ e, mi }); for (const c of e.children) walkM(c); }; walkM(root);
    const mn = new pc.Vec3(Infinity, Infinity, Infinity); const mx = new pc.Vec3(-Infinity, -Infinity, -Infinity);
    const corners = [];
    for (const { e, mi } of insts) {
      const a = mi.aabb; if (!a) continue;
      const m = mi.node.getWorldTransform();
      for (let i = 0; i < 8; i += 1) {
        const v = new pc.Vec3(i & 1 ? a.halfExtents.x : -a.halfExtents.x, i & 2 ? a.halfExtents.y : -a.halfExtents.y, i & 4 ? a.halfExtents.z : -a.halfExtents.z);
        m.transformPoint(v, v);
        mn.x = Math.min(mn.x, v.x); mn.y = Math.min(mn.y, v.y); mn.z = Math.min(mn.z, v.z);
        mx.x = Math.max(mx.x, v.x); mx.y = Math.max(mx.y, v.y); mx.z = Math.max(mx.z, v.z);
      }
    }
    const centre = new pc.Vec3((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, (mn.z + mx.z) / 2);
    const size = new pc.Vec3(mx.x - mn.x, mx.y - mn.y, mx.z - mn.z);
    const radius = Math.max(size.x, size.y, size.z) / 2;
    // where she actually stands, and whether anything is switched off
    const ew = root.getPosition();
    const flags = [];
    const walkF = (e) => { flags.push([e.name, e.enabled, !!e.render?.meshInstances?.length]); for (const c of e.children) walkF(c); }; walkF(root);
    window.__aabb = { centre: [centre.x, centre.y, centre.z], radius, insts: insts.length };
    // the box's own bounding of her hand: keep the frame on the hand end, so aim between the box
    // centre and the hand but stand back far enough that the whole figure is in shot
    const dir = new pc.Vec3(bw.x - centre.x, 0.35, bw.z - centre.z); dir.normalize();
    const dist = 0.55;
    const camAt = new pc.Vec3(bw.x + dir.x * dist, bw.y + 0.30, bw.z + dir.z * dist);
    window.__cam = { at: [camAt.x, camAt.y, camAt.z], look: [bw.x, bw.y, bw.z], dist };
    return {
      bone: bone?.name, bonePos: bw ? [+bw.x.toFixed(2), +bw.y.toFixed(2), +bw.z.toFixed(2)] : null,
      entityPos: [+ew.x.toFixed(2), +ew.y.toFixed(2), +ew.z.toFixed(2)],
      aabbCentre: [+centre.x.toFixed(2), +centre.y.toFixed(2), +centre.z.toFixed(2)],
      aabbSize: [+size.x.toFixed(2), +size.y.toFixed(2), +size.z.toFixed(2)],
      radius: +radius.toFixed(2), meshInstances: insts.length,
      enabledRoot: root.enabled, disabledNodes: flags.filter(([, on]) => !on).length, nodes: flags.length,
      dist: +dist.toFixed(2)
    };
  });
  console.log(`[aabb] ${JSON.stringify(info)}`);
  if (info.error) { await browser.close(); server.close(); process.exit(2); }
  await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const c = window.__cam;
    try { if (nf.camera.setFov) nf.camera.setFov(26); } catch (e) {}
    for (let i = 0; i < 4; i += 1) {
      nf.camera.setPosition(c.at[0], c.at[1], c.at[2]);
      nf.camera.lookAt(new pc.Vec3(c.look[0], c.look[1], c.look[2]));
      if (nf.flashlight?.light) nf.flashlight.light.intensity = 2.2;
      nf.step(1 / 60, 2); await wait(25);
    }
  });
  await page.screenshot({ path: "/downloads/hand-close.png" });
  console.log("[aabb] shot hand-box");
} finally { await browser.close(); server.close(); }
