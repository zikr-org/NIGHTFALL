/**
 * The generator cut: does speaking in the corridor put the lights out for 1.6 s?
 *
 *   node scripts/generator-cut-probe.mjs dir:/built-dir
 *
 * Brings the substation up the way the route does, stands the player in the cut zone, speaks on
 * the voice bus, then steps game time and reads the ambience's power state and the flicker light's
 * intensity. Prints the build and the player position with the result.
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
const T0 = Date.now();
const stage = (m) => console.error(`[stage ${((Date.now() - T0) / 1000).toFixed(1)}s] ${m}`);
stage("browser up");
const page = await browser.newPage();
await page.setViewport({ width: 256, height: 384, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
stage("page created");
await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "domcontentloaded", timeout: 40000 });
for (let i = 0; i < 200; i++) {
  if (await page.evaluate(() => Boolean(window.__nightfall?.interactions)).catch(() => false)) break;
  await new Promise((r) => setTimeout(r, 250));
}
stage("nightfall ready");
await page.keyboard.press("Space");
stage("pressing route");
const out = await page.evaluate(async () => {
  const nf = window.__nightfall;
  const status = () => document.querySelector("#puzzle-status")?.textContent ?? "";
  const state = () => ({ powerRestored: Boolean(nf.securityPuzzle?.powerRestored), doorOpen: Boolean(nf.securityPuzzle?.doorOpen), substation: Boolean(nf.progress?.substationOnline), fuse: Boolean(nf.progress?.hasGeneratorFuse), key: Boolean(nf.progress?.hasUtilityKey) });
  // The route, driven the way the player drives it: stand in reach of the thing, let the
  // interaction system pick it, press it. Nothing here writes a flag.
  const drive = (id) => {
    const t = nf.interactions.pickups.find((p) => p.id === id);
    if (!t) return { id, r: "missing from pickups" };
    const p = t.entity.getPosition();
    nf.player.setPosition(p.x, p.y - 1.4, p.z + 0.9);
    nf.camera.setPosition(p.x, p.y + 0.1, p.z + 0.9);
    nf.camera.lookAt(p);
    nf.interactions.currentPickup = null; nf.interactions.pendingInteraction = false; nf.interactions.update();
    const seen = nf.interactions.currentPickup?.id ?? "none";
    if (seen !== id) return { id, r: "not selectable", saw: seen, status: status() };
    nf.interactions.pendingInteraction = true; nf.interactions.update();
    nf.step(1 / 60, 2);
    return { id, r: "pressed", status: status(), ...state() };
  };
  const stepUntil = (pred, max = 900) => { for (let i = 0; i < max; i++) { nf.step(1 / 60, 1); if (pred()) return i + 1; } return -1; };
  const log = [drive("utility-key"), drive("power-blue"), drive("power-red"), drive("power-green"), drive("security-door")];
  // The gate rises over game time in update(), so the console cannot be driven in the same tick
  // the door was pressed. This is the step the old probe was missing.
  const doorFrames = stepUntil(() => Boolean(nf.securityPuzzle?.doorOpen));
  log.push({ id: "gate-rise", r: doorFrames > 0 ? `doorOpen after ${doorFrames} frames` : "gate never opened", ...state() });
  log.push(drive("generator-fuse"));
  log.push(drive("generator-console"));
  const online = Boolean(nf.securityPuzzle?.powerRestored);
  const substation = Boolean(nf.progress?.substationOnline);
  // Stand in the cut zone: the ward corridor.
  nf.player.setPosition(0, 0, -6);
  nf.camera.setPosition(0, 1.6, -6);
  const read = () => ({ power: nf.ambience?.powerOn ?? "?", horror: +(nf.app.root.findByName("Horror_FlickerLight")?.light?.intensity ?? -1).toFixed(2), time: +(nf.app.time ?? 0).toFixed(2) });
  const cutCount = () => (typeof nf.powerCutCount === "function" ? nf.powerCutCount() : "no counter");
  const before = { ...read(), cuts: cutCount() };
  let said = "not tried";
  try { await nf.voice.play("stalker-1"); said = "played stalker-1"; } catch (e) { said = `play failed: ${e.message.slice(0, 40)}`; }
  if (!nf.voice.isSpeaking) { try { nf.voice.speakingUntil = (nf.audio?.context?.currentTime ?? 0) + 6; said += " / forced the bus flag"; } catch {} }
  const speaking = Boolean(nf.voice.isSpeaking);
  // Two-frame bites, and stop the instant the power goes out, so the dip is still on screen when
  // the renderer draws it. The old probe stepped forty eight-frame chunks and burned the whole
  // 1.6 s of flicker before anything was drawn.
  const rows = [];
  let cutCaught = false;
  for (let i = 0; i < 240; i++) {
    nf.step(1 / 60, 2);
    const r = read();
    rows.push(r);
    if (r.power === false) { cutCaught = true; break; }
  }
  const cutsAtCut = cutCount();
  if (cutCaught) nf.app.timeScale = 0;
  const dropped = rows.filter((r) => r.power === false).length;
  const lowest = Math.min(...rows.map((r) => r.horror));
  return { ids: nf.interactions.pickups.map((p) => p.id), log, online, substation, before, cutsAtCut, said, speaking, cutCaught, rows: rows.filter((_, i) => i % 4 === 0), dropped, lowest, first: rows[0], last: rows[rows.length - 1] };
});
stage("route done");
let dipFrame = "not caught";
if (out.cutCaught) {
  await page.evaluate(() => {
    for (const sel of ["#intro", "#chapter-card", "#story-note", "#message-lane", "#voice-line", "#hud", "#action-dock", "#touch-controls", "#interaction-prompt", "#panel-touch-hint", "#crosshair", "#alert-lane"]) {
      const el = document.querySelector(sel);
      if (el) { el.hidden = true; el.style.display = "none"; }
    }
  });
  for (let i = 0; i < 3; i++) { await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null)))).catch(() => {}); await new Promise((r) => setTimeout(r, 250)); }
  try { await page.screenshot({ path: "/downloads/nightfall-check-cut-dip.png", timeout: 30000 }); dipFrame = "nightfall-check-cut-dip.png"; } catch (e) { dipFrame = `failed ${e.message.slice(0, 30)}`; }
  await page.evaluate(() => { window.__nightfall.app.timeScale = 1; });
}
console.log(`[cut] frame ${dipFrame} cutCaught ${out.cutCaught}`);
console.log(`[cut] build ${dir}`);
for (const l of out.log) console.log(`[cut] route ${JSON.stringify(l)}`);
console.log(`[cut] pickups present: ${JSON.stringify(out.ids)}`);
console.log(`[cut] powerRestored ${out.online} substationOnline ${out.substation}`);
console.log(`[cut] voice: ${out.said}, isSpeaking ${out.speaking}; before ${JSON.stringify(out.before)}; counter at the cut ${out.cutsAtCut}`);
for (const r of out.rows) console.log(`[cut] ${r.time} game s power ${r.power} horror ${r.horror}`);
console.log(`[cut] samples with power off: ${out.dropped}, lowest horror intensity ${out.lowest}, first ${JSON.stringify(out.first)}, last ${JSON.stringify(out.last)}`);
console.log(`errors ${JSON.stringify(errors.slice(0, 4))}`);
stage("closing");
await browser.close(); server.close();
