/**
 * The generator cut's blackout: does the room actually go dark, and come back on its own?
 *
 *   node scripts/blackout-probe.mjs dir:/built-dir
 *
 * Drives the substation up the way the player does (utility key, blue, red, green, security door,
 * wait for the gate, fuse, console), stands in the ward corridor, frames the camera with the capture
 * hold, and shoots three frames: before the cut, during it, and after recovery. Mean luma of each
 * frame is computed from the PNGs afterwards, so the dip is a number.
 *
 * Also prints whether the torch beam is still lit during the blackout, because a blackout that takes
 * the torch with it is a different beat and not the one that was asked for.
 */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const dir = process.argv[2].slice(4);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".webp": "image/webp" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent(req.url.split("?")[0]);
  const file = path.join(dir, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { res.writeHead(404); res.end("no"); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio", "--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
await page.setViewport({ width: 256, height: 384, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "domcontentloaded", timeout: 40000 });
for (let i = 0; i < 200; i++) {
  if (await page.evaluate(() => Boolean(window.__nightfall?.interactions)).catch(() => false)) break;
  await new Promise((r) => setTimeout(r, 250));
}
await page.keyboard.press("Space");

const route = await page.evaluate(() => {
  const nf = window.__nightfall;
  const drive = (id) => {
    const t = nf.interactions.pickups.find((p) => p.id === id);
    if (!t) return `${id}: missing`;
    const p = t.entity.getPosition();
    nf.player.setPosition(p.x, p.y - 1.4, p.z + 0.9);
    nf.camera.setPosition(p.x, p.y + 0.1, p.z + 0.9);
    nf.camera.lookAt(p);
    nf.interactions.currentPickup = null; nf.interactions.pendingInteraction = false; nf.interactions.update();
    if (nf.interactions.currentPickup?.id !== id) return `${id}: not selectable`;
    nf.interactions.pendingInteraction = true; nf.interactions.update();
    nf.step(1 / 60, 2);
    return `${id}: pressed`;
  };
  const log = ["utility-key", "power-blue", "power-red", "power-green", "security-door"].map(drive);
  for (let i = 0; i < 900 && !nf.securityPuzzle?.doorOpen; i++) nf.step(1 / 60, 1);
  log.push(nf.securityPuzzle?.doorOpen ? "gate: open" : "gate: never opened");
  log.push(drive("generator-fuse"));
  return { log, powerRestored: Boolean(nf.securityPuzzle?.powerRestored), substation: Boolean(nf.progress?.substationOnline), cuts: nf.powerCutCount?.() ?? "no counter" };
});

// The corridor pose, held so the three frames are the same camera and only the light differs.
await page.evaluate(() => {
  const nf = window.__nightfall;
  nf.player.setPosition(0, 0, -6);
  nf.capture.hold(0, 1.6, -6, 0, 1.6, -20);
  for (const sel of ["#intro", "#chapter-card", "#story-note", "#message-lane", "#voice-line", "#hud", "#action-dock", "#touch-controls", "#interaction-prompt", "#panel-touch-hint", "#crosshair", "#alert-lane"]) {
    const el = document.querySelector(sel);
    if (el) { el.hidden = true; el.style.display = "none"; }
  }
  for (let i = 0; i < 4; i++) nf.step(1 / 60, 2);
});
const settle = async () => { for (let i = 0; i < 3; i++) { await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null)))).catch(() => {}); await new Promise((r) => setTimeout(r, 200)); } };
await settle();
await page.screenshot({ path: "/downloads/nightfall-blackout-before.png", timeout: 30000 });

const during = await page.evaluate(async () => {
  const nf = window.__nightfall;
  const beam = nf.app.root.findByName("PlayerFlashlightBeam");
  const cutsBefore = nf.powerCutCount?.() ?? "no counter";
  // The console is pressed here, not in the route, so the lit frame above is a frame with the
  // substation still off. Pressing it is what arms the cut.
  const consoleTarget = nf.interactions.pickups.find((p) => p.id === "generator-console");
  let consoleState = "missing";
  if (consoleTarget) {
    const p = consoleTarget.entity.getPosition();
    nf.player.setPosition(p.x, p.y - 1.4, p.z + 0.9);
    nf.camera.setPosition(p.x, p.y + 0.1, p.z + 0.9);
    nf.camera.lookAt(p);
    nf.interactions.currentPickup = null; nf.interactions.pendingInteraction = false; nf.interactions.update();
    if (nf.interactions.currentPickup?.id === "generator-console") {
      nf.interactions.pendingInteraction = true; nf.interactions.update();
      consoleState = "pressed";
    } else consoleState = "not selectable";
  }
  // Back to the corridor pose the before frame was shot from, before anything else steps.
  nf.player.setPosition(0, 0, -6);
  nf.capture.hold(0, 1.6, -6, 0, 1.6, -20);
  const armed = { consoleState, substation: Boolean(nf.progress?.substationOnline), cutsBefore, activeAtPose: Boolean(nf.blackoutActive?.()) };
  let said = "not tried";
  try { await nf.voice.play("stalker-1"); said = "played stalker-1"; } catch (e) { said = `play failed: ${e.message.slice(0, 40)}`; }
  if (!nf.voice.isSpeaking) { try { nf.voice.speakingUntil = (nf.audio?.context?.currentTime ?? 0) + 8; said += " / forced the bus flag"; } catch {} }
  let frames = -1;
  for (let i = 0; i < 240; i++) {
    nf.step(1 / 60, 2);
    if (nf.blackoutActive?.()) { frames = i; break; }
  }
  const state = {
    armed,
    said,
    speaking: Boolean(nf.voice.isSpeaking),
    cutFrames: frames,
    active: Boolean(nf.blackoutActive?.()),
    remaining: nf.blackoutRemaining?.() ?? "no reader",
    cuts: nf.powerCutCount?.() ?? "no counter",
    torch: beam?.light ? { enabled: beam.light.enabled, intensity: +beam.light.intensity.toFixed(2) } : "no beam",
    power: nf.ambience?.powerOn ?? "?"
  };
  if (state.active) nf.app.timeScale = 0;
  return state;
});
await settle();
await page.screenshot({ path: "/downloads/nightfall-blackout-during.png", timeout: 30000 });

const after = await page.evaluate(() => {
  const nf = window.__nightfall;
  nf.app.timeScale = 1;
  const beam = nf.app.root.findByName("PlayerFlashlightBeam");
  let frames = -1;
  for (let i = 0; i < 240; i++) {
    nf.step(1 / 60, 2);
    if (!nf.blackoutActive?.()) { frames = i; break; }
  }
  return { recoveredAfterFrames: frames, active: Boolean(nf.blackoutActive?.()), power: nf.ambience?.powerOn ?? "?", torch: beam?.light ? { enabled: beam.light.enabled, intensity: +beam.light.intensity.toFixed(2) } : "no beam" };
});
await settle();
await page.screenshot({ path: "/downloads/nightfall-blackout-after.png", timeout: 30000 });

console.log(`[blackout] build ${dir}`);
console.log(`[blackout] route ${JSON.stringify(route)}`);
console.log(`[blackout] during ${JSON.stringify(during)}`);
console.log(`[blackout] after ${JSON.stringify(after)}`);
console.log(`errors ${JSON.stringify(errors.slice(0, 4))}`);
await browser.close(); server.close();
