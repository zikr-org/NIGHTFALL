/**
 * Creature-visibility pairs: can he tell something is standing there before it reaches him?
 *
 * One frame per creature room from the player's own entry pose - the same x/z as that room's doorway
 * row, eye height read from the room's own floor entity - aimed at the creature where it is placed,
 * once with the torch on and once with it off. Monsters are frozen so the creature is where it was
 * put, not where a chase took it.
 */
import puppeteer from "puppeteer-core";
import fs from "node:fs";
import { launchGuarded } from "./lib/browser-guard.mjs";

const OUT = process.env.SHOT_OUT ?? "/downloads/shots";
fs.mkdirSync(OUT, { recursive: true });
const PORT = process.env.SHOT_PORT ?? 5173;
const log = (l) => { const line = `${new Date().toISOString()} ${l}\n`; fs.appendFileSync("/tmp/shot-creature.log", line); console.log(line.trim()); };

// [name, x, z, id or "-", yaw, pitch] - an id means "aim at that creature", else the yaw/pitch given
const ROOMS = (process.env.CRE_ROOMS ?? "creature-garage,-2.80,-24.9,zombie,0,0").split(";").filter(Boolean).map((spec) => {
  const [name, x, z, id, yaw, pitch] = spec.split(",");
  return { name, x: Number(x), z: Number(z), id: id === "-" ? null : id, yaw: Number(yaw), pitch: Number(pitch) };
});

const probe = (page) => page.evaluate(() => {
  const fl = window.__nightfall.flashlight;
  const near = window.__nightfall.app.root.findByName("PlayerNearFieldLight");
  // The entity's own `enabled` is what the system writes; the light component's enabled stays true
  // underneath it. Reading the component was the fault that made an off torch look on.
  return `torch active=${fl.active} beamEntity=${fl.beam?.enabled} beamLight=${fl.beam?.light?.enabled} nearEntity=${near ? near.enabled : "?"} nearLight=${near && near.light ? near.light.enabled : "?"} beamIntensity=${fl.beam?.light?.intensity}`;
});

