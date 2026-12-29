#!/usr/bin/env node
/**
 * The idle-to-run transition, in consecutive frames, with the numbers that decide the diagnosis.
 *
 * Captures raw pixels inside the frame (postrender) rather than through a CDP screenshot: on
 * swiftshader a screenshot round trip costs ten seconds, and this needs five frames inside one
 * bash call. The frames are written as PPM here and converted to PNG in the workspace box.
 *
 * Usage: node scripts/probe-run.mjs <label> [width] [height]
 */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

const LABEL = process.argv[2] ?? "run";
const W = Number(process.argv[3] ?? 873);
const H = Number(process.argv[4] ?? 393);
const DIR = "dist-harness";
const BOOT_WAIT = Number(process.env.SHOT_BOOT_WAIT_MS ?? 16000);
const OUT = "/tmp/runframes";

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
      if (nf.monsters.rosterReady) return true;
      await wait(8);
    }
    return false;
  });
  log(`roster ${ready}`);
  if (!ready) throw new Error("roster never ready");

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
    const cam = window.__nightfall.followCamera;
    cam.yaw = 0; cam.yawTarget = 0;
    const f = window.__nightfall.flashlight;
    f.owned = true; f.charge = 100;
    if (!f.isOn) f.cycle();

    const nf = window.__nightfall;
    const gl = nf.app.graphicsDevice.gl;
    const canvas = nf.app.graphicsDevice.canvas;
    window.__nfGrab = () => new Promise((resolve) => {
      const once = () => { nf.app.off("postrender", once); resolve(canvas.toDataURL("image/png")); };
      nf.app.on("postrender", once);
    });
    window.__nfState = () => {
      const nf = window.__nightfall;
      const pos = nf.player.getPosition();
      const model = nf.player.findByName("Player_Model");
      const anim = model?.anim;
      const layer = anim?.baseLayer;
      const camPos = nf.camera.getPosition();
      return {
        ms: performance.now(), x: pos.x, y: pos.y, z: pos.z,
        speed: nf.controller.speed,
        moving: nf.controller.isMoving,
        running: nf.controller.isRunning,
        sprintBlend: nf.controller.state.sprintBlend,
        animSpeed: anim?.speed ?? null,
        layerPlaying: layer?.playing ?? null,
        modelEuler: model ? [model.getEulerAngles().x, model.getEulerAngles().y, model.getEulerAngles().z].map((v) => +v.toFixed(2)) : null,
        camDistance: nf.camera ? +camPos.distance(pos).toFixed(2) : null,
        camY: +camPos.y.toFixed(2),
        playerY: +pos.y.toFixed(2)
      };
    };
    return { torch: f.isOn, size: [canvas.width, canvas.height] };
  });
  log(`setup ${JSON.stringify(setup)}`);
  await sleep(700);

  const grab = async (name) => {
    const t0 = Date.now();
    const dataUrl = await page.evaluate(() => window.__nfGrab());
    const file = `${OUT}/${LABEL}-${name}.png`;
    await writeFile(file, Buffer.from(dataUrl.split(",")[1], "base64"));
    log(`frame ${name} in ${Date.now() - t0} ms -> ${file}`);
    return file;
  };

  const state = () => page.evaluate(() => window.__nfState());

  const idle = await state();
  await grab("00-idle");
  log(`idle ${JSON.stringify(idle)}`);

  // Idle to run, deterministically. The sim is frozen (timeScale 0) and stepped by hand, so each
  // frame is at an exact simulated moment: a grab blocks for ten seconds, and letting the game run
  // through that would put the whole 0.45 s sprint ramp inside one frame interval.
  const steppable = await page.evaluate(() => {
    const nf = window.__nightfall;
    return { step: typeof nf.step, scale: typeof (nf.app?.timeScale) };
  });
  log(`STEPPABLE ${JSON.stringify(steppable)}`);
  const frozen = await page.evaluate(() => {
    const nf = window.__nightfall;
    if (typeof nf.app?.timeScale !== "number") return false;
    nf.app.timeScale = 0;
    return nf.app.timeScale === 0;
  });
  log(`frozen ${frozen}`);

  const stepSim = (seconds) => page.evaluate((s) => {
    const nf = window.__nightfall;
    const dt = 1 / 60;
    const count = Math.max(1, Math.round(s / dt));
    for (let i = 0; i < count; i += 1) {
      if (typeof nf.step === "function") nf.step(dt);
    }
    return count;
  }, seconds);

  await page.keyboard.down("w");
  await page.keyboard.down("Shift");
  const frames = [];
  const samples = [];
  const marks = [0.30, 0.75];
  for (let i = 0; i < marks.length; i += 1) {
    const prev = i === 0 ? 0 : marks[i - 1];
    if (frozen) await stepSim(marks[i] - prev);
    const s = await state();
    samples.push(s);
    const name = `0${i + 1}-run`;
    await grab(name);
    frames.push({ name, simSeconds: marks[i], speed: +s.speed.toFixed(2), sprintBlend: +s.sprintBlend.toFixed(2),
      running: s.running, animSpeed: s.animSpeed === null ? null : +s.animSpeed.toFixed(3), modelEuler: s.modelEuler, z: +s.z.toFixed(2) });
  }
  await page.keyboard.up("Shift");
  await page.keyboard.up("w");
  log(`frames ${JSON.stringify(frames)}`);
  log(`samples ${samples.length} over ${((Date.now() - t0) / 1000).toFixed(1)} s wall`);
  await writeFile(`/tmp/probe-run-${LABEL}.json`, JSON.stringify({ idle, frames, samples }, null, 1));
  await page.close();
} finally {
  await browser.close();
  server.close();
}
