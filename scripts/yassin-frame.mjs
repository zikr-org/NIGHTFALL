/** One frame of Yassin from the doorway, through the player's own follow camera - no camera is
 *  placed by hand, because the boom's own collision behaviour is part of what the view is. */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist-harness"); const PORT = 4221;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  const logs = [];
  page.on("console", (m) => { const t = m.text(); if (/yassin/.test(t)) logs.push(t.slice(0, 200)); });
  await page.goto(`http://127.0.0.1:${PORT}/?yf=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 60000 });
  const info = await page.evaluate(async () => {
    const nf = window.__nightfall;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    // stand in the lower-store doorway, facing the made-up bed
    const door = { x: -2.52, z: -50.8 }, bed = { x: -6.33, z: -52.3 };
    const dx = bed.x - door.x, dz = bed.z - door.z;
    // stand back from the bed on its open side and look along -X at it, so he is in frame and
    // the player is not standing in front of him
    // standing in the doorway itself, at the threshold, facing the bed
    nf.player.setPosition(-2.62, -2.3, -50.8);
    // the room has no fitting of its own: a player walking in is carrying the torch
    const fl = nf.flashlight;
    if (fl) { fl.acquire(); fl.setSuppressed(false); if (!fl.isOn) fl.cycle(); }
    nf.player.setEulerAngles(0, (Math.atan2(3.71, 1.5) * 180) / Math.PI, 0);
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
      el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
    }
    // real frames, so the follow camera settles and the animation runs
    for (let i = 0; i < 90; i += 1) { nf.step(1 / 60, 2); await wait(30); }
    const cam = nf.camera.getPosition();
    const yassin = nf.app.root.find((n) => n.name === "Yassin");
    const y = Array.isArray(yassin) ? yassin[0] : yassin;
    let meshes = 0;
    if (y) y.forEach((n) => { if (n.render?.meshInstances) meshes += n.render.meshInstances.length; });
    return { camera: cam.toArray().map((v) => +v.toFixed(2)), player: nf.player.getPosition().toArray().map((v) => +v.toFixed(2)), yassinFound: !!y, yassinPos: y ? y.getPosition().toArray().map((v) => +v.toFixed(3)) : null, meshes };
  });
  const file = "/downloads/yassin-doorway.png";
  await page.screenshot({ path: file });
  console.log(JSON.stringify({ info, file, logs }, null, 2));
} finally { await browser.close(); server.close(); }
