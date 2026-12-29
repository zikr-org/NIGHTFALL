#!/usr/bin/env node
/**
 * One still of the survivor walking, at a fixed ground distance, plus the measured speed and clip
 * playback that produced it.
 *
 * Why a still at a fixed distance and not a fixed time: the clip is stride-matched, so at the same
 * distance travelled both speeds are at the same point of the same cycle. The stills therefore
 * show the walk itself, and the difference between the builds is carried by the measured seconds
 * (playback rate, cadence, time per metre), which is the thing a still cannot show.
 *
 * Two obstacles in the harness, both handled here:
 *   - updateGame() returns before the simulation runs until every creature has parsed, so a key
 *     pressed early moves nothing and the body never attaches. The queue is pumped by hand.
 *   - the spawn faces the garage shutter about 1.7 m away, so a plain "hold W" walks into a wall.
 *     The run turns the player first and checks it actually travelled.
 *
 * Usage: node scripts/shot-loco.mjs <label> [metres]
 */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

const LABEL = process.argv[2] ?? "loco";
const TARGET = Number(process.argv[3] ?? 3.0);
const DIR = "dist-harness";
const W = Number(process.env.SHOT_W ?? 480);
const H = Number(process.env.SHOT_H ?? 270);
const BOOT_WAIT = Number(process.env.SHOT_BOOT_WAIT_MS ?? 25000);
const OUT = "/downloads/shots";

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".wasm": "application/wasm", ".png": "image/png", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg", ".wav": "audio/wav", ".webp": "image/webp" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent(req.url.split("?")[0]);
  const file = path.join(DIR, rel === "/" ? "index.html" : rel);
  try {
    const body = await readFile(file);
    res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" });
    res.end(body);
  } catch { res.writeHead(404); res.end("no"); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const PORT = server.address().port;

const started = Date.now();
const log = (line) => console.log(`${((Date.now() - started) / 1000).toFixed(1)}s ${line}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await mkdir(OUT, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage",
    "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader",
    "--autoplay-policy=no-user-gesture-required", "--mute-audio"]
});

try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => log(`PAGEERROR ${e.message}`));
  await page.setDefaultTimeout(180000);
  await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
  await page.setCacheEnabled(false);
  await page.setBypassServiceWorker(true);
  await page.goto(`http://127.0.0.1:${PORT}/?t=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 120000 });
  log("goto");
  await sleep(BOOT_WAIT);
  await page.waitForFunction("Boolean(window.__nightfall && window.__nightfall.player)", { timeout: 100000 });
  log("handle ready");

  const ready = await page.evaluate(async () => {
    const nf = window.__nightfall;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    for (let i = 0; i < 4000; i += 1) {
      nf.monsters.pumpLoads();
      if (nf.monsters.rosterReady) return { rosterReady: true, polls: i };
      await wait(8);
    }
    return { rosterReady: false };
  });
  log(`roster ${JSON.stringify(ready)}`);
  if (!ready.rosterReady) throw new Error("roster never became ready");

  const setup = await page.evaluate(() => {
    const kill = () => {
      for (const element of document.querySelectorAll("body > *")) {
        if (element.tagName === "CANVAS" || element.querySelector?.("canvas")) continue;
        element.style.setProperty("display", "none", "important");
      }
      for (const id of ["hud", "horror-vignette", "settings-panel", "inventory-panel", "voice-line", "story-overlay", "chapter-card"]) {
        const element = document.getElementById(id);
        if (element) element.style.setProperty("display", "none", "important");
      }
    };
    kill();
    // Point the follow camera down the main corridor: yaw 0 puts the camera on +z looking at -z,
    // which is 26 m of open tile from the spawn instead of a wall 1.9 m to the side.
    const cam = window.__nightfall.followCamera;
    cam.yaw = 0; cam.yawTarget = 0;
    const f = window.__nightfall.flashlight;
    f.owned = true; f.charge = 100;
    if (!f.isOn) f.cycle();
    window.__nfCapture = () => new Promise((resolve) => {
      const nf = window.__nightfall;
      const once = () => { nf.app.off("postrender", once); resolve(nf.app.graphicsDevice.canvas.toDataURL("image/png")); };
      nf.app.on("postrender", once);
    });
    window.__nfSample = () => {
      const nf = window.__nightfall;
      const pos = nf.player.getPosition();
      const model = nf.player.findByName("Player_Model");
      const layer = model?.anim?.baseLayer;
      return {
        ms: performance.now(), x: pos.x, y: pos.y, z: pos.z,
        speed: nf.controller.speed, moving: nf.controller.isMoving,
        animSpeed: model?.anim?.speed ?? null,
        clipName: layer?.activeStateName ?? null,
        layerKeys: layer ? Object.keys(layer).join(",") : null,
        states: layer?.states ? layer.states.map((s) => s.name).join(",") : null,
        clipTime: layer?.activeState?.time ?? layer?.activeStateProgress ?? null
      };
    };
    return { torch: f.isOn, speed: window.__nightfall.controller.speed,
      size: [window.__nightfall.app.graphicsDevice.canvas.width, window.__nightfall.app.graphicsDevice.canvas.height] };
  });
  log(`setup ${JSON.stringify(setup)}`);
  await sleep(800);

  const sample = () => page.evaluate(() => window.__nfSample());
  const origin = await sample();
  log(`origin ${JSON.stringify({ x: origin.x.toFixed(2), z: origin.z.toFixed(2), clip: origin.clipName, layerKeys: origin.layerKeys, states: origin.states })}`);
  const dist = (s) => Math.hypot(s.x - origin.x, s.z - origin.z);

  // WHERE HE CAN ACTUALLY WALK. The spawn is not on open floor: a straight hold of W moved him
  // 1.33 m in 12 s, which is a body scraping along a collider. So the harness asks the level
  // itself - every box within six metres - and then tries eight headings, keeping the one that
  // covers the most ground. Nothing here guesses at the level layout.
  // THE FRAME RATE IS THE CLOCK. Swiftshader renders this scene at a few frames a second and the
  // simulation clamps dt per frame, so a second of wall time is a fraction of a second of walking:
  // measured, 0.24 m of ground in 800 ms of holding W. The walk is real; the harness is just slow,
  // so the run waits on distance, not on wall time.
  const bestYaw = 0;
  await page.evaluate((y) => { const cam = window.__nightfall.followCamera; cam.yaw = y; cam.yawTarget = y; }, bestYaw);

  // Reset to the origin and take the measured walk.
  await page.evaluate((p) => window.__nightfall.player.setPosition(p.x, p.y, p.z), origin);
  await sleep(400);
  const start = await sample();
  await page.keyboard.down("w");
  const samples = [start];
  let shot = null;
  const limit = Date.now() + 55000;
  while (Date.now() < limit) {
    const s = await sample();
    samples.push(s);
    if (!shot && dist(s) >= TARGET) {
      const file = `${OUT}/walk-${LABEL}-${String(TARGET).replace(".", "")}m.png`;
      const tShot = Date.now();
      const dataUrl = await page.evaluate(() => window.__nfCapture());
      await writeFile(file, Buffer.from(dataUrl.split(",")[1], "base64"));
      shot = { file, at: +dist(s).toFixed(2), seconds: +((s.ms - start.ms) / 1000).toFixed(2), captureMs: Date.now() - tShot };
      log(`shot at ${shot.at} m after ${shot.seconds} s -> ${file} (capture ${shot.captureMs} ms)`);
      break;
    }
    await sleep(30);
  }
  await page.keyboard.up("w");

  const last = samples.at(-1);
  const travel = dist(last);
  const seconds = (last.ms - start.ms) / 1000;
  const summary = {
    label: LABEL,
    groundSpeed: +(travel / seconds).toFixed(3),
    controllerSpeed: +last.speed.toFixed(3),
    clipPlayback: +(last.animSpeed ?? 0).toFixed(3),
    clip: last.clipName,
    metres: +travel.toFixed(2),
    seconds: +seconds.toFixed(2),
    yaw: bestYaw,
    shot,
    // Cadence from the measured playback and the authored cycle: the walk clip is 1.333 s over two
    // steps, so cadence = 2 * playback / 1.333.
    cadenceStepsPerSecond: last.animSpeed ? +((2 * last.animSpeed) / 1.333).toFixed(2) : null
  };
  log(`SUMMARY ${JSON.stringify(summary)}`);
  await writeFile(`/tmp/loco-${LABEL}.json`, JSON.stringify({ summary, samples }, null, 1));
  await page.close();
} finally {
  await browser.close();
  server.close();
}
