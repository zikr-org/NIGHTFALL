/** The warden at the distance a player meets him: player 3.46 m from him, facing him, torch lit,
 *  the game's own follow camera. Loads him by placing the player inside the 26 m radius and letting
 *  the event loop turn (a synchronous step loop starves the async load). */
import puppeteer from "puppeteer-core";
import sharp from "sharp";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist-harness"); const PORT = 4237;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  const logs = [];
  page.on("console", (m) => { const t = m.text(); if (/warden/.test(t)) logs.push(t.slice(0, 160)); });
  await page.goto(`http://127.0.0.1:${PORT}/?wf=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 60000 });
  const info = await page.evaluate(async () => {
    const nf = window.__nightfall;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const models = nf.monsters.models;
    const def = models.definitions.find((d) => d.id === "warden");
    const p = def.spawn ?? def.position ?? { x: 7, y: -3.2, z: -45 };
    // stand 3.46 m in front of him so the load radius is satisfied and the camera sees him
    nf.player.setPosition(p.x, (p.y ?? 0) + 0.9, (p.z ?? 0) + 3.46);
    for (let i = 0; i < 60; i += 1) { await wait(250); if (models.loaded.has("warden")) break; }
    const entry = models.loaded.get("warden");
    if (!entry) return { error: "warden never loaded", loaded: [...models.loaded.keys()] };
    const t = entry.model.getWorldTransform().getTranslation();
    const dx = t.x - nf.player.getPosition().x, dz = t.z - nf.player.getPosition().z;
    nf.player.setEulerAngles(0, (Math.atan2(-dx, -dz) * 180) / Math.PI, 0);
    const fl = nf.flashlight;
    if (fl) { fl.acquire(); fl.setSuppressed(false); if (!fl.isOn) fl.cycle(); }
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
      el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
    }
    // The follow camera collapses to the player's own position in this room, so the frame is shot
    // from a camera placed 3.46 m from him at eye height - the distance is the measurement, and the
    // boom's behaviour here is a separate fault to look at rather than a thing to shoot through.
    nf.followCamera.update = () => {};
    // The model child sits at world y 0 while the room floor is -3.2: the creature's entity is on
    // the floor and the model is lifted by its ground correction, so the camera has to be placed
    // from the ROOM's floor, not from the model's world y.
    const host = (() => { const r = nf.app.root.find((x) => x.name === "Monster_warden"); return Array.isArray(r) ? r[0] : r; })();
    const h = host ? host.getWorldTransform().getTranslation() : t;
    // where the meshes actually are, in world space
    let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    entry.model.forEach((n) => {
      const e = n;
      if (e.render?.meshInstances) for (const mi of e.render.meshInstances) {
        const bb = mi.aabb;
        if (!bb) continue;
        const lo = bb.getMin(), hi = bb.getMax();
        minY = Math.min(minY, lo.y); maxY = Math.max(maxY, hi.y);
        minX = Math.min(minX, lo.x); maxX = Math.max(maxX, hi.x);
        minZ = Math.min(minZ, lo.z); maxZ = Math.max(maxZ, hi.z);
      }
    });
    nf.camera.setPosition(h.x, (minY + maxY) / 2 + 0.3, h.z + 3.46);
    nf.camera.lookAt(new nf.pc.Vec3(h.x, (minY + maxY) / 2, h.z));
    for (let i = 0; i < 40; i += 1) { nf.step(1 / 60, 2); await wait(30); }
    const cam = nf.camera.getPosition();
    const dist = Math.hypot(cam.x - t.x, cam.z - t.z);
    let instances = 0;
    entry.model.forEach((n) => { if (n.render?.meshInstances) instances += n.render.meshInstances.length; });
    return { aabb: [minX, minY, minZ, maxX, maxY, maxZ].map((v) => +v.toFixed(2)), modelWorld: [+t.x.toFixed(2), +t.y.toFixed(2), +t.z.toFixed(2)], hostWorld: [+h.x.toFixed(2), +h.y.toFixed(2), +h.z.toFixed(2)], player: nf.player.getPosition().toArray().map((v) => +v.toFixed(2)), camera: cam.toArray().map((v) => +v.toFixed(2)), cameraToWarden: +dist.toFixed(2), instances, torch: fl?.isOn ?? null };
  });
  const file = "/downloads/warden-hood-346.png";
  await page.screenshot({ path: file });
  const st = await sharp(file).greyscale().stats();
  console.log(JSON.stringify({ info, file, mean: +st.channels[0].mean.toFixed(2), logs }, null, 2));
} finally { await browser.close(); server.close(); }
