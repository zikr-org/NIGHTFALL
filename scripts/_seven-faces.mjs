// One creature, one frame, at the size the phone actually renders.
//
//   node scripts/_seven-faces.mjs <dir> [--only id,id] [--dist 3] [--torch 0|1] [--aim 1.0]
//
// The roster is loaded before control (rosterReady), so nothing here waits on a parse. The camera
// is pinned at the creature's own eye height, `dist` metres in front of it on +Z, aimed at its
// chest; the follow camera is stopped so nothing overwrites the pose. HUD and chapter card are
// hidden, because the question is what the creature reads as and not what the UI says.
//
// Every frame is written to /downloads/faces-<id>-<dist>m.png at CAPTURE_VIEWPORT (873x393), and
// the run prints, per creature: the projected body rect in pixels, the eye node's screen position
// when the rig has one, and the head bone's world position - so "the face is in frame" is measured.
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { CAPTURE_VIEWPORT } from "./lib/viewport.mjs";
import { sweepStaleChrome } from "./lib/browser-guard.mjs";

sweepStaleChrome({ quiet: true });
const DIR = path.resolve(process.argv[2] ?? "dist-harness");
const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const ONLY = arg("--only", null)?.split(",") ?? null;
const DIST = Number(arg("--dist", "3"));
const TORCH = arg("--torch", "1") === "1";
const AIM = Number(arg("--aim", "1.0"));
const YAW = arg("--yaw", null);
const FACE_YAW = YAW === null ? null : (Number(YAW) * Math.PI) / 180;
const OUT = arg("--out", "/downloads");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent((req.url ?? "/").split("?")[0]);
  const file = path.join(DIR, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio", "--autoplay-policy=no-user-gesture-required"]
});
const out = {};
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
  // Boot small, shoot at the phone's size. At 873x393 this box spends 80-95 s in the boot alone
  // (SwiftShader draws every frame of it), which leaves no room for the captures. The canvas is
  // FILLMODE_FILL_WINDOW, so the resize below gives a real 873x393 render; the render tier is the
  // harness's own, so detail here is a floor for the phone and never a ceiling.
  // Boot small, then move the canvas backing store itself. A viewport change alone does not move it
  // on this build (measured: css 873x393, device still 480x270, 9 s later), and a 480x270 frame
  // upscaled is not evidence about a 2400x1080 phone. resizeCanvas is the same call the engine makes
  // on a window resize, so what is shot afterwards is a real 873x393 render.
  // Boot size is a cost knob and nothing else: the capture below resizes the canvas backing store
  // and refuses to shoot unless the device really is the phone size. A smaller boot only buys back
  // the seconds the roster walk spends in software rasterisation.
  const BOOT = (arg("--boot", "480x270")).split("x").map(Number);
  await page.setViewport({ width: BOOT[0], height: BOOT[1], deviceScaleFactor: 1 });
  const t0 = Date.now();
  await page.goto(`http://127.0.0.1:${server.address().port}/?faces=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 150000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });
  console.error("[faces] handle at", Date.now() - t0, "ms");
  // Advance the load queue from here rather than once per frame: at 873x393 this box renders a
  // frame every 3-9 s, so the game's own per-frame pump would take a minute to walk the roster.
  const pumped = await page.evaluate(async () => {
    const nf = window.__nightfall;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    for (let i = 0; i < 600; i += 1) {
      nf.monsters.pumpLoads();
      if (nf.monsters.rosterReady) return { ready: true, at: Math.round(performance.now()) };
      await wait(100);
    }
    return { ready: false, at: Math.round(performance.now()) };
  });
  console.error("[faces] roster", JSON.stringify(pumped));
  await page.setViewport({ ...CAPTURE_VIEWPORT, deviceScaleFactor: 1 });
  const device = await page.evaluate(({ w, h }) => {
    const nf = window.__nightfall;
    nf.app.graphicsDevice.resizeCanvas(w, h);
    nf.app.resizeCanvas?.(w, h);
    const g = nf.app.graphicsDevice;
    return { width: g.width, height: g.height, css: [window.innerWidth, window.innerHeight] };
  }, { w: CAPTURE_VIEWPORT.width, h: CAPTURE_VIEWPORT.height });
  if (device.width !== CAPTURE_VIEWPORT.width) throw new Error(`canvas is ${device.width}x${device.height}, not the phone size - refusing to shoot`);
  const unusedDevice = await page.evaluate(() => {
    const g = window.__nightfall.app.graphicsDevice;
    return { width: g.width, height: g.height, css: [window.innerWidth, window.innerHeight] };
  });
  console.error("[faces] device after resize", JSON.stringify(device));
  // The stalker is not one of the director's six: it is mounted by Game.ts and driven by
  // StalkerAISystem, so its definition is not in models.definitions. It is still a creature with a
  // face, and it is the one the player meets first.
  const all = await page.evaluate(() => [...window.__nightfall.monsters.models.definitions.map((d) => d.id), "stalker"]);
  const ids = ONLY ? all.filter((id) => ONLY.includes(id)) : all;
  for (const id of ids) {
    const setup = await page.evaluate(async ({ id, dist, torch, aim, yaw }) => {
      const nf = window.__nightfall;
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      // The stalker wears a second MonsterModelSystem instance (Game.ts mounts it on the AI's own
      // entity), so its model is not in the director's map.
      const system = id === "stalker" ? nf.stalkerModel : nf.monsters.models;
      for (let i = 0; i < 240; i += 1) { if (system.loaded.has(id)) break; await wait(250); }
      const entry = system.loaded.get(id);
      if (!entry) return { error: "not loaded" };
      const host = id === "stalker" ? nf.stalkerRoot : entry.model.parent;
      const h = host.getWorldTransform().getTranslation(new nf.pc.Vec3());
      // A creature that is walking is not a frame: freeze holds it in place, facing the camera.
      if (id === "stalker" && nf.stalkerRoot) nf.stalkerRoot.enabled = true;
      try { nf.monsters.wake(id); nf.monsters.freeze(id, "idle"); } catch { /* not the director's */ }
      nf.followCamera.update = () => {};
      nf.player.setPosition(h.x, h.y + 0.9, h.z - 0.4);
      for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud, #objective-block, #status, #threat-warning")) {
        el.style.setProperty("display", "none", "important");
        el.style.setProperty("visibility", "hidden", "important");
      }
      const fl = nf.flashlight;
      if (fl) {
        fl.acquire();
        // First cycle from off is what lights it; acquire() only grants the torch.
        if (torch && !fl.isOn) fl.cycle();
        if (!torch && fl.isOn) fl.cycle();
      }
      nf.step(1 / 60, 2); await wait(20);
      // Which way he ends up facing is the AI's business, not the camera's: at close range the stalker
      // turns to the player, who is placed 0.4 m in front of him for the shot, so a frame taken
      // without this can be his back. --yaw pins his facing at the moment of capture.
      if (yaw !== null && host.setEulerAngles) host.setEulerAngles(0, yaw, 0);
      nf.capture.hold(h.x, h.y + 1.55, h.z + dist, h.x, h.y + aim, h.z);
      nf.step(1 / 60, 2);
      const read = nf.capture.read(h.x, h.y + aim, h.z);
      // Projected body rect and the eye node, if the rig has one.
      let minx = 1e9, miny = 1e9, maxx = -1e9, maxy = -1e9, any = false, instances = 0;
      entry.model.forEach((node) => {
        if (!node.render?.meshInstances) return;
        for (const mi of node.render.meshInstances) {
          instances += 1;
          const box = mi.aabb;
          if (!box) continue;
          const wt = mi.node.getWorldTransform();
          for (const sx of [0, 1]) for (const sy of [0, 1]) for (const sz of [0, 1]) {
            const p = new nf.pc.Vec3(sx ? box.getMax().x : box.getMin().x, sy ? box.getMax().y : box.getMin().y, sz ? box.getMax().z : box.getMin().z);
            wt.transformPoint(p, p);
            const s = nf.camera.camera.worldToScreen(p, new nf.pc.Vec3());
            if (!Number.isFinite(s.x) || !Number.isFinite(s.y) || Math.abs(s.x) > 1e5) continue;
            any = true;
            minx = Math.min(minx, s.x); maxx = Math.max(maxx, s.x); miny = Math.min(miny, s.y); maxy = Math.max(maxy, s.y);
          }
        }
      });
      const head = entry.head ?? entry.model.findByName("head");
      const headWorld = head ? head.getWorldTransform().getTranslation(new nf.pc.Vec3()) : null;
      const headScreen = headWorld ? nf.camera.camera.worldToScreen(headWorld, new nf.pc.Vec3()) : null;
      const eye = entry.eye ? entry.eye.getWorldTransform().getTranslation(new nf.pc.Vec3()) : null;
      const eyeScreen = eye ? nf.camera.camera.worldToScreen(eye, new nf.pc.Vec3()) : null;
      const state = nf.monsters.status.find((s) => s.id === id)?.state ?? null;
      return {
        state,
        host: [+h.x.toFixed(2), +h.y.toFixed(2), +h.z.toFixed(2)],
        camera: read.position,
        cameraForward: read.forward,
        angleOffTargetDeg: read.angleOffTargetDeg,
        instances,
        rect: any ? [Math.round(minx), Math.round(miny), Math.round(maxx - minx), Math.round(maxy - miny)] : null,
        headScreen: headScreen ? [Math.round(headScreen.x), Math.round(headScreen.y)] : null,
        eyeScreen: eyeScreen ? [Math.round(eyeScreen.x), Math.round(eyeScreen.y)] : null,
        torch: fl ? fl.isOn : null,
        viewport: [window.innerWidth, window.innerHeight]
      };
    }, { id, dist: DIST, torch: TORCH, aim: AIM, yaw: FACE_YAW });
    if (setup.error) { out[id] = setup; continue; }
    console.error("[faces] posed", id, "at", Date.now() - t0, "ms");
    const file = `${OUT}/faces-${id}-${DIST}m${TORCH ? "" : "-dark"}.png`;
    await page.screenshot({ path: file, optimizeForSpeed: true });
    console.error("[faces] shot", id, "at", Date.now() - t0, "ms");
    out[id] = { ...setup, file };
    console.error(`[faces] ${id}`, JSON.stringify(setup.rect), setup.torch);
  }
  console.log(JSON.stringify({ dir: DIR, viewport: CAPTURE_VIEWPORT, device, dist: DIST, torch: TORCH, creatures: out }, null, 1));
} finally {
  await browser.close();
  server.close();
}
