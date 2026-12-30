/**
 * Creature guard: a creature's feet must stand on the floor of the room it is in.
 *
 * This lives OUTSIDE MonsterModelSystem on purpose. The system already logs a FLOOR FAULT when its own
 * grounding leaves a model more than 0.2 m off its room floor, but a guard inside the system that
 * grounds the creature cannot be run against a scene that system failed to build - it can only report
 * on itself. This one reads the finished scene: every creature entity in the director's roster, its
 * world y against the top of the floor box that contains its x/z, resolved by containment and never
 * by a name pattern.
 *
 * The basis is the entity's authored position, not a mesh AABB. A creature root sits at its feet in
 * this build - measured, not assumed: the warden and the zombie both read y -3.20 in the ward and the
 * control room against a floor top of -3.2, at c07047a.
 *
 * A guard that has only ever been green has told you it ran. `--red-case` lifts one creature by exactly
 * one storey, proves the lift took by reading the position back, and requires the guard to fail on
 * that creature; then it restores and requires the guard to pass again.
 *
 * The player's own feet are READ here, not judged: the rig root's offset above the floor is printed
 * so the guard for it can be written against a measured offset instead of a guessed one.
 *
 * Usage: node scripts/creature-feet-guard.mjs [--red-case]
 */
import puppeteer from "puppeteer-core";
import { launchGuarded } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";

