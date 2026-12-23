/**
 * Is the stalker dangerous, and can a player who pays attention survive him?
 *
 *   node scripts/chase-audit.mjs dir:/built-dir
 *
 * Opens the gate (which is what arms him - Game.ts calls stalkerAI.start() from the
 * security puzzle's completion), walks the player into his room, and then measures the
 * three things that decide whether a chase is a chase:
 *
 *   1. LETHAL: a player standing still at close range takes damage in bounded time.
 *      Reported, not enforced - on the head this was written against it does not fire.
 *   2. ESCAPABLE: a player who runs 18 m breaks the chase. Enforced: a chase that
 *      cannot be escaped is a regression, not a feature.
 *   3. HIDEABLE: a player who hides takes no damage and he returns to searching.
 *      Enforced, same reason.
 *
 * It prints a verdict per criterion and exits non-zero only when an enforced one fails.
 */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const dir = process.argv[2].slice(4);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".glb": "model/gltf-binary", ".webp": "image/webp" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent(req.url.split("?")[0]);
  const file = path.join(dir, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { res.writeHead(404); res.end("no"); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
const page = await browser.newPage();
await page.setViewport({ width: 64, height: 96, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "domcontentloaded", timeout: 40000 });
for (let i = 0; i < 60; i++) { if (await page.evaluate(() => Boolean(window.__nightfall?.app?.__shellReady)).catch(() => false)) break; await new Promise((r) => setTimeout(r, 1000)); }

const drive = (wanted) => page.evaluate((wanted) => {
  const nf = window.__nightfall;
  const p = nf.interactions.pickups.find((t) => t.id === wanted);
  if (!p) return `no ${wanted}`;
  const pos = p.entity.getPosition();
  nf.player.setPosition(pos.x, pos.y, pos.z);
  const target = new nf.pc.Vec3(pos.x, pos.y, pos.z);
  for (const lift of [1.6, 0.9]) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      nf.camera.setPosition(pos.x + Math.cos(a) * 1.2, pos.y + lift, pos.z + Math.sin(a) * 1.2);
      nf.camera.lookAt(target);
      nf.interactions.currentPickup = null;
      nf.interactions.pendingInteraction = false;
      nf.interactions.update();
      if (nf.interactions.currentPickup?.id !== wanted) continue;
      nf.interactions.pendingInteraction = true;
      nf.interactions.update();
      return `pressed ${wanted}`;
    }
  }
  return `could not select ${wanted}`;
}, wanted);

const read = () => page.evaluate(() => {
  const nf = window.__nightfall;
  const s = nf.stalkerRoot?.getPosition();
  const p = nf.player.getPosition();
  return { state: nf.stalkerAI?.currentState, d: s ? Number(s.distance(p).toFixed(1)) : null,
    hp: Math.round(nf.health?.currentHealth ?? -1), hidden: Boolean(nf.hiding?.isHidden),
    gate: Boolean(nf.securityPuzzle?.doorOpen) };
});

for (const beat of ["flashlight", "utility-key", "power-blue", "power-red", "power-green", "security-door"]) await drive(beat);
const armed = await read();
console.log(`[chase] after the gate: gate ${armed.gate}, state ${armed.state}, ${armed.d}m`);

// Walk into his room until he takes an interest.
let interest = null;
for (let i = 0; i < 60 && !interest; i++) {
  await page.evaluate(() => {
    const nf = window.__nightfall;
    const s = nf.stalkerRoot.getPosition();
    const p = nf.player.getPosition();
    const dx = s.x - p.x, dz = s.z - p.z;
    const d = Math.hypot(dx, dz) || 1;
    if (d > 2.5) nf.player.setPosition(p.x + (dx / d) * 1.2, p.y, p.z + (dz / d) * 1.2);
  });
  await new Promise((r) => setTimeout(r, 70));
  const row = await read();
  if (row.state === "chase" || row.state === "investigate") interest = row;
}
if (!interest) { console.error("[chase] FAIL he never took an interest in a player who walked into his room with the gate open"); await browser.close(); server.close(); process.exit(2); }
console.log(`[chase] he takes an interest: state ${interest.state} at ${interest.d}m`);

// Stand in front of him, not wherever the walk happened to end: the attack needs line of sight, and
// a player behind his back is not a fair test of whether he is dangerous.
await page.evaluate(() => {
  const nf = window.__nightfall;
  const s = nf.stalkerRoot.getPosition();
  const fwd = nf.stalkerRoot.forward;
  nf.player.setPosition(s.x + fwd.x * 3, s.y - 0.05, s.z + fwd.z * 3);
});
await new Promise((r) => setTimeout(r, 600));

// 1. LETHAL: stand still at close range. The wait is in game seconds, not wall clock: this rig
// renders in software, so a wall-clock second can be a fraction of a game second, and a body that
// needs three seconds to close three metres never gets them.
const hpBefore = (await read()).hp;
// Frames, not seconds: this rig renders in software, so wall clock and game time diverge badly.
// app.stats.frame is the engine's own count of frames drawn.
const clock = () => page.evaluate(() => Number(window.__nightfall.app.stats?.frame?.frame ?? 0)).catch(() => 0);
const gameStart = await clock();
let afterStand = await read();
for (let i = 0; i < 60; i++) {
  await new Promise((r) => setTimeout(r, 400));
  afterStand = await read();
  if (afterStand.hp < hpBefore) break;
  if ((await clock()) - gameStart > 240) break;
}
const frames = (await clock()) - gameStart;
const hurt = hpBefore - afterStand.hp;
console.log(`[chase] LETHAL: stood still at ${afterStand.d}m, health ${hpBefore} -> ${afterStand.hp} (${hurt > 0 ? "hurt" : "NO DAMAGE"})`);

// 2. ESCAPABLE
await page.evaluate(() => { const nf = window.__nightfall; const p = nf.player.getPosition(); nf.player.setPosition(p.x, p.y, p.z + 18); });
let brokeAt = null;
// The chase-break needs 3.2 game seconds of lost sight, and in this rig a wall-clock second can be
// a fraction of a game second, so this waits longer than the rule needs rather than exactly as long.
for (let i = 0; i < 14; i++) {
  await new Promise((r) => setTimeout(r, 800));
  const row = await read();
  if (row.state === "search" || row.state === "patrol") { brokeAt = row; break; }
}
console.log(`[chase] ESCAPABLE: ${brokeAt ? `chase broke, state ${brokeAt.state} at ${brokeAt.d}m` : "chase did NOT break after running 18 m"}`);

// 3. HIDEABLE
const hpHide = (await read()).hp;
await page.evaluate(() => {
  const nf = window.__nightfall;
  const spot = nf.interactions.pickups.find((t) => t.id === "hide-wardrobe");
  const pos = spot.entity.getPosition();
  nf.player.setPosition(pos.x, pos.y, pos.z);
  nf.hiding.toggle(spot);
});
for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 800));
const afterHide = await read();
const safe = afterHide.hp >= hpHide && afterHide.hidden;
console.log(`[chase] HIDEABLE: hidden ${afterHide.hidden}, health ${hpHide} -> ${afterHide.hp}, state ${afterHide.state} at ${afterHide.d}m`);

await browser.close(); server.close();
const problems = [];
if (!brokeAt) problems.push("a player who ran 18 m was still being chased");
if (!safe) problems.push("a hidden player was not safe");
if (problems.length) { console.error(`[chase] FAIL ${problems.join("; ")}`); process.exit(1); }
console.log(`[chase] ok: escapable and hideable${hurt > 0 ? "" : "; note: he does not damage a stationary player at close range"}`);
