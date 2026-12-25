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
  // THE CREATURE COLUMN. A row is about a room, so it must say who, if anyone, is in it -
  // named from the scene graph and not from the pose list. Two hours were spent on 24 Dec
  // measuring "the stalker's suit" in a frame whose subject was the presence; the row knew
  // the pose and never asked the graph what the camera was actually looking at.
  // THE CREATURE COLUMN, AND A SETTLE WINDOW. A row is about a room, so it must say who, if
  // anyone, is in it - named from the scene graph, never from the pose list. Two hours went on
  // 24 Dec to measuring "the stalker's suit" in a frame whose subject was the presence, because
  // the row knew the pose and never asked the graph what the camera was looking at.
  //
  // Creature loads are deferred and kicked in by distance, so a 1.4 s window makes every row a
  // coin flip on whether a creature is in the room at all. The row now waits for the nearest
  // creature within 8 m to have a loaded model, or gives up after SETTLE_SECONDS and says so.
  // A row never hangs, and a row that gave up never looks like a clean room.
  const SETTLE_SECONDS = Number(process.env.ROW_SETTLE_SECONDS ?? 8);
  const census = () => {
    const nf = window.__nightfall;
    const cam = nf.camera.getPosition();
    const seen = new Set();
    const near = [];
    const walk = (e, path, anc) => {
      const eff = anc && e.enabled;
      if (e.render && !seen.has(e.getGuid())) {
        seen.add(e.getGuid());
        if (/^Human\./.test(e.name) && eff) {
          const p = e.getPosition();
          const d = Math.hypot(p.x - cam.x, p.y - cam.y, p.z - cam.z);
          if (d < 8) near.push({ path, name: e.name, d: Math.round(d * 100) / 100 });
        }
      }
      e.children.forEach((c) => walk(c, `${path}/${c.name}`, eff));
    };
    nf.app.root.forEach((e) => walk(e, e.name, true));
    near.sort((a, b) => a.d - b.d);
    const seenOwner = new Set();
    const uniq = [];
    for (const n of near) {
      const owner = n.path.split("/").slice(0, -1).join("/");
      if (seenOwner.has(owner)) continue;
      seenOwner.add(owner);
      uniq.push(n);
      if (uniq.length >= 3) break;
    }
    return uniq;
  };
  const settleStart = Date.now();
  let creature = [];
  let gaveUp = false;
  for (;;) {
    creature = await page.evaluate(census);
    if (creature.length) break;
    if ((Date.now() - settleStart) / 1000 >= SETTLE_SECONDS) { gaveUp = true; break; }
    await new Promise((r) => setTimeout(r, 500));
  }
  const waited = Math.round((Date.now() - settleStart) / 100) / 10;
  const who = creature.length ? creature.map((c) => `${c.path} @${c.d}m`).join(" | ") : "none within 8 m";
  log(`${name} creature: ${who} (waited ${waited}s${gaveUp ? ", GAVE UP" : ""})`);
  await new Promise((r) => setTimeout(r, 1400));
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try { await page.screenshot({ path: `${OUT}/${name}${SUFFIX}.png`, captureBeyondViewport: false }); break; }
    catch (e) { log(`${name} shot ${attempt} failed: ${e.message}`); await new Promise((r) => setTimeout(r, 1500)); }
  }
  log(`${name} ${info}`);
}
await browser.close();
log("done");