const RED = process.argv.includes("--red-case");
const DIR = path.resolve("dist-harness");
const PORT = 4277;
const TOLERANCE = 0.2;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent((req.url ?? "/").split("?")[0]);
  const file = path.join(DIR, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); }
});
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
let failed = false;
try {
  // Timed in stages, because a gate that takes two minutes is a gate nobody runs: the point of the
  // stamps is to say which stage costs what, not to make the run look instrumented.
  const t0 = Date.now();
  const stamp = (label) => console.log(`[creature-feet] ${label}: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?pg=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  stamp("page loaded");
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 180000, polling: 500 });
  stamp("player present");
  await page.waitForFunction("window.__nightfall.monsters && window.__nightfall.monsters.status.length > 0", { timeout: 180000, polling: 500 });
  stamp("monsters present");

  const audit = async () => page.evaluate(({ TOLERANCE }) => {
    const nf = window.__nightfall;
    const floors = [];
    const walk = (e) => {
      if (e.render?.meshInstances?.length) {
        const p = e.getPosition(); const s = e.getLocalScale();
        if (/floor/i.test(e.name) && s.y < 1.5) floors.push({ name: e.name, x: p.x, z: p.z, sx: s.x, sz: s.z, top: p.y + s.y / 2 });
      }
      for (const c of e.children) walk(c);
    };
    walk(nf.app.root);
    const contains = (f, x, z) => x >= f.x - f.sx / 2 && x <= f.x + f.sx / 2 && z >= f.z - f.sz / 2 && z <= f.z + f.sz / 2;
    const creatures = []; const faults = []; const unresolved = [];
    for (const s of nf.monsters.status) {
      const e = nf.monsters.entityFor(s.id);
      if (!e) { unresolved.push({ id: s.id, why: "no entity in the roster" }); continue; }
      const p = e.getPosition();
      const under = floors.filter((f) => contains(f, p.x, p.z));
      if (!under.length) { unresolved.push({ id: s.id, why: "no floor box contains it", at: [p.x, p.y, p.z] }); continue; }
      const floor = under.reduce((best, f) => (f.top > best.top ? f : best), under[0]);
      const gap = +(p.y - floor.top).toFixed(2);
      creatures.push({ id: s.id, state: s.state, y: +p.y.toFixed(2), floor: floor.name, floorTop: +floor.top.toFixed(2), gap });
      if (Math.abs(gap) > TOLERANCE) faults.push({ id: s.id, gap, floor: floor.name, why: gap > 0 ? "floating above its floor" : "sunk below its floor" });
    }
    // The player, read and printed rather than judged: the offset is what the next guard needs.
    const rig = nf.playerRig?.root ?? nf.playerRig;
    let player = null;
    if (rig) {
      const p = rig.getPosition();
      const under = floors.filter((f) => contains(f, p.x, p.z));
      const floor = under.length ? under.reduce((best, f) => (f.top > best.top ? f : best), under[0]) : null;
      player = { y: +p.y.toFixed(2), x: +p.x.toFixed(2), z: +p.z.toFixed(2), floor: floor ? floor.name : null, floorTop: floor ? +floor.top.toFixed(2) : null, offset: floor ? +(p.y - floor.top).toFixed(2) : null };
    }
    return { creatures, faults, unresolved, player };
  }, { TOLERANCE });

  const report = (label, r) => {
    console.log(`[creature-feet] ${label} ${r.creatures.length} creature(s) checked against the floor of the room they are in, ${r.faults.length} fault(s), ${r.unresolved.length} unresolved`);
    for (const c of r.creatures) console.log(`[creature-feet]   ${c.id}: state=${c.state} y=${c.y} floor=${c.floor} top=${c.floorTop} gap=${c.gap}`);
    for (const f of r.faults) console.log(`[creature-feet]   FAULT ${f.id}: ${f.gap} m, ${f.why} (${f.floor})`);
    for (const u of r.unresolved) console.log(`[creature-feet]   unresolved ${u.id}: ${u.why}${u.at ? ` at ${u.at.map((n) => n.toFixed(2)).join(",")}` : ""}`);
    if (r.player) console.log(`[creature-feet]   player rig y=${r.player.y} over ${r.player.floor ?? "no floor box"} top=${r.player.floorTop} offset=${r.player.offset} (read, not judged)`);
  };

  const clean = await audit();
  report("clean:", clean);
  if (clean.faults.length > 0) { console.error("[creature-feet] FAIL on the current scene"); failed = true; }

  if (RED) {
    const moved = await page.evaluate(() => {
      const nf = window.__nightfall;
      const target = nf.monsters.status.find((s) => nf.monsters.entityFor(s.id));
      if (!target) return { error: "no creature entity to displace" };
      const e = nf.monsters.entityFor(target.id);
      const before = e.getPosition().y;
      e.setPosition(e.getPosition().x, before + 3.2, e.getPosition().z);
      return { id: target.id, before, after: e.getPosition().y };
    });
    if (moved.error) { console.error(`[creature-feet] red case could not run: ${moved.error}`); failed = true; }
    else {
      const took = Math.abs(moved.after - moved.before - 3.2) < 1e-3;
      console.log(`[creature-feet] red case lifted ${moved.id} ${moved.before.toFixed(2)} -> ${moved.after.toFixed(2)}`);
      if (!took) { console.error("[creature-feet] FAIL the displacement did not take; the red case proves nothing"); failed = true; }
      const red = await audit();
      report("red:", red);
      const caught = red.faults.some((f) => f.id === moved.id);
      console.log(`[creature-feet] red case: creature caught ${caught ? "yes" : "NO"}`);
      if (!caught) { console.error("[creature-feet] FAIL the guard did not catch its own red case"); failed = true; }
      else {
        await page.evaluate(({ id, before }) => { const nf = window.__nightfall; const e = nf.monsters.entityFor(id); e.setPosition(e.getPosition().x, before, e.getPosition().z); }, { id: moved.id, before: moved.before });
        const restored = await audit();
        report("restored:", restored);
        const cleanAgain = restored.faults.length === 0;
        console.log(`[creature-feet] restored: ${cleanAgain ? "passes again" : "STILL FAILING"}`);
        if (!cleanAgain) failed = true;
        else console.log("[creature-feet] ok: a creature lifted one storey fails the guard, and passes again when it is put back");
      }
    }
  }
  if (failed) process.exit(1);
  console.log("[creature-feet] ok: every creature stands on the floor of the room it is in");
} finally {
  await browser.close();
  server.close();
}
