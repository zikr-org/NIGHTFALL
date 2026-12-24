import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { framePreflight } from "./lib/frame-preflight.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve("dist-harness"); const PORT = 4299;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?ab=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 90000 });

  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });
  await page.evaluate(async () => {
    const nf = window.__nightfall; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const models = nf.monsters.models; const id = "patient";
    const def = models.definitions.find((d) => d.id === id);
    const p = def.spawn ?? def.position ?? { x: 0, y: 0, z: 0 };
    nf.player.setPosition(p.x, (p.y ?? 0) + 0.9, (p.z ?? 0) + 3.46);
    for (let i = 0; i < 60; i += 1) { await wait(250); if (models.loaded.has(id)) break; }
    for (let i = 0; i < 24; i += 1) { nf.step(1 / 60, 2); await wait(20); }
    try { nf.monsters.wake(id); } catch (e) {}
    for (let i = 0; i < 8; i += 1) { nf.step(1 / 60, 2); await wait(20); }
    const entry = models.loaded.get(id);
    if (entry.anim) { try { entry.anim.playing = false; } catch (e) {} }
    nf.app.timeScale = 0;
    nf.step(0, 1); await wait(20);
  });
  await framePreflight(page, { targets: ["patient"] });

  const shot = await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const entry = nf.monsters.models.loaded.get("patient");
    const bones = []; const walk = (n) => { if (/hand$/i.test(n.name)) bones.push(n); for (const c of n.children) walk(c); }; walk(entry.model);
    const bone = bones[0];
    const b = bone.getWorldTransform().getTranslation(new pc.Vec3());
    // THE HAND MESH, NOT THE HAND BONE. Keep the mesh instance whose own box contains the bone and
    // hide every other instance on her, so the frame contains the hand and nothing else of her.
    const insts = []; const collect = (e) => { if (e.render?.meshInstances) for (const mi of e.render.meshInstances) insts.push(mi); for (const c of e.children) collect(c); }; collect(entry.model);
    const holders = [];
    // the instance's own aabb taken through its node's world transform - the same read the
    // preflight uses, because setFromMeshInstances has already given back a box containment cannot use
    for (const mi of insts) {
      if (!mi.aabb) continue;
      const m = mi.node.getWorldTransform();
      let lo = [Infinity, Infinity, Infinity]; let hi = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < 8; i += 1) {
        const v = new pc.Vec3(i & 1 ? mi.aabb.halfExtents.x : -mi.aabb.halfExtents.x, i & 2 ? mi.aabb.halfExtents.y : -mi.aabb.halfExtents.y, i & 4 ? mi.aabb.halfExtents.z : -mi.aabb.halfExtents.z);
        m.transformPoint(v, v);
        lo = [Math.min(lo[0], v.x), Math.min(lo[1], v.y), Math.min(lo[2], v.z)];
        hi = [Math.max(hi[0], v.x), Math.max(hi[1], v.y), Math.max(hi[2], v.z)];
      }
      const inside = b.x >= lo[0] - 0.12 && b.x <= hi[0] + 0.12 && b.y >= lo[1] - 0.12 && b.y <= hi[1] + 0.12 && b.z >= lo[2] - 0.12 && b.z <= hi[2] + 0.12;
      if (inside) holders.push(mi);
    }
    for (const mi of insts) mi.visible = holders.includes(mi);
    const dir = new pc.Vec3(0.75, 0.25, -0.62).normalize();
    const at = new pc.Vec3(b.x + dir.x * 0.42, b.y + dir.y * 0.42, b.z + dir.z * 0.42);
    try { if (nf.camera.setFov) nf.camera.setFov(30); } catch (e) {}
    for (let i = 0; i < 3; i += 1) {
      nf.camera.setPosition(at.x, at.y, at.z);
      nf.camera.lookAt(new pc.Vec3(b.x, b.y, b.z));
      if (nf.flashlight?.light) nf.flashlight.light.intensity = 2.4;
      nf.step(0, 1); await wait(20);
    }
    // REMOVE the overlay nodes. Setting styles on them loses: the story card re-renders itself every
    // frame and puts the element back with its own styles, which is why two frames came back as the
    // card after a hide that ran last.
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud, #objective, #subtitles, #interaction-prompt")) {
      el.remove();
    }
    // THE CARD IS DRAWN ON THE CANVAS, NOT IN THE DOM. Removing the nodes left 0 in the document and
    // the frame still came back as the card, because it is a PlayCanvas screen element. So: switch off
    // every element component in the scene, which is the HUD, the chapter card, the objective line and
    // the subtitles in one move.
    // A STYLESHEET RULE WITH !IMPORTANT BEATS THE SYSTEM'S INLINE STYLE. Removing the nodes only made
    // the container recreate them; the card is not a canvas element either (0 element components in
    // the scene). A rule in a <style> tag survives both, and it is the lever the corridor rows needed.
    let style = document.getElementById("frame-preflight-style");
    if (!style) { style = document.createElement("style"); style.id = "frame-preflight-style"; document.head.appendChild(style); }
    style.textContent = "#chapter-card, #story-overlay, #voice-line, #hud, #objective, #objective-line, #subtitles, #subtitle, #interaction-prompt, #damage-vignette { display: none !important; visibility: hidden !important; opacity: 0 !important; }";
    const leftovers = document.querySelectorAll("#chapter-card").length;
    return { overlaysLeft: leftovers, bone: bone.name, boneAt: [+b.x.toFixed(2), +b.y.toFixed(2), +b.z.toFixed(2)], instances: insts.length, holders: holders.length, cameraAt: [+at.x.toFixed(2), +at.y.toFixed(2), +at.z.toFixed(2)] };
  });
  console.log(`[iso] ${JSON.stringify(shot)}`);
  await page.screenshot({ path: "/downloads/hand-iso.png" });
  console.log("[iso] shot hand-iso");
} finally { await browser.close(); server.close(); }
