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
    const bones = [];
    const walk = (n) => { if (/hand|finger|wrist/i.test(n.name)) bones.push(n); for (const c of n.children) walk(c); };
    walk(entry.model);
    if (!bones.length) return { error: "no hand bone" };
    // the posed world position: read AFTER the animation has run, which is where the mesh is drawn
    const target = bones.find((b) => /^.*hand$/i.test(b.name)) ?? bones[0];
    const w = target.getWorldTransform().getTranslation(new pc.Vec3());
    window.__hand = { bone: target.name, pos: [w.x, w.y, w.z] };
    nf.followCamera.update = () => {};
    nf.player.setPosition(0, -60, 0);
    const fl = nf.flashlight;
    if (fl) { fl.acquire(); fl.setSuppressed(false); if (!fl.isOn) fl.cycle(); }
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
      el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
    }
    return { bone: target.name, bones: bones.map((b) => b.name).slice(0, 12), pos: [+w.x.toFixed(2), +w.y.toFixed(2), +w.z.toFixed(2)] };
  });
  console.log(`[hand] ${JSON.stringify(info)}`);
  if (info.error) { await browser.close(); server.close(); process.exit(2); }
  // Eight directions at 0.45 m, and each one is shot twice - with her and without her - so the frame
  // that actually contains the hand is chosen by pixels rather than by trusting an offset. The chair
  // at the bedside blocked the first three attempts.
  const R = 0.45;
  const ANGLES = [];
  for (let i = 0; i < 8; i += 1) {
    const th = (i * Math.PI) / 4;
    ANGLES.push([`a${i}`, [Math.cos(th) * R, 0.06, Math.sin(th) * R]]);
  }
  for (const [name, off] of ANGLES) {
    await page.evaluate(async ({ off }) => {
      const nf = window.__nightfall; const pc = nf.pc; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const h = window.__hand.pos;
      for (let i = 0; i < 6; i += 1) {
        nf.camera.setPosition(h[0] + off[0], h[1] + off[1], h[2] + off[2]);
        nf.camera.lookAt(new pc.Vec3(h[0], h[1], h[2]));
        if (nf.flashlight?.light) nf.flashlight.light.intensity = 1.8;
        nf.step(1 / 60, 2); await wait(25);
      }
    }, { off });
    await page.screenshot({ path: `/downloads/hand-${name}-with.png` });
    await page.evaluate(async () => { const nf = window.__nightfall; window.__hand.entry = window.__hand.entry; const e = nf.monsters.models.loaded.get("patient"); if (e) e.model.enabled = false; for (let i = 0; i < 2; i += 1) nf.step(1 / 60, 2); });
    await page.screenshot({ path: `/downloads/hand-${name}-without.png` });
    await page.evaluate(async () => { const nf = window.__nightfall; const e = nf.monsters.models.loaded.get("patient"); if (e) e.model.enabled = true; for (let i = 0; i < 2; i += 1) nf.step(1 / 60, 2); });
    console.log(`[hand] shot ${name}`);
  }
} finally { await browser.close(); server.close(); }
