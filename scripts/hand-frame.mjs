/** A close frame of the patient's hand.
 *
 *  The rig's rest pose is a T-pose and its stored pose is arms-down, so a camera placed off one while
 *  the mesh is drawn in the other photographs the wrong place. This reads the hand bone's WORLD
 *  transform after the animation has run - which is where the mesh is actually drawn - and shoots
 *  three angles off that, so the frame can be chosen by looking rather than by trusting a coordinate.
 */
import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve("dist-harness"); const PORT = 4317;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?hf=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 90000 });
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
    for (let i = 0; i < 6; i += 1) { nf.step(1 / 60, 2); await wait(20); }
    // FREEZE THE POSE. The mixer accumulates real delta time, so the clip sits somewhere different
    // on every run and the hand's world position moves with it - 0.48 m between two runs of the same
    // script. Pin the state's progress, step the component with a delta of zero, and the same build
    // gives the same pose every time, which makes the position a constant worth placing a camera from.
    // FREEZE THE POSE, and freeze it the way the frame is drawn. Pinning the state's progress and
    // stepping with a zero delta gives a number that repeats exactly, but the app's own frame loop
    // then advances the mixer again, so the camera aims at a pose the mesh is no longer in - the
    // first frozen read put the hand at y 0.038 and the frame came back floor. Pausing the component
    // stops the mixer itself, so the bone and the mesh stay in the same pose through the render.
    const layer = entry.anim?.baseLayer;
    if (entry.anim) { try { entry.anim.playing = false; } catch (e) { console.warn("[hand] pause", e); } }
    for (let i = 0; i < 3; i += 1) { nf.step(1 / 60, 2); await wait(20); }
    const bones = [];
    const walk = (n) => { if (/hand|finger|wrist/i.test(n.name)) bones.push(n); for (const c of n.children) walk(c); };
    walk(entry.model);
    if (!bones.length) return { error: "no hand bone" };
    // the posed world position: read AFTER the animation has run, which is where the mesh is drawn
    const target = bones.find((b) => /^.*hand$/i.test(b.name)) ?? bones[0];
    const w = target.getWorldTransform().getTranslation(new pc.Vec3());
    window.__hand = { bone: target.name, pos: [w.x, w.y, w.z] };
    // read it a second time after another zero step: if the freeze holds, the number does not move
    // and again after another step: if the pause holds, the number does not move
    nf.step(1 / 60, 2); await wait(20);
    const again = target.getWorldTransform().getTranslation(new pc.Vec3());
    window.__hand.again = [again.x, again.y, again.z];
    nf.followCamera.update = () => {};
    nf.player.setPosition(0, -60, 0);
    const fl = nf.flashlight;
    if (fl) { fl.acquire(); fl.setSuppressed(false); if (!fl.isOn) fl.cycle(); }
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
      el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
    }
    return { bone: target.name, state: layer?.activeState, paused: entry.anim ? entry.anim.playing === false : false, pos: [+w.x.toFixed(3), +w.y.toFixed(3), +w.z.toFixed(3)], again: [+again.x.toFixed(3), +again.y.toFixed(3), +again.z.toFixed(3)] };
  });
  console.log(`[hand] ${JSON.stringify(info)}`);
  if (info.error) { await browser.close(); server.close(); process.exit(2); }
  // Two angles at 1.0 m with an 18 degree lens - about 0.32 m of height, hand-sized. The first
  // attempt orbited at 0.45 m and photographed the ward chair three times running, so the camera
  // now stands back far enough that a chair cannot fill it.
  const ANGLES = [["above", [0.30, 1.00, 0.30]], ["far", [0.85, 0.16, -0.55]]];
  for (const [name, off] of ANGLES) {
    await page.evaluate(async ({ off }) => {
      const nf = window.__nightfall; const pc = nf.pc; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const h = window.__hand.pos;
      try { if (nf.camera.setFov) nf.camera.setFov(18); } catch (e) {}
      for (let i = 0; i < 4; i += 1) {
        nf.camera.setPosition(h[0] + off[0], h[1] + off[1], h[2] + off[2]);
        nf.camera.lookAt(new pc.Vec3(h[0], h[1], h[2]));
        if (nf.flashlight?.light) nf.flashlight.light.intensity = 2.2;
        nf.step(1 / 60, 2); await wait(25);
      }
    }, { off });
    await page.screenshot({ path: `/downloads/hand-${name}.png` });
    console.log(`[hand] shot ${name}`);
  }
} finally { await browser.close(); server.close(); }
