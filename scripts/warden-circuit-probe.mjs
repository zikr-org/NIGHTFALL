// Does the warden walk his room, and does the torch pull him off it?
//
// Two cases on fresh pages. With the torch out he should trace the control room's circuit and come
// back round; with the torch lit he should leave the circuit and head straight at the player, which
// is the whole reason going dark is the way to work the breaker.
import { execSync } from "node:child_process";
import puppeteer from "puppeteer-core";
const BUILD = execSync("git rev-parse --short HEAD").toString().trim();
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
await page.setViewport({ width: 360, height: 240 });

const run = async (torch) => {
  await page.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 90000 });
  return page.evaluate((torch) => {
    const n = window.__nightfall;
    const body = n.monsters.entityFor("warden");
    const start = body.getPosition().clone();
    // The far corner of the control room: inside the room, so the round starts, but outside his
    // four-metre near sense and off his cone, so what follows is the round rather than a hunt.
    n.player.setPosition(new n.pc.Vec3(12.6, -3.2, -48.3));
    // acquire() only grants the torch; it does not light it, and there is no toggle(). The first
    // cycle() from off is what puts the beam on, which is why the two cases used to come back
    // identical to the centimetre: the "lit" run was never lit.
    n.flashlight.acquire?.();
    if (torch && !n.flashlight.isOn) n.flashlight.cycle?.();
    if (!torch && n.flashlight.isOn) n.flashlight.cycle?.();
    const samples = [];
    for (let i = 0; i < 40; i += 1) {
      for (let s = 0; s < 15; s += 1) n.step(1 / 60, 1);
      const p = body.getPosition();
      const state = n.monsters.status.find((e) => e.id === "warden");
      samples.push({ t: (i + 1) * 0.25, state: state.state, x: Number(p.x.toFixed(2)), z: Number(p.z.toFixed(2)), d: Number(p.distance(n.player.getPosition()).toFixed(2)) });
    }
    const travelled = samples.reduce((sum, s, i) => i === 0 ? 0 : sum + Math.hypot(s.x - samples[i - 1].x, s.z - samples[i - 1].z), 0);
    return { torchRequested: torch, torch: n.flashlight.isOn, beam: n.flashlight.beamId ?? "?", spawn: { x: Number(start.x.toFixed(2)), z: Number(start.z.toFixed(2)) }, travelled: Number(travelled.toFixed(2)), first: samples[0], last: samples[samples.length - 1], states: [...new Set(samples.map((s) => s.state))], path: samples.filter((_, i) => i % 4 === 0) };
  }, torch);
};

const dark = await run(false);
const lit = await run(true);
console.log(JSON.stringify({ build: BUILD, dark, lit }, null, 1));
console.log(`torch out: travelled ${dark.travelled} m, ${dark.first.x},${dark.first.z} -> ${dark.last.x},${dark.last.z}, states ${dark.states.join("/")}`);
console.log(`torch lit: travelled ${lit.travelled} m, ${lit.first.x},${lit.first.z} -> ${lit.last.x},${lit.last.z}, distance to player ${lit.first.d} -> ${lit.last.d}, states ${lit.states.join("/")}`);
await browser.close();
