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
const page = await browser.newPage();
await page.setViewport({ width: 256, height: 384, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "domcontentloaded", timeout: 40000 });
for (let i = 0; i < 90; i++) {
  if (await page.evaluate(() => Boolean(window.__nightfall?.interactions)).catch(() => false)) break;
  await new Promise((r) => setTimeout(r, 1000));
}
await page.keyboard.press("Space");
const out = await page.evaluate(async () => {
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
    return `${id}: pressed`;
  };
  const log = ["utility-key", "power-blue", "power-red", "power-green", "security-door", "generator-fuse", "generator-console"].map(drive);
  const online = Boolean(nf.securityPuzzle?.powerRestored);
  // Stand in the cut zone: the ward corridor.
  nf.player.setPosition(0, 0, -6);
  nf.camera.setPosition(0, 1.6, -6);
  const read = () => ({ power: nf.ambience?.powerOn ?? "?", horror: +(nf.app.root.findByName("Horror_FlickerLight")?.light?.intensity ?? -1).toFixed(2), time: +(nf.app.time ?? 0).toFixed(2) });
  const cutCount = () => (typeof nf.powerCutCount === "function" ? nf.powerCutCount() : "no counter");
  const progress = nf.progress ?? {};
  const before = { ...read(), cuts: cutCount(), substationOnline: progress.substationOnline ?? "no progress object", powerRestored: Boolean(nf.securityPuzzle?.powerRestored) };
  let said = "not tried";
  try { await nf.voice.play("stalker-1"); said = "played stalker-1"; } catch (e) { said = `play failed: ${e.message.slice(0, 40)}`; }
  if (!nf.voice.isSpeaking) { try { nf.voice.speakingUntil = (nf.audio?.context?.currentTime ?? 0) + 6; said += " / forced the bus flag"; } catch {} }
  const speaking = Boolean(nf.voice.isSpeaking);
  const rows = [];
  for (let i = 0; i < 40; i++) {
    nf.step(1 / 60, 8);
    const r = read();
    rows.push(r);
    if (rows.length > 6 && rows.slice(-6).every((x) => x.power === true)) break;
  }
  const dropped = rows.filter((r) => r.power === false).length;
  const lowest = Math.min(...rows.map((r) => r.horror));
  return { log, online, before, cutsAfter: cutCount(), said, speaking, rows: rows.filter((_, i) => i % 3 === 0), dropped, lowest, first: rows[0], last: rows[rows.length - 1] };
});
// A frame during the dip. The first attempt missed it: forty step-chunks burned the whole 1.6 s
// of flicker before the renderer drew anything. So step in two-frame bites, stop the moment the
// light is under a third of its level, freeze the sim so the value cannot climb back, and shoot.
const dipState = await page.evaluate(() => {
  const nf = window.__nightfall;
  const light = nf.app.root.findByName("Horror_FlickerLight");
  const at = () => +(light?.light?.intensity ?? -1).toFixed(2);
  const seen = [at()];
  for (let i = 0; i < 120; i++) {
    nf.step(1 / 60, 2);
    const v = at();
    seen.push(v);
    if (v < 0.35) { nf.app.timeScale = 0; return { caught: true, at: v, steps: i, seen: seen.slice(-8) }; }
  }
  return { caught: false, at: at(), seen: seen.slice(-8) };
});
let dipFrame = "not caught";
if (dipState.caught) {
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
console.log(`[cut] dip ${JSON.stringify(dipState)} frame ${dipFrame} cuts at the dip ${dipState.cuts ?? "n/a"}`);
console.log(`[cut] build ${dir}`);
console.log(`[cut] ${JSON.stringify(out.log)} online ${out.online}`);
console.log(`[cut] voice: ${out.said}, isSpeaking ${out.speaking}; before ${JSON.stringify(out.before)}; cuts after ${out.cutsAfter}`);
for (const r of out.rows) console.log(`[cut] ${r.time} game s power ${r.power} horror ${r.horror}`);
console.log(`[cut] samples with power off: ${out.dropped}, lowest horror intensity ${out.lowest}, last ${JSON.stringify(out.last)}`);
console.log(`errors ${JSON.stringify(errors.slice(0, 4))}`);
await browser.close(); server.close();
