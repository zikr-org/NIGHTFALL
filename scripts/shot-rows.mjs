/**
 * Doorway-row batch: every room from its own opening, one browser, one pass.
 *
 * The pose standard, all of it:
 *   player standing on that room's floor, player mesh hidden for the frame,
 *   camera at 1.6 above that floor, torch at the shipping value,
 *   nothing between the camera and the room.
 * Every row used to be shot by hand and two of them were shot through the player's own arm.
 */
import puppeteer from "puppeteer-core";
import fs from "node:fs";
import { launchGuarded } from "./lib/browser-guard.mjs";

const OUT = process.env.SHOT_OUT ?? "/downloads/shots";
fs.mkdirSync(OUT, { recursive: true });
const PORT = process.env.SHOT_PORT ?? 5173;
const log = (l) => fs.appendFileSync("/tmp/shot.log", `${new Date().toISOString()} ${l}\n`);

// name, player(x,y,z) on the floor, camera(x,y,z), yaw, pitch
const ROWS = [
  ["row-ward",         [-2.75, 0.00, -10.0], [-2.75, 1.60, -10.0],  90, -2],
  ["row-corridor-n",   [ 0.00, 0.00,  14.3], [ 0.00, 1.60,  14.3],   0, -2],
  ["row-corridor-m",   [ 0.00, 0.00,   0.0], [ 0.00, 1.60,   0.0],   0, -2],
  ["row-corridor-s",   [ 0.00, 0.00, -14.3], [ 0.00, 1.60, -14.3], 180, -2],
  ["row-corridor-feet",[ 0.00, 0.00,  14.3], [ 0.00, 1.60,  14.3],   0, -25],
  ["row-laundry",      [-2.80,-3.20, -30.0], [-2.80,-1.60, -30.0], -90, -3],
  ["row-records",      [ 2.80,-3.20, -35.0], [ 2.80,-1.60, -35.0], -90, -3],
  ["row-control",      [ 5.80,-3.20, -46.0], [ 5.80,-1.60, -46.0], -90, -3],
  ["row-generator",    [ 4.40,-3.20, -46.0], [ 4.40,-1.60, -46.0], 110, -4],
  ["row-undercroft",   [ 0.00,-3.20, -24.6], [ 0.00,-1.60, -24.6],   0, -3],
  ["row-garage",       [-2.80,-3.20, -24.9], [-2.80,-1.60, -24.9],  90, -2],
  ["row-garage-wide",  [-3.60,-3.20, -24.9], [-3.60,-1.60, -24.9], 115, -2],
  ["row-garage-props", [-6.00,-3.20, -22.4], [-6.00,-1.60, -22.4], -90, -6]
];

const ONLY = (process.env.ROWS_ONLY ?? "").split(",").filter(Boolean);
const NEAR = process.env.NEAR_INTENSITY;   // override the near-field light for an A/B pair
const SUFFIX = process.env.NAME_SUFFIX ?? "";
const WANT = ONLY.length ? ROWS.filter((r) => ONLY.includes(r[0])) : ROWS;

const browser = await launchGuarded({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox","--disable-setuid-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--autoplay-policy=no-user-gesture-required","--mute-audio"]
});
const page = await browser.newPage();
page.on("pageerror", (e) => log(`PAGEERROR ${e.message}`));
page.on("console", (m) => log(`C_${m.type().toUpperCase()} ${m.text()}`));
await page.setViewport({ width: 480, height: 270, deviceScaleFactor: 1 });
await page.setCacheEnabled(false);
await page.goto(`http://localhost:${PORT}/?rows=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 120000 });

let ready = false;
for (let i = 0; i < 90; i += 1) {
  const s = await page.evaluate(() => ({ h: Boolean(window.__nightfall), m: Boolean(window.__nightfall && window.__nightfall.monsters) }));
  if (s.h && s.m) { ready = true; break; }
  await new Promise((r) => setTimeout(r, 1000));
}
if (!ready) { log("NOT READY"); await browser.close(); process.exit(2); }

await page.evaluate(() => {
  for (const id of ["hud","horror-vignette","settings-panel","inventory-panel","voice-line","story-overlay"]) {
    const el = document.getElementById(id);
    if (el) el.style.setProperty("display", "none", "important");
  }
  // The chapter card and the objective line are interface, not scene, and the chapter system
  // re-shows them after the level starts. A one-shot hide leaves a card in the frame - which is how
  // one corridor row came back identical across two runs with different lights: the overlay was
  // most of what was being measured.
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
  nf.followCamera.update = () => {};
  // The player mesh is hidden for the frame: a first-person camera with the body rendered is a body
  // in every frame. The player entity stays where it is, on the room's floor, so the physics and the
  // torch are the ones the room actually has.
  if (nf.playerRig && nf.playerRig.root) nf.playerRig.root.enabled = false;
  if (nf.companionRig && nf.companionRig.root) nf.companionRig.root.enabled = false;
  const fl = nf.flashlight;
  fl.acquire(); fl.setSuppressed(false); if (!fl.isOn) fl.cycle();
});
if (NEAR !== undefined) {
  await page.evaluate((v) => { window.__nearOverride = v; }, Number(NEAR));
  log(`near intensity ${NEAR}`);
}
log("ready");

for (const [name, p, c, yaw, pitch] of WANT) {
  const info = await page.evaluate(({ p, c, yaw, pitch }) => {
    const nf = window.__nightfall;
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line")) {
      el.style.setProperty("display", "none", "important");
      el.style.setProperty("visibility", "hidden", "important");
      if ("hidden" in el) el.hidden = true;
    }
    if (nf.playerRig && nf.playerRig.root) nf.playerRig.root.enabled = false;
    const near = nf.app.root.findByName("PlayerNearFieldLight");
    if (near && near.light && window.__nearOverride !== undefined) near.light.intensity = window.__nearOverride;
    nf.player.setPosition(p[0], p[1], p[2]);
    nf.camera.setPosition(c[0], c[1], c[2]);
    nf.camera.setEulerAngles(pitch, yaw, 0);
    return `player ${p.join(",")} cam ${c.join(",")} @${yaw},${pitch} rig=${nf.playerRig && nf.playerRig.root ? nf.playerRig.root.enabled : "?"}`;
  }, { p, c, yaw, pitch });
  await new Promise((r) => setTimeout(r, 1400));
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try { await page.screenshot({ path: `${OUT}/${name}${SUFFIX}.png`, captureBeyondViewport: false }); break; }
    catch (e) { log(`${name} shot ${attempt} failed: ${e.message}`); await new Promise((r) => setTimeout(r, 1500)); }
  }
  log(`${name} ${info}`);
}
await browser.close();
log("done");
