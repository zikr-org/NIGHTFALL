/** Walk the ending: ?debug&ending forces Lilian present, the player stands at the lower-store
 *  door, the game's own interaction opens it, and the frames are shot after that - the door state
 *  is the code's, not a probe's. */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist-harness"); const PORT = 4231;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage(); await page.setViewport({ width: 480, height: 270 });
  const logs = [];
  page.on("console", (m) => { const t = m.text(); if (/debug|yassin|monsters\] warden/i.test(t)) logs.push(t.slice(0, 140)); });
  await page.goto(`http://127.0.0.1:${PORT}/?debug&ending`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 60000 });
  const before = await page.evaluate(async () => {
    const nf = window.__nightfall;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const pick = (n) => { const r = nf.app.root.find((x) => x.name === n); return Array.isArray(r) ? r[0] : r; };
    // stand at the door, facing west into it, so the reticle selects the leaf
    nf.player.setPosition(-1.2, -2.3, -50.8);
    nf.player.setEulerAngles(0, 90, 0);
    for (let i = 0; i < 40; i += 1) { nf.step(1 / 60, 2); await wait(30); }
    const door = pick("LowerStore_Door_Leaf");
    return { present: nf.companion?.isPresent ?? null, door: door ? { pos: door.getPosition().toArray().map((v) => +v.toFixed(2)), euler: door.getEulerAngles().toArray().map((v) => +v.toFixed(1)) } : null, prompt: document.querySelector("#interaction-prompt")?.textContent?.slice(0, 40) ?? null };
  });
  const clicked = await page.evaluate(() => {
    const btn = document.querySelector("#interact-action");
    const prompt = document.querySelector("#interaction-prompt")?.textContent ?? "";
    const isDoor = /المخزن/.test(prompt);
    if (isDoor && btn) btn.click();
    return { prompt: prompt.slice(0, 40), isDoor, clicked: isDoor };
  });
  const after = await page.evaluate(async () => {
    const nf = window.__nightfall;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    for (let i = 0; i < 30; i += 1) { nf.step(1 / 60, 2); await wait(30); }
    const pick = (n) => { const r = nf.app.root.find((x) => x.name === n); return Array.isArray(r) ? r[0] : r; };
    const door = pick("LowerStore_Door_Leaf");
    const note = document.querySelector("#story-overlay")?.textContent?.slice(0, 60) ?? null;
    // frame 1: the threshold, follow camera, torch off
    nf.player.setPosition(-2.62, -2.3, -50.8);
    nf.player.setEulerAngles(0, (Math.atan2(3.71, 1.5) * 180) / Math.PI, 0);
    const fl = nf.flashlight;
    if (fl && fl.isOn) fl.cycle();
    for (const el of document.querySelectorAll("#chapter-card, #voice-line, #hud")) {
      el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
    }
    for (let i = 0; i < 60; i += 1) { nf.step(1 / 60, 2); await wait(30); }
    return { door: door ? { pos: door.getPosition().toArray().map((v) => +v.toFixed(2)), euler: door.getEulerAngles().toArray().map((v) => +v.toFixed(1)) } : null, note, torchOn: fl?.isOn ?? null };
  });
  await page.screenshot({ path: "/downloads/ending-threshold.png" });
  const inside = await page.evaluate(async () => {
    const nf = window.__nightfall;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    nf.player.setPosition(-3.1, -2.3, -52.3);
    nf.followCamera.update = () => {};
    nf.camera.setPosition(-4.3, -1.95, -52.3);
    nf.camera.lookAt(new nf.pc.Vec3(-6.4, -2.55, -52.3));
    for (let i = 0; i < 20; i += 1) { nf.step(1 / 60, 2); await wait(30); }
    return { camera: nf.camera.getPosition().toArray().map((v) => +v.toFixed(2)) };
  });
  await page.screenshot({ path: "/downloads/ending-inside.png" });
  console.log(JSON.stringify({ before, clicked, after, inside, logs }, null, 2));
} finally { await browser.close(); server.close(); }
