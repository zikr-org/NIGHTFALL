// Does a creature close the distance, or is it merely awake?
//
// Three reports have described three different failures - a stalker that parked 2.1 m outside its
// own reach, a warden that stopped at a desk, a fighter that never left its spawn - and all three
// were described from state changes rather than from distance over time. This measures distance.
//
// Each case runs on a fresh page: the player is placed, the creature is put on its feet through the
// director, the player walks a path in quarter-second steps of game time, and the distance between
// them is recorded every step. A creature that is awake and has a reason to move must close.
//
// Usage: node scripts/creature-chase-audit.mjs [case ...]
import { execSync } from "node:child_process";
import puppeteer from "puppeteer-core";

const BUILD = execSync("git rev-parse --short HEAD").toString().trim();

const CASES = {
  // The garage, shutter open: nothing between them but floor and the car.
  "fighter-open": { id: "zombie", from: [-8.0, -3.2, -20.6], path: [[-8.0, -3.2, -20.6], [-5.0, -3.2, -19.4]] },
  // The same room with the shutter shut: the player is behind a steel door.
  "fighter-shut": { id: "zombie", from: [-8.0, -3.2, -20.6], path: [[-8.0, -3.2, -20.6], [-5.0, -3.2, -19.4]], shutter: true },
  // Control sublevel, the desk between him and the player. The player starts five metres away and
  // walks: starting him at the warden's own scare radius made the creature scare, retreat and stand
  // at home, which measures the scare, not the walk.
  "warden-desk": { id: "warden", from: [11.8, -3.2, -42.4], path: [[11.8, -3.2, -42.4], [12.4, -3.2, -47.4]] },
  // Laundry, open floor.
  "crawler-open": { id: "crawler", from: [-9.0, -3.2, -29.4], path: [[-9.0, -3.2, -29.4], [-9.0, -3.2, -27.4]] },
  // Ward corridor, open floor.
  "presence-open": { id: "presence", from: [-6.6, 0, -11.0], path: [[-6.6, 0, -11.0], [-6.6, 0, -8.0]] },
  // The same creature with the camera turned away from it. Its trait is gaze: it only advances
  // while nobody is looking, so zero travel in the case above is the mechanic, not a fault - and
  // this is the case that proves it.
  "presence-unseen": { id: "presence", from: [-6.6, 0, -11.0], path: [[-6.6, 0, -11.0], [-6.6, 0, -8.0]], turnAway: true },
  // The nurses' station ward: she starts at (3.0, -2.0) and the player walks away from her.
  "nurse-ward": { id: "nurse", from: [6.4, 0, -1.4], path: [[6.4, 0, -1.4], [7.6, 0, 1.6]] },
  // Ward C: the patient at his bed-2 end, the player walking back toward the door.
  "patient-ward": { id: "patient", from: [-6.4, 0, -10.4], path: [[-6.4, 0, -10.4], [-6.4, 0, -7.6]] }
};

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--autoplay-policy=no-user-gesture-required"]
});
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
await page.setViewport({ width: 400, height: 260 });

const wanted = process.argv.slice(2);
const results = {};
for (const [name, spec] of Object.entries(CASES)) {
  if (wanted.length > 0 && !wanted.includes(name)) continue;
  await page.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 90000 });
  results[name] = await page.evaluate((spec) => {
    const n = window.__nightfall;
    const body = n.monsters.entityFor(spec.id);
    if (spec.shutter) n.setShutter?.(true);
    if (spec.turnAway) n.followCamera.addLook(Math.PI, 0);
    n.player.setPosition(new n.pc.Vec3(spec.from[0], spec.from[1], spec.from[2]));
    n.monsters.force(spec.id, "present");
    const samples = [];
    const start = body.getPosition().clone();
    for (let i = 0; i < 24; i += 1) {
      const t = i / 23;
      const p = spec.path[0];
      const q = spec.path[1];
      n.player.setPosition(new n.pc.Vec3(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t));
      for (let s = 0; s < 15; s += 1) n.step(1 / 60, 1); // a quarter second of game time
      const state = n.monsters.status.find((entry) => entry.id === spec.id);
      const position = body.getPosition();
      samples.push({
        t: Number(((i + 1) * 0.25).toFixed(2)),
        state: state.state,
        distance: Number(position.distance(n.player.getPosition()).toFixed(2)),
        travelled: Number(position.distance(start).toFixed(2))
      });
    }
    return { id: spec.id, spawn: { x: Number(start.x.toFixed(2)), z: Number(start.z.toFixed(2)) }, samples };
  }, spec);
}

console.log(JSON.stringify({ build: BUILD, results }, null, 1));
for (const [name, r] of Object.entries(results)) {
  const first = r.samples[0];
  const last = r.samples[r.samples.length - 1];
  console.log(`${name}: ${r.id} at (${r.spawn.x}, ${r.spawn.z}) - distance ${first.distance} -> ${last.distance}, travelled ${last.travelled} m, states ${[...new Set(r.samples.map((s) => s.state))].join("/")}`);
}
await browser.close();
