/** The corridor at the doorway pose, the pose standard applied: player on the room's floor, rig
 *  hidden, chapter card and objective line killed on an interval (the chapter system re-shows them),
 *  torch at the shipping value, nothing between camera and room. */
import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve("dist-harness"); const PORT = 4315;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270, deviceScaleFactor: 1 });
  await page.goto(`http://127.0.0.1:${PORT}/?ff=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });
  await page.evaluate(async () => {
    const nf = window.__nightfall; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const kill = () => { for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) { el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important"); if ("hidden" in el) el.hidden = true; } };
    kill(); setInterval(kill, 100);
    nf.followCamera.update = () => {};
    if (nf.playerRig?.root) nf.playerRig.root.enabled = false;
    if (nf.companionRig?.root) nf.companionRig.root.enabled = false;
    const fl = nf.flashlight; fl.acquire(); fl.setSuppressed(false); if (!fl.isOn) fl.cycle();
    for (let i = 0; i < 10; i += 1) { nf.step(1 / 60, 2); await wait(25); }
  });
  for (const [name, pitch] of [["row-corridor-n", -2], ["row-corridor-feet", -25]]) {
    await page.evaluate(async ({ pitch }) => {
      const nf = window.__nightfall; const pc = nf.pc; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      for (let i = 0; i < 6; i += 1) {
        nf.player.setPosition(0, 0, 14.3);
        nf.camera.setPosition(0, 1.6, 14.3);
        nf.camera.setEulerAngles(pitch, 0, 0);
        if (nf.flashlight?.light) nf.flashlight.light.intensity = 1.8;
        nf.step(1 / 60, 2); await wait(25);
      }
    }, { pitch });
    await page.screenshot({ path: `/downloads/${name}.png` });
    console.log(`[floor] ${name} shot at pitch ${pitch}`);
  }
} finally { await browser.close(); server.close(); }
