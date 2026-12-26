/** A close frame of the patient's hand.
 *
 *  The rig's rest pose is a T-pose and its stored pose is arms-down, so a camera placed off one while
 *  the mesh is drawn in the other photographs the wrong place. This reads the hand bone's WORLD
 *  transform after the animation has run - which is where the mesh is actually drawn - and shoots
 *  three angles off that, so the frame can be chosen by looking rather than by trusting a coordinate.
 */
import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import fs from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve("dist-harness"); const PORT = 4325;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 873, height: 393 });
  await page.goto(`http://127.0.0.1:${PORT}/?cap=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });
  const res = await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    await wait(1500);
    nf.followCamera.update = () => {};
    const fl = nf.flashlight; if (fl) { fl.acquire(); fl.setSuppressed(false); if (!fl.isOn) fl.cycle(); }
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
      el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
    }
    const cam = nf.camera;
    cam.setPosition(0, 1.6, 6);
    cam.lookAt(new pc.Vec3(0, 1.6, -6));
    const has = { render: typeof nf.app.render, draw: typeof nf.app.draw, tick: typeof nf.app.tick, autoRender: nf.app.autoRender };
    // stop the loop and draw one frame ourselves, then read the canvas in the same tick
    nf.app.autoRender = false;
    const canvas = document.querySelector("canvas");
    let dataUrl = null; let err = null;
    try {
      if (typeof nf.app.render === "function") nf.app.render();
      else if (typeof nf.app.draw === "function") nf.app.draw();
      dataUrl = canvas.toDataURL("image/png");
    } catch (e) { err = String(e).slice(0, 120); }
    nf.app.autoRender = true;
    return { has, err, len: dataUrl ? dataUrl.length : 0, head: dataUrl ? dataUrl.slice(0, 40) : null, dataUrl };
  });
  console.log(`[cap] ${JSON.stringify({ has: res.has, err: res.err, len: res.len })}`);
  if (res.dataUrl) { fs.writeFileSync(process.env.CAP_OUT ?? "/downloads/cap-test.png", Buffer.from(res.dataUrl.split(",")[1], "base64")); console.log(`[cap] wrote`); }
} finally { await browser.close(); server.close(); }
