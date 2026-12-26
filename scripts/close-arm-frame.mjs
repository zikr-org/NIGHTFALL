/** Close frame of one clothed arm, for the speckle: is it coplanar cloth or depth precision?
 *  Also confirms the generated eye cue is gone from the model graph. */
import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve("dist-harness"); const PORT = 4281;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?ca2=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });
  const info = await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const models = nf.monsters.models;
    const id = "patient";
    const def = models.definitions.find((d) => d.id === id);
    const p = def.spawn ?? def.position ?? { x: 0, y: 0, z: 0 };
    nf.player.setPosition(p.x, (p.y ?? 0) + 0.9, (p.z ?? 0) + 3.46);
    for (let i = 0; i < 80; i += 1) { await wait(250); if (models.loaded.has(id)) break; }
    const entry = models.loaded.get(id);
    if (!entry) return { error: "not loaded" };
    for (let i = 0; i < 20; i += 1) { nf.step(1 / 60, 2); await wait(20); }
    try { nf.monsters.wake(id); } catch (e) {}
    for (let i = 0; i < 4; i += 1) { nf.step(1 / 60, 2); await wait(20); }
    // any generated eye left anywhere in the graph?
    const eyeNodes = [];
    entry.model.forEach((n) => { if (/_eye_/i.test(n.name)) eyeNodes.push(n.name); });
    // find the upper arm bone and frame it close, from the outside
    const arm = entry.model.findByName("mixamorig:RightArm") ?? entry.model.findByName("mixamorig:LeftArm");
    const h = entry.model.getWorldTransform().getTranslation(new pc.Vec3());
    const aw = arm ? arm.getWorldTransform().getTranslation(new pc.Vec3()) : h;
    nf.followCamera.update = () => {};
    nf.player.setPosition(0, -60, 0);
    nf.camera.setPosition(aw.x + 0.55, aw.y + 0.15, aw.z + 0.55);
    nf.camera.lookAt(aw);
    const fl = nf.flashlight;
    if (fl) { fl.acquire(); fl.setSuppressed(false); if (!fl.isOn) fl.cycle(); }
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
      el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
    }
    for (let i = 0; i < 6; i += 1) { nf.step(1 / 60, 2); await wait(25); }
    return { eyeNodes, armFound: !!arm, armWorld: [+aw.x.toFixed(2), +aw.y.toFixed(2), +aw.z.toFixed(2)], torchOn: !!(fl && fl.isOn) };
  });
  await page.screenshot({ path: "/downloads/close-arm-patient.png" });
  console.log(JSON.stringify(info, null, 1));
} finally { await browser.close(); server.close(); }
