/** Is the circuit panel's face black because of its material or because its normal points into the
 *  wall? Replace the material with a mid grey and re-shoot: a face that lights up is a material
 *  problem, a face that stays black is a normal or winding problem. The board's own region is
 *  measured by projecting its eight corners, because a centre-of-frame number stops counting it the
 *  moment it is moved out of the middle. */
import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
sweepStaleChrome({ quiet: true });
const DIR = path.resolve("dist-harness"); const PORT = 4307;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { const rel = decodeURIComponent((req.url ?? "/").split("?")[0]); const file = path.join(DIR, rel === "/" ? "index.html" : rel); try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); } catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); } });
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?bf=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });
  const info = await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    nf.followCamera.update = () => {};
    nf.player.setPosition(0, -60, 0);
    const fl = nf.flashlight;
    if (fl) { fl.acquire(); fl.setSuppressed(false); if (!fl.isOn) fl.cycle(); }
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
      el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
    }
    window.__pose = () => { nf.camera.setPosition(0, 1.6, -14); nf.camera.lookAt(new pc.Vec3(0, 1.5, 4)); };
    for (let i = 0; i < 8; i += 1) { window.__pose(); if (fl?.light) fl.light.intensity = 1.8; nf.step(1 / 60, 2); await wait(25); }
    let board = null;
    const walk = (e) => { if (!board && e.name === "CircuitPanel_Board") board = e; for (const ch of e.children) walk(ch); };
    walk(nf.app.root);
    if (!board) return { error: "no board" };
    window.__board = board;
    const mi = board.render.meshInstances[0];
    // project the eight corners of the board's AABB into the frame
    const bb = mi.aabb;
    const mn = bb.getMin(), mx = bb.getMax();
    const cam = nf.camera.camera;
    const pts = [];
    for (const x of [mn.x, mx.x]) for (const y of [mn.y, mx.y]) for (const z of [mn.z, mx.z]) {
      const out = new pc.Vec3();
      cam.worldToScreen(new pc.Vec3(x, y, z), out);
      pts.push([Math.round(out.x), Math.round(out.y), +out.z.toFixed(2)]);
    }
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    return {
      material: mi.material?.name ?? "(unnamed)",
      aabb: { min: [+mn.x.toFixed(2), +mn.y.toFixed(2), +mn.z.toFixed(2)], max: [+mx.x.toFixed(2), +mx.y.toFixed(2), +mx.z.toFixed(2)] },
      region: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
      diffuse: mi.material?.diffuse ? [mi.material.diffuse.r, mi.material.diffuse.g, mi.material.diffuse.b].map((v) => +v.toFixed(2)) : null,
      emissive: mi.material?.emissive ? [mi.material.emissive.r, mi.material.emissive.g, mi.material.emissive.b].map((v) => +v.toFixed(2)) : null,
      emissiveIntensity: mi.material?.emissiveIntensity ?? null,
      cull: mi.material?.cull ?? null,
      twoSided: mi.material?.twoSidedLighting ?? null
    };
  });
  console.log(`[board] ${JSON.stringify(info)}`);
  await page.screenshot({ path: "/downloads/board-base.png" });
  const grey = await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const m = window.__board.render.meshInstances[0].material;
    window.__origMat = m;
    const g = new pc.StandardMaterial();
    g.name = "boardProbeGrey";
    g.diffuse = new pc.Color(0.6, 0.6, 0.6);
    g.emissive = new pc.Color(0, 0, 0);
    g.update();
    window.__board.render.meshInstances[0].material = g;
    for (let i = 0; i < 4; i += 1) { window.__pose(); nf.step(1 / 60, 2); await wait(20); }
    return { applied: true };
  });
  await page.screenshot({ path: "/downloads/board-grey.png" });
  const emis = await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const g = window.__board.render.meshInstances[0].material;
    g.emissive = new pc.Color(0.55, 0.55, 0.55);
    g.emissiveIntensity = 1;
    g.update();
    for (let i = 0; i < 4; i += 1) { window.__pose(); nf.step(1 / 60, 2); await wait(20); }
    return { applied: true };
  });
  await page.screenshot({ path: "/downloads/board-emissive.png" });
  console.log(`[board] grey ${JSON.stringify(grey)} emissive ${JSON.stringify(emis)}`);
} finally { await browser.close(); server.close(); }
