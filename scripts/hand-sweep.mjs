import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { framePreflight } from "./lib/frame-preflight.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve("dist-harness"); const PORT = 4298;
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
    // FREEZE THE WHOLE APP. She is a monster: the director moves her toward the player every frame,
    // so pausing her mixer alone leaves her walking, and the bone reads -13.44, -13.46, -12.19 on
    // three runs of the same script. A zero time scale stops every update; the renderer still draws.
    nf.app.timeScale = 0;
    nf.step(0, 1); await wait(20);
  });
  const preflight = await framePreflight(page, { targets: ["patient"] });
  console.log(`[sweep] preflight ok, patient box ${JSON.stringify(preflight.readings[0].box)}`);

  // Six directions at 0.45 m, each shot twice - with her and with her model switched off - so the
  // direction that actually contains the hand is chosen by pixels instead of by a guessed offset.
  // The ward chair at the bedside has blocked three of these already.
  // 0.9 m out with an 18 degree lens is the same apparent size as 0.45 m at 26, with twice the
  // clearance past the bedside chair that has blocked every close approach.
  const DIRS = [["north", [0, 0.1, -1]], ["east", [1, 0.1, 0]], ["above", [0.3, 0.95, 0.3]]];
  for (const [name, dir] of DIRS) {
    const at = await page.evaluate(async ({ dir }) => {
      const nf = window.__nightfall; const pc = nf.pc; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const entry = nf.monsters.models.loaded.get("patient");
      const bones = []; const walk = (n) => { if (/hand$/i.test(n.name)) bones.push(n); for (const c of n.children) walk(c); }; walk(entry.model);
      const b = bones[0].getWorldTransform().getTranslation(new pc.Vec3());
      const len = Math.hypot(dir[0], dir[1], dir[2]);
      const at = new pc.Vec3(b.x + (dir[0] / len) * 0.6, b.y + (dir[1] / len) * 0.6, b.z + (dir[2] / len) * 0.6);
      try { if (nf.camera.setFov) nf.camera.setFov(24); } catch (e) {}
      for (let i = 0; i < 3; i += 1) {
        nf.camera.setPosition(at.x, at.y, at.z);
        nf.camera.lookAt(new pc.Vec3(b.x, b.y, b.z));
        if (nf.flashlight?.light) nf.flashlight.light.intensity = 2.2;
        nf.step(0, 1); await wait(20);
      }
      window.__handBone = [+b.x.toFixed(2), +b.y.toFixed(2), +b.z.toFixed(2)];
      return [+at.x.toFixed(2), +at.y.toFixed(2), +at.z.toFixed(2)];
    }, { dir });
    // THE OVERLAYS COME OFF AGAIN BEFORE EVERY FRAME. The preflight hid them at the start and a story
    // note re-showed itself when she woke, so the first sweep's 3,809 changed pixels were a card and
    // not her. Hiding once is not hiding.
    await page.evaluate(async () => {
      const nf = window.__nightfall;
      for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud, #objective, #subtitles, #interaction-prompt")) {
        el.style.setProperty("display", "none", "important");
        el.style.setProperty("visibility", "hidden", "important");
      }
      nf.step(1 / 60, 2);
    });
    await page.screenshot({ path: `/downloads/hs-${name}-with.png` });
    await page.evaluate(async () => {
      const nf = window.__nightfall;
      const entry = nf.monsters.models.loaded.get("patient");
      entry.model.enabled = false;
      nf.step(1 / 60, 2); nf.step(1 / 60, 2);
    });
    await page.evaluate(async () => {
      const nf = window.__nightfall;
      for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud, #objective, #subtitles, #interaction-prompt")) {
        el.style.setProperty("display", "none", "important");
        el.style.setProperty("visibility", "hidden", "important");
      }
      nf.step(1 / 60, 2);
    });
    await page.screenshot({ path: `/downloads/hs-${name}-without.png` });
    await page.evaluate(async () => {
      const nf = window.__nightfall;
      nf.monsters.models.loaded.get("patient").model.enabled = true;
      nf.step(1 / 60, 2); nf.step(1 / 60, 2);
    });
    console.log(`[sweep] ${name} camera ${JSON.stringify(at)}`);
  }
  console.log(`[sweep] done`);
} finally { await browser.close(); server.close(); }
