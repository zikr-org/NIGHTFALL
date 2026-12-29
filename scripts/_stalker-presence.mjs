// Is he in the corridor before the puzzle is solved, and can you see him?
//
//   node scripts/_stalker-presence.mjs
//
// Nothing here starts him, wakes him or freezes him: the whole point is the state the game ships in
// before the gate opens. The camera is put 4 m in front of him at his chest height, the torch is lit,
// and the frame is 873x393 with the device width read back.
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { CAPTURE_VIEWPORT } from "./lib/viewport.mjs";
import { sweepStaleChrome } from "./lib/browser-guard.mjs";

sweepStaleChrome({ quiet: true });
const DIR = path.resolve(process.argv[2] ?? "dist-harness");
const DIST = Number(process.argv[3] ?? "4");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent((req.url ?? "/").split("?")[0]);
  const file = path.join(DIR, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--autoplay-policy=no-user-gesture-required"] });
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
  await page.setViewport({ width: 320, height: 180, deviceScaleFactor: 1 });
  await page.goto(`http://127.0.0.1:${server.address().port}/?presence=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 150000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });
  await page.mouse.click(160, 90);
  const ready = await page.evaluate(async () => {
    const nf = window.__nightfall;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    for (let i = 0; i < 600; i += 1) { nf.monsters.pumpLoads(); if (nf.monsters.rosterReady) return { ready: true }; await wait(50); }
    return { ready: false };
  });
  console.error("[presence] roster", JSON.stringify(ready));
  await page.setViewport({ ...CAPTURE_VIEWPORT, deviceScaleFactor: 1 });
  const device = await page.evaluate(({ w, h }) => {
    const nf = window.__nightfall;
    nf.app.graphicsDevice.resizeCanvas(w, h);
    const g = nf.app.graphicsDevice;
    return { width: g.width, height: g.height };
  }, { w: CAPTURE_VIEWPORT.width, h: CAPTURE_VIEWPORT.height });
  if (device.width !== CAPTURE_VIEWPORT.width) throw new Error(`canvas is ${device.width}, refusing to shoot`);
  const result = await page.evaluate(async ({ dist }) => {
    const nf = window.__nightfall;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    for (let i = 0; i < 240; i += 1) { if (nf.stalkerModel.loaded.has("stalker")) break; await wait(250); }
    const h = nf.stalkerRoot.getWorldTransform().getTranslation(new nf.pc.Vec3());
    nf.followCamera.update = () => {};
    nf.player.setPosition(h.x, h.y + 0.9, h.z + dist + 0.6);
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud, #objective-block, #status, #threat-warning")) {
      el.style.setProperty("display", "none", "important");
    }
    const fl = nf.flashlight;
    if (fl) { fl.acquire(); if (!fl.isOn) fl.cycle(); }
    nf.step(1 / 60, 2); await wait(30);
    nf.capture.hold(h.x, h.y + 1.35, h.z + dist, h.x, h.y + 1.15, h.z);
    nf.step(1 / 60, 2);
    const read = nf.capture.read(h.x, h.y + 1.15, h.z);
    return {
      aiState: nf.stalkerAI.state, rootEnabled: nf.stalkerRoot.enabled,
      torch: fl?.isOn ?? null, stalkerAt: { x: +h.x.toFixed(2), z: +h.z.toFixed(2) },
      onScreen: read ?? null
    };
  }, { dist: DIST });
  // The canvas backing store is resized in the page, but the element's CSS box and the compositor
  // take a moment to catch up: shot too early and the screenshot is the old small canvas in a corner.
  await new Promise((r) => setTimeout(r, 1500));
  await page.evaluate(({ w, h }) => { window.__nightfall.app.graphicsDevice.resizeCanvas(w, h); }, { w: CAPTURE_VIEWPORT.width, h: CAPTURE_VIEWPORT.height });
  await new Promise((r) => setTimeout(r, 700));
  const file = `/downloads/stalker-presence-${DIST}m.png`;
  await page.screenshot({ path: file });
  console.log(JSON.stringify({ device, file, ...result }, null, 1));
} finally {
  await browser.close();
  server.close();
}
