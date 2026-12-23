/**
 * The remaining visual checks, one stage per run.
 *
 *   node scripts/checks2.mjs dir:/built-dir garage|plate|panel|cut|threshold
 *
 * Each stage waits for the intro to be gone, takes the torch, poses the camera and writes a frame
 * to /downloads. It also projects the thing being checked into screen space, so "in shot" is a
 * number and not an opinion.
 */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const dir = process.argv[2].slice(4);
const stage = process.argv[3] ?? "garage";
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
const W = Number(process.env.SHOT_W ?? 256), H = Number(process.env.SHOT_H ?? 384);
await page.setViewport({ width: W, height: H, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "domcontentloaded", timeout: 40000 });
for (let i = 0; i < 90; i++) {
  if (await page.evaluate(() => Boolean(window.__nightfall?.interactions)).catch(() => false)) break;
  await new Promise((r) => setTimeout(r, 1000));
}
// The intro card is what ruined the last garage frame. Wait for it to be gone, not for a timer.
await page.keyboard.press("Space");
for (let i = 0; i < 30; i++) {
  const gone = await page.evaluate(() => { const el = document.querySelector("#intro"); return !el || el.hidden || el.classList.contains("is-gone"); }).catch(() => false);
  if (gone) break;
  await new Promise((r) => setTimeout(r, 500));
}
await page.evaluate(() => {
  // The card over the garage frame last time was not the intro: it was the chapter card, which
  // announces "بداية الليل" and stays up while the player reads it. Both go, and anything else
  // sitting above the canvas.
  const over = ["#intro", "#chapter-card", "#story-note", "#message-lane", "#voice-line", "#hud",
    "#action-dock", "#touch-controls", "#interaction-prompt", "#panel-touch-hint", "#exit-choice",
    "#victory", "#game-over", "#pause-menu", "#inventory-panel", "#credits-panel", "#crosshair"];
  for (const sel of over) {
    const el = document.querySelector(sel);
    if (el) { el.hidden = true; el.style.display = "none"; }
  }
});
const settle = async (n = 4) => { for (let i = 0; i < n; i++) { await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null)))).catch(() => {}); await new Promise((r) => setTimeout(r, 350)); } };
const pose = (cam, look) => page.evaluate((cam, look) => {
  const nf = window.__nightfall;
  nf.player.setPosition(cam[0], cam[1] - 1.6, cam[2]);
  nf.camera.setPosition(cam[0], cam[1], cam[2]);
  nf.camera.lookAt(new nf.pc.Vec3(look[0], look[1], look[2]));
}, cam, look);
const takeTorch = async () => page.evaluate(() => {
  const nf = window.__nightfall;
  const t = nf.interactions?.pickups?.find((p) => p.id === "flashlight");
  if (!t) return "no pickup";
  const p = t.entity.getPosition();
  nf.player.setPosition(p.x, p.y - 1.4, p.z + 1.0);
  nf.camera.setPosition(p.x, p.y + 0.1, p.z + 1.0);
  nf.camera.lookAt(p);
  nf.interactions.currentPickup = null; nf.interactions.pendingInteraction = false; nf.interactions.update();
  if (nf.interactions.currentPickup?.id !== "flashlight") return `not selectable (${nf.interactions.currentPickup?.id ?? "none"})`;
  nf.interactions.pendingInteraction = true; nf.interactions.update();
  return "took it";
});
const torchOn = async () => {
  const before = await page.evaluate(() => ({ on: window.__nightfall.flashlight?.isOn ?? false, has: window.__nightfall.flashlight?.hasFlashlight ?? false }));
  if (!before.on) { await page.keyboard.press("f"); await new Promise((r) => setTimeout(r, 500)); }
  let after = await page.evaluate(() => ({ on: window.__nightfall.flashlight?.isOn ?? false, has: window.__nightfall.flashlight?.hasFlashlight ?? false }));
  // The key path needs the pickup to have registered as owned; if it did not, say so and take the
  // torch the way the system itself does rather than photographing a dark room.
  if (!after.on) {
    await page.evaluate(() => { const f = window.__nightfall.flashlight; if (f) { f.owned = true; if (typeof f.cycle === "function") f.cycle(); } });
    await new Promise((r) => setTimeout(r, 400));
    after = await page.evaluate(() => ({ on: window.__nightfall.flashlight?.isOn ?? false, has: window.__nightfall.flashlight?.hasFlashlight ?? false }));
  }
  return `${JSON.stringify(before)} -> ${JSON.stringify(after)}`;
};
const shoot = async (file) => {
  for (let i = 0; i < 3; i++) {
    try { await page.screenshot({ path: `/downloads/${file}`, timeout: 25000 }); return file; }
    catch (e) { if (i === 2) return `failed: ${e.message.slice(0, 60)}`; await new Promise((r) => setTimeout(r, 1500)); }
  }
};
const onScreen = (x, y, z) => page.evaluate((x, y, z) => {
  const nf = window.__nightfall;
  const v = nf.camera.camera.worldToScreen(new nf.pc.Vec3(x, y, z));
  return { x: Math.round(v.x), y: Math.round(v.y), visible: v.z > 0 && v.x >= 0 && v.x <= window.innerWidth && v.y >= 0 && v.y <= window.innerHeight };
}, x, y, z);

