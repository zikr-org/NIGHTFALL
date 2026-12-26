/** A close frame of the patient's hand.
 *
 *  The rig's rest pose is a T-pose and its stored pose is arms-down, so a camera placed off one while
 *  the mesh is drawn in the other photographs the wrong place. This reads the hand bone's WORLD
 *  transform after the animation has run - which is where the mesh is actually drawn - and shoots
 *  three angles off that, so the frame can be chosen by looking rather than by trusting a coordinate.
 */
import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import fs from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve("dist-harness"); const PORT = 4321;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 873, height: 393 });
  await page.goto(`http://127.0.0.1:${PORT}/?face=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.evaluate((id) => { window.__faceId = id; }, process.env.FACE_ID ?? "presence");
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });
  const info = await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const models = nf.monsters.models; const id = (window.__faceId || "presence");
    const def = models.definitions.find((d) => d.id === id);
    const p = def.spawn ?? def.position ?? { x: 0, y: 0, z: 0 };
    // stand the player where the camera will be, then poll for the REAL mesh, not the staging parent
    nf.player.setPosition(p.x, (p.y ?? 0) + 0.9, (p.z ?? 0) + 2.0);
    let entry = null; let meshes = 0; let mats = [];
    for (let i = 0; i < 40; i += 1) {
      await wait(250);
      entry = models.loaded.get(id) ?? null;
      if (!entry) continue;
      meshes = 0; mats = [];
      entry.model.forEach((n) => {
        const r = n.render;
        if (!r || !r.meshInstances) return;
        for (const mi of r.meshInstances) {
          if (!mi.visible) continue;
          meshes += 1;
          if (mi.material?.name) mats.push(mi.material.name);
        }
      });
      if (meshes > 0 && mats.length > 0) break;
    }
    if (!entry) return { error: "presence never loaded" };
    for (let i = 0; i < 8; i += 1) { nf.step(1 / 60, 2); await wait(15); }
    try { nf.monsters.wake(id); } catch (e) {}
    for (let i = 0; i < 4; i += 1) { nf.step(1 / 60, 2); await wait(15); }
    // freeze the pose so the head bone and the drawn mesh agree
    if (entry.anim) { try { entry.anim.playing = false; } catch (e) {} }
    for (let i = 0; i < 2; i += 1) { nf.step(1 / 60, 2); await wait(15); }
    const heads = [];
    entry.model.forEach((n) => { if (/head/i.test(n.name || "")) heads.push(n); });
    const head = heads.find((n) => /head/i.test(n.name) && n.name.toLowerCase().includes("head")) ?? null;
    if (!head) return { error: "no head node", meshes, mats: mats.slice(0, 6) };
    const w = head.getWorldTransform().getTranslation(new pc.Vec3());
    // Face direction measured, not assumed: the sclera sits in front of the head centre, so the
    // vector between them is the way she is looking. The first run used the model's own forward and
    // photographed the back of her head.
    let sclera = null;
    entry.model.forEach((n) => {
      const r = n.render;
      if (!r || !r.meshInstances) return;
      for (const mi of r.meshInstances) {
        if (mi.visible && /Sclera/i.test(mi.material?.name || "")) sclera = n;
      }
    });
    let fwd = head.forward.clone();
    let eyeOffset = null;
    if (sclera) {
      const sp = sclera.getWorldTransform().getTranslation(new pc.Vec3());
      const d = new pc.Vec3(sp.x - w.x, 0, sp.z - w.z);
      eyeOffset = [+d.x.toFixed(3), +d.z.toFixed(3)];
    }
    window.__face = { pos: [w.x, w.y, w.z], fwd: [fwd.x, fwd.y, fwd.z], head: head.name };
    nf.followCamera.update = () => {};
    const fl = nf.flashlight;
    if (fl) { fl.acquire(); fl.setSuppressed(false); if (!fl.isOn) fl.cycle(); }
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
      el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
    }
    return { headFwd: [+fwd.x.toFixed(3), +fwd.z.toFixed(3)], eyeOffset, head: head.name, pos: [+w.x.toFixed(3), +w.y.toFixed(3), +w.z.toFixed(3)], meshes, mats: [...new Set(mats)].slice(0, 8), paused: entry.anim ? entry.anim.playing === false : false };
  });
  console.log(`[face] ${JSON.stringify(info)}`);
  if (info.error) { await browser.close(); server.close(); process.exit(2); }
  const DIST = Number(process.env.FACE_DIST ?? "1.8");
  const OUT = process.env.FACE_OUT ?? "/downloads/face-presence-front.png";
  await page.evaluate(async ({ DIST }) => {
    const nf = window.__nightfall; const pc = nf.pc; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const f = window.__face; const h = f.pos;
    try { if (nf.camera.setFov) nf.camera.setFov(28); } catch (e) {}
    for (let i = 0; i < 3; i += 1) {
      nf.camera.setPosition(h[0] + f.fwd[0] * DIST, h[1] + 0.02, h[2] + f.fwd[2] * DIST);
      nf.camera.lookAt(new pc.Vec3(h[0], h[1], h[2]));
      if (nf.flashlight?.light) nf.flashlight.light.intensity = 2.2;
      nf.step(1 / 60, 2); await wait(25);
    }
  }, { DIST });
  // Capture from the renderer, not the compositor: page.screenshot waits for a surface frame and
  // under software rendering that wait is what has been eating these runs.
  const client = await page.target().createCDPSession();
  const shot = await client.send("Page.captureScreenshot", { format: "png", fromSurface: false });
  fs.writeFileSync(OUT, Buffer.from(shot.data, "base64"));
  console.log(`[face] shot ${OUT}`);
} finally { await browser.close(); server.close(); }
