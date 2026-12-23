/**
 * Does a lit torch pull the warden off his circuit?
 *
 *   node scripts/warden-torch-probe.mjs dir:/built-dir
 *
 * The earlier attempt came back identical to the centimetre in both cases because the "lit" run was
 * never lit: acquire() grants the torch but does not light it, and there is no toggle(). So this
 * asserts the beam before it measures anything - the light component's enabled flag and intensity,
 * read from the scene rather than from the flashlight's own idea of itself - and prints them with the
 * result, because a case that failed to light must not read as a negative finding.
 *
 * Two cases, each in its own browser (this game will not boot twice in one): torch out, and torch lit.
 * The player is parked in the far corner of the control room, inside the room so the round starts and
 * outside the warden's near sense so what follows is the circuit rather than a hunt.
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
  try { const body = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(body); }
  catch { res.writeHead(404); res.end("no"); }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const PORT = server.address().port;

const run = async (torch) => {
  const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
  const page = await browser.newPage();
  await page.setViewport({ width: 160, height: 90, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 100)));
  // The production build registers a service worker and its takeover detaches the frame the boot is
  // being watched on, which shows up as the handle never appearing. room-bg-check learned this the
  // same way; bypass it here too, before the first navigation.
  const cdp = await page.createCDPSession();
  await cdp.send("Network.setBypassServiceWorker", { bypass: true }).catch(() => {});
  await page.goto(`http://127.0.0.1:${PORT}/?torch=${torch}-${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 60000 });
  const result = await page.evaluate((torch) => {
    const nf = window.__nightfall;
    const body = nf.monsters.entityFor("warden");
    const start = body.getPosition().clone();
    nf.player.setPosition(new nf.pc.Vec3(12.6, -3.2, -48.3));
    const fl = nf.flashlight;
    fl.acquire();
    fl.setSuppressed(false);
    if (torch && !fl.isOn) fl.cycle();
    if (!torch && fl.isOn) fl.cycle();
    // The beam itself, from the scene: the flashlight's own isOn is a claim about the system, not
    // about the light. Both are printed so a case that failed to light is visible in the result.
    const beam = nf.app.root.findByName("PlayerFlashlightBeam");
    const samples = [];
    for (let i = 0; i < 40; i += 1) {
      for (let s = 0; s < 15; s += 1) nf.step(1 / 60, 1);
      const p = body.getPosition();
      const state = nf.monsters.status.find((entry) => entry.id === "warden");
      samples.push({ t: +((i + 1) * 0.25).toFixed(2), state: state.state, x: +p.x.toFixed(2), z: +p.z.toFixed(2), d: +p.distance(nf.player.getPosition()).toFixed(2) });
    }
    const travelled = samples.reduce((sum, s, i) => (i === 0 ? 0 : sum + Math.hypot(s.x - samples[i - 1].x, s.z - samples[i - 1].z)), 0);
    return {
      torchRequested: torch,
      torchOn: fl.isOn,
      // The ENTITY's enabled flag is what the torch toggles (FlashlightSystem.applyBeam sets
      // beam.enabled = active); the light component's own enabled flag stays true either way, and
      // reading that one made both cases look lit. Intensity is the preset in both cases too.
      beam: beam?.light ? { entityEnabled: beam.enabled, componentEnabled: beam.light.enabled, intensity: +beam.light.intensity.toFixed(2) } : "no beam entity",
      player: nf.player.getPosition().toArray().map((v) => +v.toFixed(2)),
      start: { x: +start.x.toFixed(2), z: +start.z.toFixed(2) },
      travelled: +travelled.toFixed(2),
      states: [...new Set(samples.map((s) => s.state))],
      first: samples[0],
      last: samples[samples.length - 1],
      path: samples.filter((_, i) => i % 4 === 0)
    };
  }, torch);
  await browser.close();
  return { ...result, errors: errors.slice(0, 3) };
};

const dark = await run(false);
const lit = await run(true);
console.log(`[warden] build ${dir}`);
for (const [label, r] of [["torch out", dark], ["torch lit", lit]]) {
  console.log(`[warden] ${label}: torchOn ${r.torchOn} beam ${JSON.stringify(r.beam)} player ${r.player.join(",")} start ${r.start.x},${r.start.z}`);
  console.log(`[warden] ${label}: travelled ${r.travelled} m, states ${r.states.join("/")}, distance to player ${r.first.d} -> ${r.last.d}, at ${r.last.x},${r.last.z}`);
}
// The finding this probe exists for: the two cases must differ, and the lit case must have a lit beam.
const differs = Math.abs(dark.travelled - lit.travelled) > 0.25 || Math.abs(dark.last.d - lit.last.d) > 0.5;
console.log(`[warden] verdict: torch lit? ${lit.torchOn && lit.beam.entityEnabled === true} | torch dark in the other case? ${dark.torchOn === false && dark.beam.entityEnabled === false} | cases differ? ${differs}`);
console.log(`errors ${JSON.stringify([...dark.errors, ...lit.errors].slice(0, 4))}`);
server.close();