console.log(`[stage] torch: ${await takeTorch()} / on: ${await torchOn()}`);

if (stage === "garage") {
  const fighter = await page.evaluate(() => {
    const nf = window.__nightfall;
    const hits = [];
    nf.app.root.forEach((e) => {
      const p = e.getPosition?.();
      if (!p || !/zombie|fighter|Monster/i.test(e.name)) return;
      hits.push({ name: e.name, x: Number(p.x.toFixed(2)), y: Number(p.y.toFixed(2)), z: Number(p.z.toFixed(2)) });
    });
    return hits.slice(0, 8);
  });
  console.log(`[garage] fighter: ${JSON.stringify(fighter)}`);
  // Pick the pose by projection, not by eye: the shutter, the car, the near column and the fighter
  // all have to land inside the frame before a picture is worth taking.
  const targets = { shutter: [-2.2, -1.0, -24.9], car: [-8.5, -1.8, -24.8], column: [-6.0, -1.4, -21.0], fighter: [-8.0, -2.2, -22.2] };
  // The garage floor is one storey down (y -3.2), so a camera at eye height in the ward looks over
  // the whole room at the wall above it. These poses sit on the garage floor.
  const candidates = [
    [[-13.0, -1.6, -21.4], [-4.0, -2.6, -24.2]],
    [[-12.4, -1.6, -20.6], [-3.6, -2.6, -24.6]]
  ];
  let best = null;
  for (const [cam, look] of candidates) {
    await pose(cam, look);
    await settle(1);
    const seen = {};
    for (const [k, v] of Object.entries(targets)) seen[k] = (await onScreen(v[0], v[1], v[2])).visible;
    const score = Object.values(seen).filter(Boolean).length;
    console.log(`[garage] pose ${JSON.stringify(cam)} sees ${JSON.stringify(seen)}`);
    if (!best || score > best.score) best = { cam, look, score };
    if (score === 4) break;
  }
  await pose(best.cam, best.look);
  await settle(3);
  console.log(`[garage] frame: ${await shoot("nightfall-garage-frame.png")} from ${JSON.stringify(best.cam)}`);
  console.log(`[garage] shutter on screen: ${JSON.stringify(await onScreen(-2.2, -1.0, -24.9))}`);
  for (const f of fighter) console.log(`[garage] ${f.name} on screen: ${JSON.stringify(await onScreen(f.x, f.y + 1.0, f.z))}`);
  await pose([-6.4, -1.5, -21.2], [-2.4, -2.6, -24.9]);
  await settle(2);
  console.log(`[garage] shutter frame: ${await shoot("nightfall-garage-shutter-frame.png")}`);
  console.log(`[garage] shutter on screen (close): ${JSON.stringify(await onScreen(-2.2, -1.0, -24.9))}`);
}

if (stage === "plate") {
  await pose([1.7, 1.65, -6.4], [1.72, 2.62, -9.28]);
  await settle(3);
  console.log(`[plate] frame: ${await shoot("nightfall-check-c12-plate.png")}`);
  console.log(`[plate] on screen: ${JSON.stringify(await onScreen(1.72, 2.62, -9.28))}`);
  await pose([0.6, 1.7, -7.0], [1.72, 2.4, -9.3]);
  await settle(3);
  console.log(`[plate] wide: ${await shoot("nightfall-check-c12-plate-wide.png")}`);
}

