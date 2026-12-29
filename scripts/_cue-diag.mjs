import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist-harness");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--autoplay-policy=no-user-gesture-required"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 120000, polling: 500 });
  const out = await page.evaluate(async () => {
    const nf = window.__nightfall;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    for (let i = 0; i < 600; i += 1) { nf.monsters.pumpLoads(); if (nf.monsters.rosterReady) break; await wait(100); }
    const audio = { ready: nf.audio.isReady, state: nf.audio.context?.state ?? null, muted: nf.audio.isMuted };
    const seen = [];
    const original = nf.soundscape.playCue;
    nf.soundscape.playCue = function (...args) { seen.push(args[0]); return original.apply(this, args); };
    nf.soundscape.playCue("whisper");
    const direct = seen.slice();
    // Start the stalker with the player 6 m in front of it, torch on.
    const host = nf.stalkerRoot;
    const h = host.getWorldTransform().getTranslation(new nf.pc.Vec3());
    nf.player.setPosition(h.x, h.y + 0.05, h.z + 6);
    nf.followCamera.update = () => {};
    nf.capture.hold(h.x, h.y + 0.6, h.z + 6, h.x, h.y + 0.1, h.z);
    nf.flashlight.acquire(); if (!nf.flashlight.isOn) nf.flashlight.cycle();
    nf.stalkerAI.start();
    const threat = document.querySelector("#threat-warning");
    const frames = [];
    for (let i = 0; i < 60 * 6; i += 1) {
      nf.step(1 / 60, 1);
      if (i % 15 === 0) frames.push({ t: +(i / 60).toFixed(2), state: nf.stalkerAI.currentState, threat: threat?.textContent ?? null, d: +nf.player.getPosition().distance(host.getPosition()).toFixed(2) });
    }
    return { audio, direct, cueCalls: seen, frames, torch: nf.flashlight.isOn };
  });
  console.log(JSON.stringify(out, null, 1));
} finally { await browser.close(); server.close(); }
