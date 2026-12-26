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
await page.setViewport({ width: 873, height: 393, deviceScaleFactor: 1 });
await page.setCacheEnabled(false);
await page.goto(`http://localhost:${PORT}/?rows=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 120000 });

// ONE round trip, polled inside the page. Every page.evaluate here queues behind a software render
// loop that draws 1.5x the pixels since the render cap went in, so a Node-side poll of one evaluate
// per second was 90 round trips a row before the first frame was even taken.
const ready = await page.evaluate(async (limitSeconds) => {
  const start = Date.now();
  for (;;) {
    if (window.__nightfall && window.__nightfall.monsters) return true;
    if ((Date.now() - start) / 1000 >= limitSeconds) return false;
    await new Promise((r) => setTimeout(r, 500));
  }
}, 120);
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
  // Two separate facts, because conflating them cost a decision: what is PLACED near this row's
  // player position, from the roster's own spawn data, and separately whether its model is in the
  // graph. The old census counted only entities named Human.* - a creature whose model has loaded -
  // so "none within 8 m" could mean "the crawler is 4.2 m away and his model has not loaded yet",
  // and it did, on 25 Dec, while the dotted clip names were still breaking the loader.
  // Now "none" can only mean nothing is placed within the radius.
  const RADIUS = Number(process.env.ROW_CREATURE_RADIUS ?? 8);
  const census = (radius) => {
    const nf = window.__nightfall;
    const cam = nf.camera.getPosition();
    const models = nf.monsters.models;
    const placed = [];
    for (const definition of models.definitions) {
      const spawn = definition.spawn;
      const d = Math.hypot(spawn.x - cam.x, spawn.z - cam.z);
      const territory = definition.territory;
      const inside = !!territory
        && cam.x >= territory.minX && cam.x <= territory.maxX
        && cam.z >= territory.minZ && cam.z <= territory.maxZ;
      placed.push({ id: definition.id, d: Math.round(d * 100) / 100, inside, loaded: models.isModelLoaded(definition.id) });
    }
    placed.sort((a, b) => a.d - b.d);
    // Where the creature's entity actually is now, which for a patroller is not its spawn.
    const live = [];
    for (const definition of models.definitions) {
      const entity = nf.monsters.entityFor(definition.id);
      if (!entity) continue;
      const p = entity.getPosition();
      live.push({ id: definition.id, d: Math.round(Math.hypot(p.x - cam.x, p.z - cam.z) * 100) / 100, loaded: models.isModelLoaded(definition.id) });
    }
    live.sort((a, b) => a.d - b.d);
    return { placed: placed.slice(0, 3), live: live.slice(0, 3), radius };
  };
  const settled = await page.evaluate(async ({ radius, seconds }) => {
    const nf = window.__nightfall;
    const cam = nf.camera.getPosition();
    const models = nf.monsters.models;
    const census = (r) => {
      const placed = [];
      for (const definition of models.definitions) {
        const spawn = definition.spawn;
        const d = Math.hypot(spawn.x - cam.x, spawn.z - cam.z);
        const territory = definition.territory;
        const inside = !!territory
          && cam.x >= territory.minX && cam.x <= territory.maxX
          && cam.z >= territory.minZ && cam.z <= territory.maxZ;
        placed.push({ id: definition.id, d: Math.round(d * 100) / 100, inside, loaded: models.isModelLoaded(definition.id) });
      }
      placed.sort((a, b) => a.d - b.d);
      const live = [];
      for (const definition of models.definitions) {
        const entity = nf.monsters.entityFor(definition.id);
        if (!entity) continue;
        const q = entity.getPosition();
        live.push({ id: definition.id, d: Math.round(Math.hypot(q.x - cam.x, q.z - cam.z) * 100) / 100, loaded: models.isModelLoaded(definition.id) });
      }
      live.sort((a, b) => a.d - b.d);
      return { placed: placed.slice(0, 3), live: live.slice(0, 3), radius: r };
    };
    const start = Date.now();
    let now = census(radius);
    let gaveUp = false;
    for (;;) {
      const near = now.placed.filter((c) => c.d <= now.radius);
      if (near.length && near.every((c) => c.loaded)) break;
      if ((Date.now() - start) / 1000 >= seconds) { gaveUp = true; break; }
      await new Promise((r) => setTimeout(r, 500));
      now = census(radius);
    }
    return { censusNow: now, waited: Math.round((Date.now() - start) / 100) / 10, gaveUp };
  }, { radius: RADIUS, seconds: SETTLE_SECONDS });
  const censusNow = settled.censusNow;
  const waited = settled.waited;
  const gaveUp = settled.gaveUp;
  const near = censusNow.placed.filter((c) => c.d <= censusNow.radius);
  const placedText = near.length
    ? near.map((c) => `${c.id} @${c.d}m${c.inside ? " inside its territory" : ""} model ${c.loaded ? "loaded" : "NOT loaded"}`).join(" | ")
    : `nothing placed within ${censusNow.radius} m`;
  const liveText = censusNow.live.map((c) => `${c.id} @${c.d}m${c.loaded ? "" : " (no model)"}`).join(" | ") || "no creature entities";
  log(`${name} placed: ${placedText} (waited ${waited}s${gaveUp ? ", GAVE UP" : ""})`);
  log(`${name} live:   ${liveText}`);
  await new Promise((r) => setTimeout(r, 1400));
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try { await page.screenshot({ path: `${OUT}/${name}${SUFFIX}.png`, captureBeyondViewport: false }); break; }
    catch (e) { log(`${name} shot ${attempt} failed: ${e.message}`); await new Promise((r) => setTimeout(r, 1500)); }
  }
  log(`${name} ${info}`);
}
await browser.close();
log("done");