const browser = await launchGuarded({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox","--disable-setuid-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--autoplay-policy=no-user-gesture-required","--mute-audio"]
});
const page = await browser.newPage();
page.on("pageerror", (e) => log(`PAGEERROR ${e.message}`));
await page.setViewport({ width: 480, height: 270, deviceScaleFactor: 1 });
await page.setCacheEnabled(false);
await page.goto(`http://localhost:${PORT}/?cre=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 120000 });

let ready = false;
for (let i = 0; i < 90; i += 1) {
  const s = await page.evaluate(() => Boolean(window.__nightfall && window.__nightfall.monsters && window.__nightfall.player));
  if (s) { ready = true; break; }
  await new Promise((r) => setTimeout(r, 1000));
}
if (!ready) { log("NOT READY"); await browser.close(); process.exit(2); }

const setup = await page.evaluate(() => {
  const nf = window.__nightfall;
  for (const id of ["hud","horror-vignette","settings-panel","inventory-panel","voice-line","story-overlay","mission-panel","controls","objective"]) {
    const el = document.getElementById(id); if (el) el.style.setProperty("display", "none", "important");
  }
  const kill = () => {
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line")) { el.style.setProperty("display","none","important"); el.style.setProperty("visibility","hidden","important"); if ("hidden" in el) el.hidden = true; }
    for (const el of document.body.children) if (el.tagName !== "CANVAS" && !el.contains(document.querySelector("canvas"))) el.style.setProperty("display","none","important");
  };
  kill(); setInterval(kill, 100);
  nf.followCamera.update = () => {};
  if (nf.playerRig && nf.playerRig.root) nf.playerRig.root.enabled = false;
  if (nf.companionRig && nf.companionRig.root) nf.companionRig.root.enabled = false;
  // NOT frozen yet: freezing the director before its models finish loading leaves the pre-model
  // capsule in frame, and a capsule is not a creature. The wait below proves a model is there.
  nf.monsters.applyPosture && nf.monsters.applyPosture();
  const fl = nf.flashlight; fl.acquire(); fl.setSuppressed(false); if (!fl.isOn) (fl.toggle ? fl.toggle() : fl.cycle());
  // Wake the three creature-room residents before freezing: a creature that has never been woken
  // may never ask for its model, and "the capsule is still there" then proves nothing about the
  // build. Waking is what the level does on its own triggers.
  for (const id of ["zombie", "warden", "crawler"]) { try { nf.monsters.wake(id); } catch {} }
  // loadAll(), not loadNearby(): the director loads by proximity inside update(), and this harness
  // freezes update() to keep the creatures where they were placed. Calling the loader directly is
  // the difference between photographing a creature and photographing its stand-in.
  try { nf.monsters.loadAll(); } catch (e) { window.__loadAllError = String(e); }
  nf.monsters.update = () => {};   // frozen straight after, so they are still at their placed positions
  // Find the director's roster whatever it is called at runtime.
  const rt = nf.monsters.runtime ?? [];
  return rt.map((e) => `${e.id ?? e.monsterId ?? e.definition?.id ?? "?"}:${Object.keys(e).join("/")}`);
});
log(`roster ids: ${setup.join(",")}`);

for (const { name, x, z, id, yaw: fixedYaw, pitch: fixedPitch } of ROOMS) {
  const info = await page.evaluate(({ x, z, id, fixedYaw, fixedPitch }) => {
    const nf = window.__nightfall;
    let floorTop = null, floorName = "?";
    nf.app.root.forEach((c) => {
      if (!/Floor/.test(c.name)) return;
      const p = c.getLocalPosition(), s = c.getLocalScale();
      const box = c.name === "Floor_Corridor"
        ? { x0: -1.9, x1: 1.9, z0: -15, z1: 15, top: p.y }
        : { x0: p.x - s.x/2, x1: p.x + s.x/2, z0: p.z - s.z/2, z1: p.z + s.z/2, top: p.y + s.y/2 };
      if (x < box.x0 || x > box.x1 || z < box.z0 || z > box.z1) return;
      if (floorTop === null || box.top > floorTop) { floorTop = box.top; floorName = c.name; }
    });
    if (floorTop === null) { floorTop = 0; floorName = "NONE"; }
    const eye = floorTop + 1.6;
    let yaw = fixedYaw, pitch = fixedPitch, note = "fixed pose";
    if (id) {
      const rt = nf.monsters.runtime ?? [];
      const hit = rt.find((e) => (e.id ?? e.monsterId ?? e.definition?.id) === id);
      const ent = hit ? hit.entity : null;
      if (!ent) return `NO ${id}`;
      const p = ent.getPosition();
      const dx = p.x - x, dz = p.z - z;
      const horiz = Math.hypot(dx, dz);
      const chest = p.y + 0.95;
      yaw = Math.atan2(-dx, -dz) * 180 / Math.PI;
      pitch = Math.atan2(chest - eye, horiz) * 180 / Math.PI;
      note = `${id} at ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)} dist ${horiz.toFixed(2)}m`;
    }
    nf.player.setPosition(x, floorTop, z);
    nf.camera.setPosition(x, eye, z);
    nf.camera.setEulerAngles(pitch, yaw, 0);
    return `${note} from ${floorName} ${floorTop.toFixed(2)} eye ${eye.toFixed(2)} pose ${x},${z} @${yaw.toFixed(0)},${pitch.toFixed(0)}`;
  }, { x, z, id, fixedYaw, fixedPitch });
  log(`${name} ${info}`);
  await new Promise((r) => setTimeout(r, 800));
  if (id) {
    // The models load by proximity to the player, so the wait has to happen after the pose is set,
    // not at boot. Waiting at spawn proved nothing about a creature three rooms away.
    // PREFLIGHT, line five: the creature being photographed has to be a model, not the placeholder.
    // Two render children is the placeholder capsule; six or eight is a model. This refuses the
    // shot rather than letting a capsule into a frame that someone will later read as a build fault.
    const ready = await page.waitForFunction((creatureId) => {
      const rt = window.__nightfall.monsters.runtime ?? [];
      const e = rt.find((x) => (x.id ?? x.definition?.id) === creatureId);
      if (!e || !e.entity) return false;
      let n = 0;
      const walk = (x) => { for (const c of x.children) { if (c.render) n += 1; walk(c); } };
      walk(e.entity);
      window.__renders = n;
      return n > 3;
    }, { timeout: 22000, polling: 500 }, id).then(() => true).catch(() => false);
    const renders = await page.evaluate(() => window.__renders ?? -1);
    log(`preflight ${name}: creature ${id} render children ${renders} (placeholder=2, model>=6) modelReady=${ready}`);
    if (!ready || renders <= 2) {
      log(`REFUSED ${name}: the creature is still the placeholder - no frame taken`);
      continue;
    }
  }
  log(`${name} ${await probe(page)}`);
  await page.screenshot({ path: `${OUT}/${name}-torch.png` });
  await page.evaluate(() => { window.__nightfall.flashlight.setSuppressed(true); });
  await new Promise((r) => setTimeout(r, 500));
  log(`${name} ${await probe(page)}`);
  await page.screenshot({ path: `${OUT}/${name}-dark.png` });
  await page.evaluate(() => { const fl = window.__nightfall.flashlight; fl.setSuppressed(false); if (!fl.isOn) (fl.toggle ? fl.toggle() : fl.cycle()); });
  await new Promise((r) => setTimeout(r, 600));
}
await browser.close();
log("done");
