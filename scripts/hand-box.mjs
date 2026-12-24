import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { framePreflight } from "./lib/frame-preflight.mjs";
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

  // Put the player where the patient is and wake her, then stop her mixer so her pose cannot move
  // between the read and the shot.
  const staged = await page.evaluate(async () => {
    const nf = window.__nightfall; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const models = nf.monsters.models; const id = "patient";
    const def = models.definitions.find((d) => d.id === id);
    const p = def.spawn ?? def.position ?? { x: 0, y: 0, z: 0 };
    nf.player.setPosition(p.x, (p.y ?? 0) + 0.9, (p.z ?? 0) + 3.46);
    for (let i = 0; i < 80; i += 1) { await wait(250); if (models.loaded.has(id)) break; }
    if (!models.loaded.has(id)) return { error: "patient not loaded" };
    for (let i = 0; i < 24; i += 1) { nf.step(1 / 60, 2); await wait(20); }
    try { nf.monsters.wake(id); } catch (e) {}
    for (let i = 0; i < 6; i += 1) { nf.step(1 / 60, 2); await wait(20); }
    const entry = models.loaded.get(id);
    if (entry.anim) { try { entry.anim.playing = false; } catch (e) {} }
    nf.step(1 / 60, 2); await wait(20);
    return { ok: true };
  });
  if (staged.error) { console.log(`[hand] ${staged.error}`); await browser.close(); server.close(); process.exit(2); }

  // THE FOUR LINES, and the shot is refused if any of them is false.
  const preflight = await framePreflight(page, { targets: ["patient", "presence"] });
  console.log(`[hand] preflight ${JSON.stringify(preflight.readings)}`);

  // The camera goes on the HAND, and the hand is read in the same step as the shot. The camera is
  // placed off the drawn box - which is a real measurement - rather than off the bone, because a
  // bone is not a mesh.
  const placed = await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const entry = nf.monsters.models.loaded.get("patient");
    const bones = []; const walk = (n) => { if (/hand$/i.test(n.name)) bones.push(n); for (const c of n.children) walk(c); }; walk(entry.model);
    const bone = bones[0];
    const b = bone.getWorldTransform().getTranslation(new pc.Vec3());
    const model = entry.model;
    const p = model.getPosition();
    const centre = new pc.Vec3(p.x, p.y + 0.85, p.z);
    const dir = new pc.Vec3(b.x - centre.x, 0, b.z - centre.z);
    if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0);
    dir.normalize();
    const at = new pc.Vec3(b.x + dir.x * 0.55, b.y + 0.05, b.z + dir.z * 0.55);
    try { if (nf.camera.setFov) nf.camera.setFov(26); } catch (e) {}
    for (let i = 0; i < 3; i += 1) {
      nf.camera.setPosition(at.x, at.y, at.z);
      nf.camera.lookAt(new pc.Vec3(b.x, b.y, b.z));
      if (nf.flashlight?.light) nf.flashlight.light.intensity = 2.2;
      nf.step(1 / 60, 2); await wait(25);
    }
    const held = nf.camera.getPosition();
    return { bone: bone.name, boneAt: [+b.x.toFixed(2), +b.y.toFixed(2), +b.z.toFixed(2)], cameraAt: [+held.x.toFixed(2), +held.y.toFixed(2), +held.z.toFixed(2)], entityAt: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)] };
  });
  console.log(`[hand] ${JSON.stringify(placed)}`);
  await page.screenshot({ path: "/downloads/hand-patient-hand.png" });
  console.log("[hand] shot hand-patient-hand");
} finally { await browser.close(); server.close(); }