if (stage === "panel") {
  const read = () => page.evaluate(() => {
    const nf = window.__nightfall;
    const m = nf.app.root.findByName("CallPanel_C12")?.render?.meshInstances?.[0]?.material;
    return { emissive: m ? Number(m.emissiveIntensity) : null, ringing: typeof nf.c12?.isRinging === "function" ? nf.c12.isRinging() : "?" };
  });
  await pose([6.4, 1.55, 1.0], [8.5, 1.45, 1.0]);
  await settle(3);
  console.log(`[panel] a: ${await shoot("nightfall-check-c12-panel-a.png")}`);
  const a = await read();
  // The panel rings every six seconds; wait for the ring to start rather than guessing.
  let b = a;
  for (let i = 0; i < 24; i++) {
    await new Promise((r) => setTimeout(r, 500));
    b = await read();
    if (b.emissive !== a.emissive) break;
  }
  console.log(`[panel] b: ${await shoot("nightfall-check-c12-panel-b.png")}`);
  console.log(`[panel] before ${JSON.stringify(a)} after ${JSON.stringify(b)}`);
  console.log(`[panel] on screen: ${JSON.stringify(await onScreen(8.5, 1.45, 1.0))}`);
}

if (stage === "cut") {
  const powered = await page.evaluate(() => {
    const nf = window.__nightfall;
    const drive = (id) => {
      const t = nf.interactions?.pickups?.find((p) => p.id === id);
      if (!t) return `${id}: missing`;
      const p = t.entity.getPosition();
      nf.player.setPosition(p.x, p.y - 1.4, p.z + 0.9);
      nf.camera.setPosition(p.x, p.y + 0.1, p.z + 0.9);
      nf.camera.lookAt(p);
      nf.interactions.currentPickup = null; nf.interactions.pendingInteraction = false; nf.interactions.update();
      if (nf.interactions.currentPickup?.id !== id) return `${id}: not selectable (${nf.interactions.currentPickup?.id ?? "none"})`;
      nf.interactions.pendingInteraction = true; nf.interactions.update();
      return `${id}: pressed`;
    };
    const log = ["utility-key", "power-blue", "power-red", "power-green", "security-door", "generator-fuse", "generator-console"].map(drive);
    return { log, online: Boolean(nf.securityPuzzle?.powerRestored), gate: Boolean(nf.securityPuzzle?.doorOpen) };
  });
  console.log(`[cut] ${JSON.stringify(powered)}`);
  await pose([0.0, 1.7, -6.0], [0.0, 1.5, -12.0]);
  await settle(4);
  console.log(`[cut] a: ${await shoot("nightfall-check-cut-a.png")}`);
  const fired = await page.evaluate(async () => {
    const nf = window.__nightfall;
    let said = "not tried";
    try { const d = await nf.voice.play("survivor-1"); said = `played ${d}`; } catch (e) { said = `play failed ${e.message}`; }
    if (!nf.voice.isSpeaking) { try { nf.voice.speakingUntil = (nf.audio?.context?.currentTime ?? 0) + 4; } catch {} }
    return { said, speaking: Boolean(nf.voice.isSpeaking), zone: true };
  });
  console.log(`[cut] voice ${JSON.stringify(fired)}`);
  await settle(2);
  console.log(`[cut] b: ${await shoot("nightfall-check-cut-b.png")}`);
  const after = await page.evaluate(() => {
    const nf = window.__nightfall;
    return { flicker: nf.atmosphere?.flickering ?? nf.atmosphere?.state ?? "?", power: nf.ambience?.powerOn ?? "?" };
  });
  console.log(`[cut] during ${JSON.stringify(after)}`);
  await settle(4);
  console.log(`[cut] c: ${await shoot("nightfall-check-cut-c.png")}`);
}

if (stage === "threshold") {
  // Walk him out of the garage towards the corridor and watch the fighter hold the threshold.
  const track = [];
  for (const z of [-20.0, -19.0, -18.0, -17.0, -16.0]) {
    await pose([-6.0, 1.6, z], [-6.0, 1.2, z - 6]);
    await settle(2);
    track.push(await page.evaluate(() => {
      const nf = window.__nightfall;
      let f = null;
      nf.app.root.forEach((e) => { const p = e.getPosition?.(); if (!p || f) return; if (Math.hypot(p.x + 8.0, p.z + 22.2) < 3.0 && p.y < 0) f = { name: e.name, x: Number(p.x.toFixed(1)), y: Number(p.y.toFixed(1)), z: Number(p.z.toFixed(1)) }; });
      return { player: nf.player.getPosition().z.toFixed(1), fighter: f, state: nf.monsters?.stateOf?.("zombie") ?? nf.stalkerAI?.currentState ?? "?" };
    }));
  }
  console.log(`[threshold] ${JSON.stringify(track, null, 1)}`);
  console.log(`[threshold] frame: ${await shoot("nightfall-check-threshold.png")}`);
}

console.log(`[stage] errors ${JSON.stringify(errors.slice(0, 4))}`);
await browser.close(); server.close();
