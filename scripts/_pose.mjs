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
const DIR = path.resolve("dist-harness"); const PORT = 4323;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 873, height: 393 });
  await page.goto(`http://127.0.0.1:${PORT}/?pose=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });
  const info = await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const models = nf.monsters.models; const id = "patient";
    const def = models.definitions.find((d) => d.id === id);
    const p = def.spawn ?? { x: 0, y: 0, z: 0 };
    nf.player.setPosition(p.x, (p.y ?? 0) + 0.9, p.z + 2.2);
    let entry = null; let meshes = 0;
    for (let i = 0; i < 40; i += 1) {
      await wait(250);
      entry = models.loaded.get(id) ?? null;
      if (!entry) continue;
      meshes = 0;
      entry.model.forEach((n) => { const r = n.render; if (r && r.meshInstances) for (const mi of r.meshInstances) if (mi.visible) meshes += 1; });
      if (meshes > 0) break;
    }
    if (!entry) return { error: "patient never loaded" };
    for (let i = 0; i < 6; i += 1) { nf.step(1 / 60, 2); await wait(15); }
    try { nf.monsters.wake(id); } catch (e) {}
    for (let i = 0; i < 4; i += 1) { nf.step(1 / 60, 2); await wait(15); }
    const layer = entry.anim?.baseLayer;
    const clips = entry.anim ? Object.keys(entry.anim.animationsMap ?? {}) : [];
    let played = null;
    if (layer) {
      try { layer.play("Patient_Lunge"); played = "Patient_Lunge"; } catch (e) { played = "err:" + String(e).slice(0, 60); }
      entry.anim.playing = true;
      for (let i = 0; i < 7; i += 1) { nf.step(1 / 60, 2); await wait(20); }
      entry.anim.playing = false;
    }
    const heads = [];
    entry.model.forEach((n) => { if (/head/i.test(n.name || "")) heads.push(n); });
    const head = heads[0];
    const w = head ? head.getWorldTransform().getTranslation(new pc.Vec3()) : entry.model.getPosition();
    window.__pose = { pos: [w.x, w.y, w.z] };
    nf.followCamera.update = () => {};
    const fl = nf.flashlight;
    if (fl) { fl.acquire(); fl.setSuppressed(false); if (!fl.isOn) fl.cycle(); }
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
      el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
    }
    return { meshes, clips: clips.slice(0, 10), played, head: head?.name ?? null, pos: [+w.x.toFixed(2), +w.y.toFixed(2), +w.z.toFixed(2)] };
  });
  console.log(`[pose] ${JSON.stringify(info)}`);
  if (info.error) { await browser.close(); server.close(); process.exit(2); }
  await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const h = window.__pose.pos;
    try { if (nf.camera.setFov) nf.camera.setFov(38); } catch (e) {}
    for (let i = 0; i < 3; i += 1) {
      nf.camera.setPosition(h[0], h[1] - 0.35, h[2] + 2.4);
      nf.camera.lookAt(new pc.Vec3(h[0], h[1] - 0.45, h[2]));
      if (nf.flashlight?.light) nf.flashlight.light.intensity = 2.2;
      nf.step(1 / 60, 2); await wait(25);
    }
  });
  await page.screenshot({ path: process.env.POSE_OUT ?? "/downloads/patient-lunge.png" });
  console.log(`[pose] shot`);
} finally { await browser.close(); server.close(); }
