#!/usr/bin/env node
/**
 * Frames of the survivor, from the game's own camera.
 *
 * The architecture harness (shot-arch.mjs) hides the player body on purpose, because it
 * photographs rooms. This one does the opposite: it waits for the survivor's GLB to report
 * itself loaded, prints which clip the engine resolved for each state, and shoots what the
 * player would see. A model that fails to load leaves the greybox body in the frame, which
 * looks exactly like a working build, so the load state is printed with every shot rather
 * than left to the eye.
 *
 * Usage: node scripts/shot-survivor.mjs [setup-js] [orbit-yaw-deg] [orbit-pitch-deg]
 *
 * SHOT_MODE=idle   one frame of whatever the game is doing (default)
 * SHOT_MODE=clips  one frame per clip in SHOT_CLIPS, plus a bind pose and a face close-up
 *
 * The software renderer is the whole cost here. It blocks the page's main thread for the
 * first minute while the level builds, and a CDP call made in that window does not fail -
 * it queues, and the shutter never fires. So the boot is waited out on the clock
 * (SHOT_BOOT_WAIT_MS) and the page is asked once, afterwards.
 */
import puppeteer from "puppeteer-core";
import fs from "node:fs";

const SETUP = process.argv[2] ?? "";
const ORBIT_YAW = Number(process.argv[3] ?? 0);
const ORBIT_PITCH = Number(process.argv[4] ?? 0);
const PORT = process.env.SHOT_PORT ?? 4173;
const MODE = process.env.SHOT_MODE ?? "idle";
const PREFIX = process.env.SHOT_PREFIX ?? "survivor";
const CLIPS = (process.env.SHOT_CLIPS ?? "Idle_Loop,Walk_Loop,chase").split(",").map((name) => name.trim()).filter(Boolean);
const OUT = "/downloads/shots";
const BOOT_WAIT = Number(process.env.SHOT_BOOT_WAIT_MS ?? 60000);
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

// The service worker can take control and reload the document between the boot wait and the
// first call, which leaves __nfPlayerModel set and __nightfall not yet rebuilt. Wait for the
// handle rather than assuming the first page survived.
await page.waitForFunction("Boolean(window.__nightfall && window.__nightfall.player)", { timeout: 60000 })
  .catch((error) => log(`handle never appeared ${error}`));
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

const shoot = async (name) => {
  const before = Date.now();
  await page.screenshot({ path: `${OUT}/${PREFIX}-${name}.png` });
  log(`shot ${OUT}/${PREFIX}-${name}.png in ${((Date.now() - before) / 1000).toFixed(1)}s`);
};

const state = () => page.evaluate(() => {
  const nf = window.__nightfall;
  const player = nf?.player;
  const model = player?.findByName?.("Player_Model") ?? null;
  const anim = model?.anim ?? null;
  return {
    player: player ? player.getPosition().toString() : null,
    camera: nf?.camera ? nf.camera.getPosition().toString() : null,
    modelScale: model ? model.getLocalScale().toString() : null,
    clip: anim?.baseLayer?.activeStateName ?? null,
    clipTime: anim?.baseLayer?.activeStateCurrentTime ?? null,
    clips: model?.__nfClips ?? null
  };
}).catch((error) => ({ error: String(error) }));

if (MODE === "clips") {
  // The clip names come from the container, so this drives exactly what the file carries rather
  // than a list this script invented.
  const names = await page.evaluate(() => {
    const nf = window.__nightfall;
    const model = nf.player?.findByName?.("Player_Model") ?? null;
    return model?.anim?.baseLayer?.states ? Object.keys(model.anim.baseLayer.states) : [];
  }).catch((error) => ({ error: String(error) }));
  log(`clips in engine ${JSON.stringify(names)}`);

  // Bind pose first: with no animation the skeleton sits where the file says it does, which is
  // the pose the skin and the bind matrices have to agree on.
  await page.evaluate(() => {
    const nf = window.__nightfall;
    const model = nf.player?.findByName?.("Player_Model") ?? null;
    if (model?.anim) model.anim.enabled = false;
  }).catch((error) => log(`bind pose failed ${error}`));
  await sleep(1500);
  await shoot("bindpose");
  await page.evaluate(() => {
    const nf = window.__nightfall;
    const model = nf.player?.findByName?.("Player_Model") ?? null;
    if (model?.anim) model.anim.enabled = true;
  }).catch(() => {});

  for (const clip of CLIPS) {
    const result = await page.evaluate((name) => {
      const nf = window.__nightfall;
      const model = nf.player?.findByName?.("Player_Model") ?? null;
      if (!model?.anim) return "no anim component";
      model.anim.baseLayer.play(name);
      return `playing ${name}`;
    }, clip).catch((error) => `play failed ${error}`);
    log(result);
    await sleep(1500);
    log(`state ${JSON.stringify(await state())}`);
    await shoot(`clip-${clip.replace(/[^a-zA-Z0-9]+/g, "_")}`);
  }

  // The face, because he will look at it. The follow camera owns the camera transform every
  // frame, so it is stopped first, then the camera is put 0.75 m in front of the head at eye
  // height and aimed back at him. Characters face -Z, so the camera sits on -Z and looks +Z.
  await page.evaluate(() => {
    const nf = window.__nightfall;
    const player = nf.player;
    const p = player.getPosition();
    const model = player.findByName("Player_Model");
    // Aim at the head joint itself rather than guessing a pitch: the camera carries its own
    // starting angles, and a hand-set Euler put the frame on his knees.
    const head = model?.findByName?.("head") ?? null;
    const target = head ? head.getPosition() : new nf.pc.Vec3(p.x, 1.62, p.z);
    nf.followCamera.update = () => {};
    nf.camera.setPosition(target.x, target.y, target.z - 0.55);
    nf.camera.lookAt(target);
    return target.toString();
  }).then((result) => log(`face camera aimed at ${result}`)).catch((error) => log(`face camera failed ${error}`));
  await sleep(1500);
  await shoot("face");
  log(`face camera ${JSON.stringify(await state())}`);
} else {
  // Give the idle clip time to advance and the sprung camera time to settle, so the frame is a
  // posed frame and not the bind pose caught mid-lerp.
  await sleep(2500);
  log(`state ${JSON.stringify(await state())}`);
  await shoot("idle");
}

await browser.close();
