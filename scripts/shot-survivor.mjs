#!/usr/bin/env node
/**
 * A frame of the survivor, from the game's own camera.
 *
 * The architecture harness (shot-arch.mjs) hides the player body on purpose, because it
 * photographs rooms. This one does the opposite: it waits for the survivor's GLB to report
 * itself loaded, prints which clip the engine resolved for each state, and shoots what the
 * player would see. A model that fails to load leaves the greybox body in the frame, which
 * looks exactly like a working build, so the load state is printed with the shot rather than
 * left to the eye.
 *
 * Usage: node scripts/shot-survivor.mjs <name> [setup-js] [orbit-yaw-deg] [orbit-pitch-deg]
 *
 * The software renderer is the whole cost here. It blocks the page's main thread for about a
 * minute while the level builds, and a CDP call made in that window does not fail - it queues,
 * and the shutter never fires. So the boot is waited out on the clock (SHOT_BOOT_WAIT_MS) and
 * the page is asked once, afterwards.
 */
import puppeteer from "puppeteer-core";
import fs from "node:fs";

const NAME = process.argv[2] ?? "survivor";
const SETUP = process.argv[3] ?? "";
const ORBIT_YAW = Number(process.argv[4] ?? 0);
const ORBIT_PITCH = Number(process.argv[5] ?? 0);
const PORT = process.env.SHOT_PORT ?? 4173;
const OUT = "/downloads/shots";
const BOOT_WAIT = Number(process.env.SHOT_BOOT_WAIT_MS ?? 80000);
fs.mkdirSync(OUT, { recursive: true });

const started = Date.now();
const log = (line) => {
  const text = `${((Date.now() - started) / 1000).toFixed(1)}s ${line}`;
  fs.appendFileSync("/tmp/shot-survivor.log", `${text}\n`);
  console.log(text);
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const browser = await puppeteer.launch({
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
page.on("pageerror", (error) => log(`PAGEERROR ${error.message}`));
page.on("console", (message) => {
  const text = message.text();
  if (message.type() === "error" || /\[player\]|PlayerModel/.test(text)) log(`C_${message.type().toUpperCase()} ${text}`);
});
page.setDefaultTimeout(240000);
await page.setViewport({ width: 768, height: 432, deviceScaleFactor: 1 });
await page.setCacheEnabled(false);
// A fresh query string is a fresh document and a fresh service worker scope: a stale shell will
// happily serve the previous bundle while the build on disk is new.
await page.goto(`http://localhost:${PORT}/?shot=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 120000 });
log("goto");

log(`waiting ${BOOT_WAIT} ms for the boot`);
await sleep(BOOT_WAIT);

const model = await page.evaluate(() => window.__nfPlayerModel ?? null).catch((error) => ({ error: String(error) }));
log(`model state ${JSON.stringify(model)}`);

await page.evaluate(() => {
  for (const id of ["hud", "horror-vignette", "settings-panel", "inventory-panel", "voice-line", "story-overlay"]) {
    const element = document.getElementById(id);
    if (element) element.style.setProperty("display", "none", "important");
  }
  const killCards = () => {
    for (const element of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line")) {
      element.style.setProperty("display", "none", "important");
      element.style.setProperty("visibility", "hidden", "important");
      if ("hidden" in element) element.hidden = true;
    }
  };
  killCards();
  setInterval(killCards, 100);
}).catch((error) => log(`hud hide failed ${error}`));
log("hud hidden");

if (ORBIT_YAW || ORBIT_PITCH) {
  await page.evaluate(({ yaw, pitch }) => {
    window.__nightfall.followCamera.addLook(yaw, pitch);
  }, { yaw: ORBIT_YAW, pitch: ORBIT_PITCH }).catch((error) => log(`orbit failed ${error}`));
  log(`orbit yaw=${ORBIT_YAW} pitch=${ORBIT_PITCH}`);
}

if (SETUP) {
  const result = await page.evaluate((source) => {
    try {
      // eslint-disable-next-line no-new-func
      return String(new Function("nf", source)(window.__nightfall));
    } catch (error) {
      return `SETUP_ERROR ${error && error.message}`;
    }
  }, SETUP).catch((error) => `SETUP_FAILED ${error}`);
  log(`setup ${result}`);
}

// Give the idle clip time to advance and the sprung camera time to settle, so the frame is a
// posed frame and not the bind pose caught mid-lerp.
await sleep(2500);
const state = await page.evaluate(() => {
  const nf = window.__nightfall;
  const player = nf?.player;
  const model = player?.findByName?.("Player_Model") ?? null;
  const anim = model?.anim ?? null;
  return {
    player: player ? player.getPosition().toString() : null,
    camera: nf?.camera ? nf.camera.getPosition().toString() : null,
    modelScale: model ? model.getLocalScale().toString() : null,
    modelPosition: model ? model.getLocalPosition().toString() : null,
    clip: anim?.baseLayer?.activeStateName ?? null
  };
}).catch((error) => ({ error: String(error) }));
log(`state ${JSON.stringify(state)}`);

await page.screenshot({ path: `${OUT}/${NAME}.png` });
log(`shot ${OUT}/${NAME}.png`);
await browser.close();
