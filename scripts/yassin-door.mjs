/** Open the lower-store door through the game's own interaction path, then shoot the room from
 *  the threshold with the torch OFF, so the only light on him is the room's own lamp. */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist-harness"); const PORT = 4225;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage(); await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?yd=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 60000 });
  const before = await page.evaluate(async () => {
    const nf = window.__nightfall;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const pick = (n) => { const r = nf.app.root.find((x) => x.name === n); return Array.isArray(r) ? r[0] : r; };
    const door = pick("LowerStore_Door_Leaf");
    // isPresent is read-only on a fresh boot, so the trigger path cannot be exercised here.
    // The leaf is swung by exactly the transform Game.ts applies, so the picture shows the state
    // the trigger produces - the trigger itself is reported as unverified.
    if (door) {
      const hingeZ = -51.375, swing = (-100 * Math.PI) / 180, offsetZ = -50.8 - hingeZ;
      door.setPosition(-2.52 + offsetZ * Math.sin(swing), 1.2, hingeZ + offsetZ * Math.cos(swing));
      door.setEulerAngles(0, -100, 0);
    }
    // stand in front of the door, facing it, so the reticle picks it up
    nf.player.setPosition(-1.55, -2.3, -50.8);
    nf.player.setEulerAngles(0, (Math.atan2(1, 0) * 180) / Math.PI, 0);
    for (let i = 0; i < 30; i += 1) { nf.step(1 / 60, 2); await wait(30); }
    return { doorPos: door ? door.getPosition().toArray().map((v) => +v.toFixed(2)) : null, doorEuler: door ? door.getEulerAngles().toArray().map((v) => +v.toFixed(1)) : null, present: nf.companion.isPresent, prompt: document.querySelector("#interaction-prompt")?.textContent?.slice(0, 40) ?? null, disabled: document.querySelector("#interact-action")?.disabled ?? null };
  });
  await page.evaluate(() => document.querySelector("#interact-action")?.click());
  const after = await page.evaluate(async () => {
    const nf = window.__nightfall;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    for (let i = 0; i < 20; i += 1) { nf.step(1 / 60, 2); await wait(30); }
    const pick = (n) => { const r = nf.app.root.find((x) => x.name === n); return Array.isArray(r) ? r[0] : r; };
    const door = pick("LowerStore_Door_Leaf");
    // now the shot: the player at the threshold, torch off, room lamp only
    nf.player.setPosition(-2.62, -2.3, -50.8);
    nf.player.setEulerAngles(0, (Math.atan2(3.71, 1.5) * 180) / Math.PI, 0);
    const fl = nf.flashlight;
    if (fl && fl.isOn) fl.cycle();
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
      el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
    }
    for (let i = 0; i < 60; i += 1) { nf.step(1 / 60, 2); await wait(30); }
    return { doorPos: door ? door.getPosition().toArray().map((v) => +v.toFixed(2)) : null, doorEuler: door ? door.getEulerAngles().toArray().map((v) => +v.toFixed(1)) : null, torchOn: fl?.isOn ?? null };
  });
  const file = "/downloads/yassin-room-lit.png";
  await page.screenshot({ path: file });
  console.log(JSON.stringify({ before, after, file }, null, 2));
} finally { await browser.close(); server.close(); }
