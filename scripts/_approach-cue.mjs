// How long does a creature give the player before it can touch him?
//
//   node scripts/_approach-cue.mjs [--only id,id] [--dist 9]
//
// The player is set down in front of the creature at `dist` metres with the torch on, the creature
// is put into its hunting state, and the simulation is stepped at 1/60 until the creature reaches
// its own scare radius (or a ceiling). Every cue the game emits in that window is recorded by
// wrapping the three sound entry points - soundscape.playCue, the director's MonsterVoices.cue and
// the placed voice player - because "he hears it coming" is a claim about what the game asks the
// audio system to play, and this is the only place that can be read from.
//
// Reported per creature: the seconds from first cue to first contact, the cue chain with its
// timestamps, and the distance at each cue. Nothing here renders, so a whole roster fits one run.
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { sweepStaleChrome } from "./lib/browser-guard.mjs";

sweepStaleChrome({ quiet: true });
const DIR = path.resolve(process.argv[2] ?? "dist-harness");
const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const ONLY = arg("--only", null)?.split(",") ?? null;
const DIST = Number(arg("--dist", "9"));
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent((req.url ?? "/").split("?")[0]);
  const file = path.join(DIR, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio", "--autoplay-policy=no-user-gesture-required"]
});
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${server.address().port}/?cue=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 150000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });
  const result = await page.evaluate(async ({ only, dist }) => {
    const nf = window.__nightfall;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    // The queue advances from the frame loop, and this probe never renders: pump it here.
    for (let i = 0; i < 600; i += 1) { nf.monsters.pumpLoads(); if (nf.monsters.rosterReady) break; await wait(100); }
    const ids = only ?? nf.monsters.models.definitions.map((d) => d.id);
    const log = [];
    const cues = [];
    let clock = 0;
    const wrap = (owner, name, label) => {
      const original = owner?.[name];
      if (typeof original !== "function") return;
      owner[name] = function (...args) {
        cues.push({ t: +clock.toFixed(2), kind: label, id: typeof args[0] === "string" ? args[0] : args[0]?.id ?? "?" });
        return original.apply(this, args);
      };
    };
    wrap(nf.soundscape, "playCue", "soundscape");
    wrap(nf.monsters.voices, "cue", "voice");
    wrap(nf.voice, "play", "line");
    const out = {};
    for (const id of ids) {
      const entry = nf.monsters.models.loaded.get(id);
      if (!entry) { out[id] = { error: "not loaded" }; continue; }
      const host = entry.model.parent;
      const h = host.getWorldTransform().getTranslation(new nf.pc.Vec3());
      const def = nf.monsters.models.definitions.find((d) => d.id === id);
      // Player in front of the creature, on its own floor, torch on.
      nf.player.setPosition(h.x, h.y + 0.9, h.z + dist);
      nf.flashlight.acquire();
      if (!nf.flashlight.isOn) nf.flashlight.cycle();
      cues.length = 0;
      clock = 0;
      const samples = [];
      let contactAt = null;
      const startDistance = nf.player.getPosition().distance(nf.monsters.entityFor(id).getPosition());
      nf.monsters.force(id, "hunt");
      for (let frame = 0; frame < 60 * 25; frame += 1) {
        nf.step(1 / 60, 1);
        clock = frame / 60;
        const d = nf.player.getPosition().distance(nf.monsters.entityFor(id).getPosition());
        if (frame % 30 === 0) samples.push({ t: +clock.toFixed(1), d: +d.toFixed(2) });
        if (contactAt === null && d <= def.behavior.scareRadius) { contactAt = +clock.toFixed(2); break; }
      }
      const firstCue = cues.length ? cues[0].t : null;
      out[id] = {
        startDistance: +startDistance.toFixed(2),
        scareRadius: def.behavior.scareRadius,
        huntSpeed: def.gait.huntSpeed,
        contactAt,
        firstCue,
        leadSeconds: firstCue === null || contactAt === null ? null : +(contactAt - firstCue).toFixed(2),
        cues: cues.slice(0, 14),
        samples
      };
    }
    return out;
  }, { only: ONLY, dist: DIST });
  console.log(JSON.stringify(result, null, 1));
} finally {
  await browser.close();
  server.close();
}
