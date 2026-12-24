/**
 * Architecture shot harness.
 *
 * Usage: node scripts/shot-arch.mjs <name> [setup-js]
 *
 * Loads the dev build in headless Chrome with SwiftShader, runs the setup snippet against the
 * __nightfall dev handle (position the player, aim the camera), hides the HUD and writes
 * /downloads/shots/<name>.png. Every step is timestamped to /tmp/shot.log, because the software
 * renderer is slow enough that a silent run is indistinguishable from a hung one.
 */
import puppeteer from "puppeteer-core";
import fs from "node:fs";
import { launchGuarded } from "./lib/browser-guard.mjs";

const NAME = process.argv[2] ?? "arch";
const SETUP = process.argv[3] ?? "";
const OUT = process.env.SHOT_OUT ?? "/downloads/shots";
fs.mkdirSync(OUT, { recursive: true });

// A fresh port is a fresh service-worker scope: the app registers one, and a stale shell will
// serve last night's bundle while the build on disk is new. Set SHOT_PORT to dodge it.
const PORT = process.env.SHOT_PORT ?? 5173;
const started = Date.now();
const log = (line) => fs.appendFileSync("/tmp/shot.log", `${((Date.now() - started) / 1000).toFixed(1)}s ${line}\n`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

log(`start ${NAME}`);
const browser = await launchGuarded({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: [
    "--no-sandbox",
    "--disable-setuid-sandbox",
    "--disable-dev-shm-usage",
    "--enable-unsafe-swiftshader",
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--autoplay-policy=no-user-gesture-required",
    "--mute-audio"
  ]
});

const page = await browser.newPage();
page.on("pageerror", (e) => log(`PAGEERROR ${e.message}`));
page.on("console", (m) => {
  if (true) log(`C_${m.type().toUpperCase()} ${m.text()}`);
});
const SIZE = process.argv[5] ?? "768x432";
const [vw, vh] = SIZE.split("x").map(Number);
await page.setViewport({ width: vw, height: vh, deviceScaleFactor: 1 });
await page.setCacheEnabled(false);
// The app registers a service worker, and a stale shell will happily serve last night's bundle
// while the build on disk is new. A per-run query string forces a fresh document and a fresh SW.
await page.goto(`http://localhost:${PORT}/?shot=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 120000 });
log("goto");

let ready = false;
for (let i = 0; i < 90; i += 1) {
  const state = await page.evaluate(() => ({
    handle: Boolean(window.__nightfall),
    monsters: Boolean(window.__nightfall && window.__nightfall.monsters),
    models: window.__nightfall && window.__nightfall.monsters ? window.__nightfall.monsters.status.filter((m) => m.modelLoaded).length : -1
  }));
  if (i % 10 === 0) log(`wait handle=${state.handle} monsters=${state.monsters} models=${state.models}`);
  if (state.handle && state.monsters) {
    ready = true;
    log(`ready models=${state.models}`);
    break;
  }
  await sleep(1000);
}
if (!ready) {
  log("NOT READY");
  await browser.close();
  process.exit(2);
}

// An optional detached camera, given as "x,y,z,yaw,pitch". The third-person camera owns the camera
// transform every frame, so a small room cannot be photographed from inside a boom; this stops it
// owning the transform and puts the camera where the shot needs it.
const FREE = process.argv[4] ?? "";
if (FREE) {
  const [x, y, z, yaw, pitch] = FREE.split(",").map(Number);
  const result = await page.evaluate(({ x, y, z, yaw, pitch }) => {
    const nf = window.__nightfall;
    nf.followCamera.update = () => {};
    nf.camera.setPosition(x, y, z);
    nf.camera.setEulerAngles(pitch, yaw, 0);
    return `${x},${y},${z} @ ${yaw},${pitch}`;
  }, { x, y, z, yaw, pitch });
  log(`freecam ${result}`);
}

if (SETUP) {
  const result = await page.evaluate((src) => {
    try {
      // eslint-disable-next-line no-new-func
      return String(new Function("nf", src)(window.__nightfall));
    } catch (error) {
      return `SETUP_ERROR ${error && error.message}`;
    }
  }, SETUP);
  log(`setup ${result}`);
}

await page.evaluate(() => {
  for (const id of ["hud", "horror-vignette", "settings-panel", "inventory-panel", "voice-line", "story-overlay"]) {
    const el = document.getElementById(id);
    if (el) el.style.setProperty("display", "none", "important");
  }
  // The chapter card is interface, not scene, and the chapter system re-shows it after the level
  // starts, so a one-shot hide leaves it in the frame - a half-faded card in the middle of the
  // image is indistinguishable from a blown highlight when pixels are read off it. Keep it hidden
  // until the shutter.
  const killCards = () => {
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line")) {
      el.style.setProperty("display", "none", "important");
      el.style.setProperty("visibility", "hidden", "important");
      if ("hidden" in el) el.hidden = true;
    }
  };
  killCards();
  setInterval(killCards, 100);
  const nf = window.__nightfall;
  if (nf.playerRig && nf.playerRig.root) nf.playerRig.root.enabled = false;
  if (nf.companionRig && nf.companionRig.root) nf.companionRig.root.enabled = false;
});
log("hud hidden");
await sleep(1500);
// The software renderer drops the CDP connection at the shutter under load, which arrives as a
// ProtocolError and a lost frame. Two retries, a beat apart, turn that from a lost run into a slow
// one - and a frame that never arrives is better than a frame that arrives wrong.
let captured = false;
for (let attempt = 1; attempt <= 3 && !captured; attempt += 1) {
  try {
    await page.screenshot({ path: `${OUT}/${NAME}.png`, captureBeyondViewport: false });
    captured = true;
  } catch (error) {
    log(`screenshot attempt ${attempt} failed: ${error && error.message}`);
    await sleep(2000);
  }
}
if (!captured) {
  log("NOT CAPTURED");
  await browser.close();
  process.exit(3);
}
log(`shot ${OUT}/${NAME}.png`);
await browser.close();
