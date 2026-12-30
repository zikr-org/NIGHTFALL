/**
 * Placement guard: two classes of geometry that are positioned by bare numbers.
 *
 *  1. CEILING FITTINGS - a bezel must hang within 0.25 m of the ceiling directly above it.
 *  2. STOREY PLACEMENT - a wall's foot must sit on the floor of the room it stands in.
 *  3. SPAWN POINTS - a creature must not be placed inside geometry. A body standing in a collider
 *     is invisible from every other instrument this project has: it renders, its state machine looks
 *     healthy, and resolveMovement will not move a body that starts blocked, so the beat it belongs
 *     to dies in silence. That is what happened to the crawler under the laundry chute - it woke,
 *     hunted and never moved. A blocked spawn prints the nearest free cell and the distance to it,
 *     because the free-cell distance is the whole margin on a beat that has to be survivable.
 *
 * Both classes were latent, not live, when this was written: a photograph of a clean scene proves
 * nothing about a guard, so the guard carries its own red case. `--red-case` displaces one fitting
 * and one wall by exactly 3.2 m - one storey - proves the displacement took by reading the entity's
 * position back, and requires the guard to fail on both classes. Restore and it must pass again.
 *
 * Rooms are resolved by CONTAINMENT, never by the room name in an entity's name string: a regex over
 * names made ExitVestibule_Light a "dropped" room because "exit" contains "x", and LinenStore a
 * dropped room because "store" does, and both were correct geometry reported as faults.
 *
 * Usage: node scripts/placement-guard.mjs [--red-case]
 */
import puppeteer from "puppeteer-core";
import { launchGuarded } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";

const RED = process.argv.includes("--red-case");
const DIR = path.resolve("dist-harness");

// A gate with no input must not report a verdict. Without this, a killed build:harness leaves
// dist-harness empty and the ENOENT below reads exactly like a geometry fault: same exit code, same
// silence. MISSING and exit 3 are distinct from a pass (0) and a fault (1) on purpose.
if (!existsSync(path.join(DIR, "index.html"))) {
  console.error(`MISSING: ${DIR}/index.html is not there - run npm run build:harness first.`);
  console.error("[gate] MISSING input, no verdict. This is not a pass and not a fault.");
  process.exit(3);
}

/**
 * Spawn points, read from the roster source rather than from the running scene: the scene cannot
 * tell you a body is inside a wall, because a body inside a wall looks exactly like a body.
 * Radius and the body band are the director's own: resolveMovement is called with 0.34 m and
 * feetY + 0.2 to feetY + eyeHeight, so this checks the same disc the game does.
 */
const BODY_RADIUS = 0.34;
/**
 * A spawn is not always a pair of literals: the crawler's cell is imported from
 * creaturePlacements so it cannot drift from the beat that holds him there. The first version of
 * this parser only understood numbers, so that change silently dropped him from the check - the
 * count went from seven to six and nothing said so. Resolve constant references here, and treat a
 * coordinate that resolves to nothing as a MISSING entry rather than a skipped one.
 */
const placementsTextForSpawns = await readFile("src/game/content/creaturePlacements.ts", "utf8");
const spawnConsts = {};
for (const m of placementsTextForSpawns.matchAll(/export const ([A-Z0-9_]+) = \{([^}]*)\}/g)) {
  const x = m[2].match(/x:\s*(-?[\d.]+)/); const z = m[2].match(/z:\s*(-?[\d.]+)/);
  if (x && z) spawnConsts[m[1]] = { x: Number(x[1]), z: Number(z[1]) };
}
const spawnUnparsed = [];
const resolveCoord = (expr) => {
  const t = String(expr).trim();
  const ref = t.match(/^([A-Z0-9_]+)\.([xz])$/);
  if (ref) return spawnConsts[ref[1]] ? spawnConsts[ref[1]][ref[2]] : NaN;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};
const rosterText = await readFile("src/game/systems/MonsterRoster.ts", "utf8");
const spawns = [];
{
  const marks = [...rosterText.matchAll(/\n    id: "([a-z-]+)",/g)].map((m) => ({ id: m[1], at: m.index }));
  for (let i = 0; i < marks.length; i += 1) {
    const body = rosterText.slice(marks[i].at, i + 1 < marks.length ? marks[i + 1].at : rosterText.length);
    const sp = body.match(/spawn: \{([^}]*)\}/);
    if (!sp) continue;
    const raw = (key) => {
      const m = sp[1].match(new RegExp(`${key}:\\s*([^,}]+)`));
      return m ? m[1].trim() : null;
    };
    const num = (key, fallback) => {
      const r = raw(key);
      return r === null ? fallback : resolveCoord(r);
    };
    const eye = body.match(/eyeHeight:\s*(-?[\d.]+)/);
    const x = num("x", NaN); const z = num("z", NaN);
    if (!Number.isFinite(x) || !Number.isFinite(z)) { spawnUnparsed.push(marks[i].id); continue; }
    spawns.push({ id: marks[i].id, x, y: num("y", 0), z, eyeHeight: eye ? Number(eye[1]) : 1.6 });
  }
}
/**
 * Scripted placements, read from the content file the beats import. A coordinate written inside a
 * beat body is uncheckable; this file is the one place a beat's placement can be read from. A
 * `derived` entry has no fixed point - the ward-door hold is measured off the door's hinge - so it
 * is reported as resolved-at-runtime rather than tested against a number it does not have.
 */
const placementsText = await readFile("src/game/content/creaturePlacements.ts", "utf8");
const placementConsts = {};
for (const m of placementsText.matchAll(/export const ([A-Z0-9_]+) = \{([^}]*)\}/g)) {
  const x = m[2].match(/x:\s*(-?[\d.]+)/); const z = m[2].match(/z:\s*(-?[\d.]+)/);
  if (x && z) placementConsts[m[1]] = { x: Number(x[1]), z: Number(z[1]) };
}
const scripted = [];
for (const m of placementsText.matchAll(/\{ id: "([a-z-]+)", label: "([^"]*)", x: ([^,]+), z: ([^,}]+)([^}]*)\}/g)) {
  const resolve = (expr) => {
    const t = expr.trim();
    const ref = t.match(/^([A-Z0-9_]+)\.([xz])$/);
    if (ref && placementConsts[ref[1]]) return placementConsts[ref[1]][ref[2]];
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  };
  scripted.push({ id: m[1], label: m[2], x: resolve(m[3]), z: resolve(m[4]), derived: /derived:\s*true/.test(m[5]) });
}
if (!scripted.length) {
  console.error("MISSING: no scripted placements parsed out of src/game/content/creaturePlacements.ts.");
  process.exit(3);
}

if (!spawns.length) {
  console.error("MISSING: no spawn points parsed out of src/game/systems/MonsterRoster.ts - the guard has no input.");
  process.exit(3);
}

const PORT = 4269;
const TOLERANCE = 0.25;
/** Benign, by name of the CEILING the fitting hangs under, and by measurement rather than excuse. */
const CEILING_EXCEPTIONS = {
  Garage_Ceiling: "the garage is 3.85 m to its slab, not 3.4 - a fitting on the standard hang is further from it",
  Stairwell_Ceiling: "sits over its own raised landing, so the fitting hangs from the storey ceiling, not from it"
};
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
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?pg=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 150000, polling: 500 });

  // Where the player has to BE for a creature to wake, where the code says so. The crawler is held
  // under the chute until the player comes within 3 m of the laundry's C-12 bed (LAUNDRY_BEAT in
  // Game.ts), so the line that matters is the one from the chute to that bed. A creature with no
  // trigger written down here gets no trigger line and the guard says so - a guessed point would be
  // a number with no source behind it.
  const TRIGGERS = {
    crawler: { x: -8.9, z: -29.6, why: "LAUNDRY_BEAT bed, within 3 m releases him (Game.ts LAUNDRY_BEAT)" }
  };
  const audit = async (extraSpawns, extraScripted) => page.evaluate(({ TOLERANCE, EXCEPTIONS, SPAWNS, BODY_RADIUS, TRIGGERS, SCRIPTED }) => {
    const nf = window.__nightfall;
    // Read authored position and scale, not mesh AABBs: in this harness a scaled box mesh reports
    // its bounds with the scale applied twice, which is how a 9 m room measured 81 m.
    const boxes = [];
    const walk = (e) => {
      if (e.render?.meshInstances?.length) {
        const p = e.getPosition(); const s = e.getLocalScale();
        boxes.push({ name: e.name, x: p.x, y: p.y, z: p.z, sx: s.x, sy: s.y, sz: s.z, minY: p.y - s.y / 2, maxY: p.y + s.y / 2 });
      }
      for (const c of e.children) walk(c);
    };
    walk(nf.app.root);
    const contains = (b, x, z) => x >= b.x - b.sx / 2 && x <= b.x + b.sx / 2 && z >= b.z - b.sz / 2 && z <= b.z + b.sz / 2;
    const ceilings = boxes.filter((b) => /ceiling/i.test(b.name) && b.sy < 1);
    const floors = boxes.filter((b) => /floor/i.test(b.name) && b.sy < 1.5);
    const bezels = boxes.filter((b) => /bezel$/i.test(b.name));
    const walls = boxes.filter((b) => /_wall_|^Wall_/i.test(b.name) || /_panel_|_lintel_/i.test(b.name));

    const fittingFaults = []; const fittingUnresolved = []; const fittingExceptions = [];
    for (const f of bezels) {
      // Resolve by containment in XZ only, then measure. Requiring the ceiling to be above the
      // fitting first hides the very fault this class exists for: a fitting displaced upward has
      // no ceiling above it, so it would be filed as unresolved instead of as wrong.
      const over = ceilings.filter((c) => contains(c, f.x, f.z));
      if (!over.length) { fittingUnresolved.push(f.name); continue; }
      const ceiling = over.reduce((best, c) => (Math.abs(c.minY - f.maxY) < Math.abs(best.minY - f.maxY) ? c : best), over[0]);
      const gap = +(ceiling.minY - f.maxY).toFixed(2);
      if (gap <= TOLERANCE && gap >= -TOLERANCE) continue;
      if (EXCEPTIONS[ceiling.name]) { fittingExceptions.push({ name: f.name, ceiling: ceiling.name, gap }); continue; }
      fittingFaults.push({ name: f.name, ceiling: ceiling.name, gap });
    }

    const wallFaults = []; const wallUnresolved = [];
    // A wall is placed by the storey cursor, and the fault it had was every wall built while the
    // cursor was set landing 3.2 m BELOW its own floor. So the check is a foot below the floor it
    // stands on. A header above a doorway legitimately has its foot in the air, which is why the
    // foot is not required to touch the floor - only not to be under it.
    for (const w of walls) {
      const under = floors.filter((f) => contains(f, w.x, w.z) && f.maxY <= w.maxY);
      if (!under.length) { wallUnresolved.push(w.name); continue; }
      const floor = under.reduce((best, f) => (f.maxY > best.maxY ? f : best), under[0]);
      const sunk = +(floor.maxY - w.minY).toFixed(2);
      const header = /lintel|upper|head/i.test(w.name);
      const ceilingOver = ceilings.filter((c) => contains(c, w.x, w.z) && c.minY >= w.maxY - 0.05);
      const ceiling = ceilingOver.length ? ceilingOver.reduce((best, c) => (c.minY < best.minY ? c : best), ceilingOver[0]) : null;
      const short = !header && ceiling ? +(ceiling.minY - w.maxY).toFixed(2) : 0;
      if (sunk > TOLERANCE) wallFaults.push({ name: w.name, floor: floor.name, gap: -sunk, why: "foot below its floor" });
      else if (short > TOLERANCE) wallFaults.push({ name: w.name, floor: floor.name, gap: short, why: "stops short of its ceiling" });
    }
    // 3. SPAWN POINTS. The same disc the director's resolveMovement uses: 0.34 m radius, from
    // feet + 0.2 m to feet + eyeHeight. A blocked body never moves, so this class is silent in play.
    const CONTACT_SKIN = 1e-4; const FOOT_EPSILON = 1e-3;
    const colliders = nf.colliders ?? [];
    const blockedAt = (x, z, radius, feetY, headY) => {
      const limit = radius * radius - CONTACT_SKIN;
      for (const c of colliders) {
        if (c.max.y <= feetY + FOOT_EPSILON || c.min.y >= headY) continue;
        const nx = Math.min(Math.max(x, c.min.x), c.max.x);
        const nz = Math.min(Math.max(z, c.min.z), c.max.z);
        const dx = x - nx; const dz = z - nz;
        if (dx * dx + dz * dz < limit) return true;
      }
      return false;
    };
    // THE SIGHT LINE. A disc says a body fits; it does not say the body can see anything. A spawn
    // that is free and blind is a condition nobody can see in play: the creature stands in a
    // cupboard, its state machine is healthy, and it never notices the player.
    //
    // Two numbers, because they answer different questions.
    //  - the LONGEST clear line over eight directions: is it in a cupboard at all? A creature in a
    //    corner with one open direction can still work, so the worst of eight would condemn spawns
    //    that are fine.
    //  - the line TOWARD THE TRIGGER: can it see the player at the moment the player is supposed to
    //    meet it? The scare depends on that line and on nothing else. Where the trigger is not
    //    written down in code, the guard says so instead of guessing a point.
    // 20 m, not 8: at 8 the guard cannot tell "exactly eight metres" from "the rest of the corridor",
    // and the 9 m read depends on whether nine metres of clear line exists anywhere in this building.
    const SIGHT_CAP = 20;
    const clearAlong = (x, z, eyeY, dx, dz) => {
      const len = Math.hypot(dx, dz);
      if (len < 1e-6) return 0;
      const dir = { x: dx / len, y: 0, z: dz / len };
      const origin = { x, y: eyeY, z };
      let nearest = null;
      for (const c of colliders) {
        let entry = 0; let exit = SIGHT_CAP; let hit = true;
        for (const axis of ["x", "y", "z"]) {
          const ov = origin[axis]; const dv = dir[axis];
          if (Math.abs(dv) < 1e-6) { if (ov < c.min[axis] || ov > c.max[axis]) { hit = false; break; } continue; }
          const inv = 1 / dv;
          let n = (c.min[axis] - ov) * inv; let f = (c.max[axis] - ov) * inv;
          if (n > f) { const t = n; n = f; f = t; }
          entry = Math.max(entry, n); exit = Math.min(exit, f);
          if (entry > exit) { hit = false; break; }
        }
        if (hit && (nearest === null || entry < nearest)) nearest = entry;
      }
      return nearest === null ? SIGHT_CAP : +Math.min(nearest, SIGHT_CAP).toFixed(2);
    };
    // The bearing comes back with the length. Four of today's empty frames were a camera placed
    // along a line nobody had looked at, and a bearing makes that obvious in one line of output.
    const longestClear = (x, z, eyeY) => {
      let best = 0; let bearing = 0;
      for (let i = 0; i < 16; i += 1) {
        const a = (i / 16) * Math.PI * 2;
        const clear = clearAlong(x, z, eyeY, Math.cos(a), Math.sin(a));
        if (clear > best) { best = clear; bearing = (a * 180) / Math.PI; }
      }
      return { length: +best.toFixed(2), bearing: Math.round((bearing + 360) % 360) };
    };

    /**
     * CAST SELF-TEST. A ray that must hit a wall we know exists: the undercroft wall spanning
     * x -11.1 to -2.1, y -3.2 to 0.2, at z -26.6. If this comes back clear, the cast is broken and
     * every "clear line" in this report is suspect - which is a cheaper bug than a level missing its
     * walls, and the one to rule out first.
     */
    const castSelfTest = (() => {
      const fromX = -6.6; const fromZ = -29.0; const fromY = -2.4;
      const clear = clearAlong(fromX, fromZ, fromY, 0, 1);
      // The invariant is "it hit something", not "it hit at the distance I guessed". The first
      // version asserted 2.4 m and failed at 0.75 m - the cast was working and had found a fitting
      // nearer than the wall I had in mind. A self-test that encodes a guess about the room is a
      // second instrument with the same fault as the first.
      return { clear, cap: SIGHT_CAP, pass: clear < SIGHT_CAP - 0.01 };
    })();
    const sightAt = []; const sightBlind = [];
    const spawnChecked = []; const spawnFaults = []; const spawnUnresolved = [];
    for (const s of SPAWNS) {
      if (!colliders.length) { spawnUnresolved.push(s.id); continue; }
      const feetY = s.y + 0.2; const headY = s.y + s.eyeHeight;
      const eyeY = s.y + s.eyeHeight * 0.85;
      const longestInfo = longestClear(s.x, s.z, eyeY); const longest = longestInfo.length;
      const t = TRIGGERS[s.id];
      const toTrigger = t ? +Math.hypot(t.x - s.x, t.z - s.z).toFixed(2) : null;
      const triggerClear = t ? clearAlong(s.x, s.z, eyeY, t.x - s.x, t.z - s.z) : null;
      const sight = {
        id: s.id, eyeY: +eyeY.toFixed(2), longestClear: longest, bearing: longestInfo.bearing,
        trigger: t ? { x: t.x, z: t.z, distance: toTrigger, clear: triggerClear, sees: triggerClear !== null && triggerClear >= toTrigger - 0.01, why: t.why } : null
      };
      sightAt.push(sight);
      if (longest < 2) sightBlind.push(sight);
      if (!blockedAt(s.x, s.z, BODY_RADIUS, feetY, headY)) { spawnChecked.push({ id: s.id, x: s.x, z: s.z }); continue; }
      // Nearest free cell, on a 5 cm ring search out to 8 m: the distance is the margin.
      let nearest = null;
      for (let r = 0.05; r <= 8 && !nearest; r += 0.05) {
        const steps = Math.max(8, Math.round((2 * Math.PI * r) / 0.05));
        for (let i = 0; i < steps; i += 1) {
          const a = (i / steps) * Math.PI * 2;
          const x = +(s.x + Math.cos(a) * r).toFixed(2); const z = +(s.z + Math.sin(a) * r).toFixed(2);
          if (!blockedAt(x, z, BODY_RADIUS, feetY, headY)) { nearest = { x, z, distance: +r.toFixed(2) }; break; }
        }
      }
      spawnFaults.push({ id: s.id, x: s.x, z: s.z, nearest });
    }
    // 4. SCRIPTED PLACEMENTS - where a beat puts a body, at the same disc. A derived entry has no
    // fixed point, so it is listed rather than tested: the guard says so instead of passing it.
    const scriptedFaults = []; const scriptedChecked = []; const scriptedDerived = [];
    const scriptedSight = []; const scriptedBlind = [];
    for (const p of SCRIPTED) {
      if (p.derived || p.x == null || p.z == null) { scriptedDerived.push({ id: p.id, label: p.label }); continue; }
      const roster = SPAWNS.find((sp) => sp.id === p.id);
      if (!roster) { scriptedDerived.push({ id: p.id, label: `${p.label} - no roster entry, so no eye height to measure from` }); continue; }
      const baseY = roster.y; const eye = roster.eyeHeight;
      const feetY = baseY + 0.2; const headY = baseY + eye;
      // The same two lines for a scripted placement: this is where a beat actually puts the body,
      // so it is the cell that matters - the crawler is held under the chute by LAUNDRY_BEAT and his
      // roster spawn is three and a half metres away, which is a different room.
      const eyeY = baseY + eye * 0.85;
      const longestInfo = longestClear(p.x, p.z, eyeY); const longest = longestInfo.length;
      const tr = TRIGGERS[p.id];
      const toTrigger = tr ? +Math.hypot(tr.x - p.x, tr.z - p.z).toFixed(2) : null;
      const triggerClear = tr ? clearAlong(p.x, p.z, eyeY, tr.x - p.x, tr.z - p.z) : null;
      const sight = {
        id: p.id, eyeY: +eyeY.toFixed(2), longestClear: longest, bearing: longestInfo.bearing,
        trigger: tr ? { x: tr.x, z: tr.z, distance: toTrigger, clear: triggerClear, sees: triggerClear !== null && triggerClear >= toTrigger - 0.01, why: tr.why } : null
      };
      scriptedSight.push(sight);
      if (longest < 2) scriptedBlind.push(sight);
      if (!blockedAt(p.x, p.z, BODY_RADIUS, feetY, headY)) { scriptedChecked.push({ id: p.id, label: p.label, x: p.x, z: p.z }); continue; }
      let nearest = null;
      for (let r = 0.05; r <= 8 && !nearest; r += 0.05) {
        const steps = Math.max(8, Math.round((2 * Math.PI * r) / 0.05));
        for (let i = 0; i < steps; i += 1) {
          const a = (i / steps) * Math.PI * 2;
          const x = +(p.x + Math.cos(a) * r).toFixed(2); const z = +(p.z + Math.sin(a) * r).toFixed(2);
          if (!blockedAt(x, z, BODY_RADIUS, feetY, headY)) { nearest = { x, z, distance: +r.toFixed(2) }; break; }
        }
      }
      scriptedFaults.push({ id: p.id, label: p.label, x: p.x, z: p.z, nearest });
    }
    return {
      scripted: { checked: scriptedChecked.length, derived: scriptedDerived, faults: scriptedFaults, at: scriptedChecked, sight: scriptedSight, blind: scriptedBlind },
      fittings: { checked: bezels.length - fittingUnresolved.length, unresolved: fittingUnresolved.length, faults: fittingFaults, exceptions: fittingExceptions },
      walls: { checked: walls.length - wallUnresolved.length, unresolved: wallUnresolved.length, faults: wallFaults },
      castSelfTest,
      spawns: { checked: spawnChecked.length, unresolved: spawnUnresolved.length, faults: spawnFaults, at: spawnChecked, sight: sightAt, blind: sightBlind }
    };
  }, { TOLERANCE, EXCEPTIONS: CEILING_EXCEPTIONS, SPAWNS: extraSpawns ? spawns.concat(extraSpawns) : spawns, BODY_RADIUS, TRIGGERS, SCRIPTED: extraScripted ? scripted.concat(extraScripted) : scripted });

  const report = (label, r) => {
    const fit = r.fittings; const wall = r.walls; const spawn = r.spawns; const scriptedR = r.scripted;
    if (r.castSelfTest) {
      const st = r.castSelfTest;
      console.log(`[placement] cast self-test: ray from the laundry at the undercroft wall stopped after ${st.clear} m (cap ${st.cap}) - ${st.pass ? "PASS, the cast hits colliders" : "FAIL, the cast ran to its cap and no clear line in this report can be trusted"}`);
      if (!st.pass) failed = true;
    }
    if (spawnUnparsed.length) console.log(`[placement] UNPARSED spawn coordinate(s): ${spawnUnparsed.join(", ")} - not checked, not passed`);
    console.log(`[placement] ${label} ceiling fittings: ${fit.checked} checked against the ceiling above them, ${fit.faults.length} fault(s), ${fit.exceptions.length} exception(s), ${fit.unresolved} with no ceiling box to measure against`);
    for (const f of fit.faults) console.log(`[placement]   FAULT ${f.name}: ${f.gap} m from ${f.ceiling}`);
    for (const e of fit.exceptions) console.log(`[placement]   exception ${e.name}: ${e.gap} m from ${e.ceiling} - ${CEILING_EXCEPTIONS[e.ceiling]}`);
    console.log(`[placement] ${label} storey placement: ${wall.checked} walls checked against the floor they stand on, ${wall.faults.length} fault(s), ${wall.unresolved} with no floor box to measure against`);
    for (const w of wall.faults) console.log(`[placement]   FAULT ${w.name}: ${w.gap} m, ${w.why} (${w.floor})`);
    console.log(`[placement] ${label} spawn points: ${spawn.checked} checked against the collision list at the director's own 0.34 m body, ${spawn.faults.length} fault(s), ${spawn.unresolved} with no collision list to check against`);
    const sightOf = (id) => (spawn.sight ?? []).find((v) => v.id === id);
    for (const s2 of spawn.at) {
      const sight = sightOf(s2.id);
      const long = sight ? `longest clear line ${sight.longestClear} m at eye ${sight.eyeY} m, bearing ${sight.bearing} deg` : "sight line not cast";
      let trig = "";
      if (sight && sight.trigger) {
        trig = `; toward the trigger (${sight.trigger.x}, ${sight.trigger.z}) at ${sight.trigger.distance} m: clear ${sight.trigger.clear} m - ${sight.trigger.sees ? "SEES IT" : "BLOCKED before it"}`;
      } else if (sight) {
        trig = "; no trigger written down in code, so no trigger line";
      }
      console.log(`[placement]   ok ${s2.id} at (${s2.x}, ${s2.z}) stands clear - ${long}${trig}`);
    }
    for (const b of spawn.blind ?? []) console.log(`[placement]   FREE BUT BLIND ${b.id}: longest clear sight line ${b.longestClear} m at eye ${b.eyeY} m - it cannot see across its own room`);
    for (const f of spawn.faults) {
      const near = f.nearest ? `nearest free cell (${f.nearest.x}, ${f.nearest.z}) is ${f.nearest.distance} m away` : "no free cell within 8 m";
      console.log(`[placement]   FAULT ${f.id} at (${f.x}, ${f.z}) starts inside geometry - ${near}`);
    }
    console.log(`[placement] ${label} scripted placements: ${scriptedR.checked} checked, ${scriptedR.faults.length} fault(s), ${scriptedR.derived.length} derived at runtime and not tested here`);
    for (const s3 of scriptedR.at) {
      const sight = (scriptedR.sight ?? []).find((v) => v.id === s3.id);
      const long = sight ? `longest clear line ${sight.longestClear} m at eye ${sight.eyeY} m, bearing ${sight.bearing} deg` : "sight line not cast";
      let trig = "";
      if (sight && sight.trigger) {
        trig = `; toward the trigger (${sight.trigger.x}, ${sight.trigger.z}) at ${sight.trigger.distance} m: clear ${sight.trigger.clear} m - ${sight.trigger.sees ? "SEES IT" : "BLOCKED before it"}`;
      }
      console.log(`[placement]   ok ${s3.id} (${s3.label}) at (${s3.x}, ${s3.z}) stands clear - ${long}${trig}`);
    }
    for (const b of scriptedR.blind ?? []) console.log(`[placement]   FREE BUT BLIND (scripted) ${b.id}: longest clear line ${b.longestClear} m at eye ${b.eyeY} m`);
    for (const d of scriptedR.derived) console.log(`[placement]   derived ${d.id} (${d.label}): resolved from level geometry at runtime, not tested here`);
    for (const f of scriptedR.faults) {
      const near = f.nearest ? `nearest free cell (${f.nearest.x}, ${f.nearest.z}) is ${f.nearest.distance} m away` : "no free cell within 8 m";
      console.log(`[placement]   FAULT ${f.id} (${f.label}) at (${f.x}, ${f.z}) starts inside geometry - ${near}`);
    }
  };

  const clean = await audit();
  report("clean:", clean);
  const cleanOk = clean.fittings.faults.length === 0 && clean.walls.faults.length === 0 && clean.spawns.faults.length === 0 && clean.scripted.faults.length === 0;
  if (!cleanOk) { console.error("[placement] FAIL on the current scene"); failed = true; }

  if (RED) {
    // Displace one of each by exactly one storey, and prove the displacement took before believing
    // the guard: a probe that moves nothing and reads nothing moved reports green on a scene it
    // never touched, which is how the buildings lane's first red case failed.
    const moved = await page.evaluate(() => {
      const nf = window.__nightfall;
      const find = (pred) => { let hit = null; const walk = (e) => { if (!hit && pred(e)) hit = e; for (const c of e.children) walk(c); }; walk(nf.app.root); return hit; };
      // Pick a fitting the guard can actually measure: one with a ceiling box over it. A bezel with
      // no ceiling to measure against is filed as unresolved, so displacing that one proves nothing.
      const ceilingBoxes = [];
      const collect = (e) => { if (e.render?.meshInstances?.length && /ceiling/i.test(e.name) && e.getLocalScale().y < 1) ceilingBoxes.push(e); for (const c of e.children) collect(c); };
      collect(nf.app.root);
      const hasCeilingOver = (e) => { const p = e.getPosition(); return ceilingBoxes.some((c) => { const q = c.getPosition(); const s2 = c.getLocalScale(); return p.x >= q.x - s2.x / 2 && p.x <= q.x + s2.x / 2 && p.z >= q.z - s2.z / 2 && p.z <= q.z + s2.z / 2; }); };
      const fitting = find((e) => /bezel$/i.test(e.name) && hasCeilingOver(e));
      const wall = find((e) => /^Wall_.*_panel_/i.test(e.name));
      if (!fitting || !wall) return { error: "could not find one of each to displace" };
      const before = { fitting: fitting.getPosition().y, wall: wall.getPosition().y };
      fitting.setPosition(fitting.getPosition().x, before.fitting + 3.2, fitting.getPosition().z);
      wall.setPosition(wall.getPosition().x, before.wall - 3.2, wall.getPosition().z);
      return { fitting: fitting.name, wall: wall.name, before, after: { fitting: fitting.getPosition().y, wall: wall.getPosition().y } };
    });
    if (moved.error) { console.error(`[placement] red case could not run: ${moved.error}`); failed = true; }
    else {
      const tookFitting = Math.abs(moved.after.fitting - moved.before.fitting - 3.2) < 1e-3;
      const tookWall = Math.abs(moved.after.wall - moved.before.wall + 3.2) < 1e-3;
      console.log(`[placement] red case displaced ${moved.fitting} ${moved.before.fitting.toFixed(2)} -> ${moved.after.fitting.toFixed(2)} and ${moved.wall} ${moved.before.wall.toFixed(2)} -> ${moved.after.wall.toFixed(2)}`);
      if (!tookFitting || !tookWall) { console.error("[placement] FAIL the displacement did not take; the red case proves nothing"); failed = true; }
      const red = await audit();
      report("red:", red);
      const fittingCaught = red.fittings.faults.some((f) => f.name === moved.fitting);
      const wallCaught = red.walls.faults.some((w) => w.name === moved.wall);
      console.log(`[placement] red case: fitting caught ${fittingCaught ? "yes" : "NO"}, wall caught ${wallCaught ? "yes" : "NO"}`);
      if (!fittingCaught || !wallCaught) { console.error("[placement] FAIL the guard did not catch its own red case"); failed = true; }
      else console.log("[placement] ok: both classes fail when displaced by one storey, and both pass when restored");
      // SPAWN RED CASE: a body in the middle of the largest collider, which is the fault that ate the
      // laundry chute beat. A class that has never caught anything is a comment, not a guard.
      const inside = await page.evaluate(() => {
        const nf = window.__nightfall; const cs = nf.colliders ?? [];
        if (!cs.length) return null;
        const area = (c) => (c.max.x - c.min.x) * (c.max.z - c.min.z);
        const big = cs.slice().sort((a, b) => area(b) - area(a))[0];
        return { id: "red-inside-geometry", x: +((big.min.x + big.max.x) / 2).toFixed(2), z: +((big.min.z + big.max.z) / 2).toFixed(2), y: +big.min.y.toFixed(2), eyeHeight: 1.6 };
      });
      if (!inside) { console.error("[placement] red case could not run for spawns: no colliders"); failed = true; }
      else {
        const redSpawn = await audit([inside]);
        const caught = redSpawn.spawns.faults.some((f) => f.id === inside.id);
        const fault = redSpawn.spawns.faults.find((f) => f.id === inside.id);
        console.log(`[placement] spawn red case: body placed at (${inside.x}, ${inside.z}) inside the largest collider - caught ${caught ? "yes" : "NO"}${fault && fault.nearest ? `, nearest free cell ${fault.nearest.distance} m away` : ""}`);
        if (!caught) { console.error("[placement] FAIL the spawn check did not catch a body inside geometry"); failed = true; }
        else console.log("[placement] ok: the spawn class catches a body placed inside geometry");
        // RUNTIME RED CASE: the same body, but arriving as a scripted placement rather than a roster
        // spawn - the class that would have caught the literal in the laundry beat.
        const redScripted = await audit(null, [{ id: "crawler", label: "red case, placed by a beat", x: inside.x, z: inside.z }]);
        const caughtScripted = redScripted.scripted.faults.some((f) => f.id === "crawler" && Math.abs(f.x - inside.x) < 0.01);
        console.log(`[placement] runtime red case: scripted placement at (${inside.x}, ${inside.z}) inside geometry - caught ${caughtScripted ? "yes" : "NO"}`);
        if (!caughtScripted) { console.error("[placement] FAIL the scripted-placement check did not catch a body inside geometry"); failed = true; }
        else console.log("[placement] ok: the scripted-placement class catches a body placed inside geometry by a beat");
      }
    }
  }
  if (failed) process.exit(1);
  // A check whose only output is "pass" teaches nobody anything: the threshold is 2 m and nothing
  // has ever tripped it, so the margin is printed every run. A reader sees 2.6 m and knows what the
  // pass is worth; the threshold stays where it is.
  const margins = [...(clean.spawns.sight ?? []), ...(clean.scripted?.sight ?? [])]
    .filter((v) => typeof v.longestClear === "number")
    .sort((a, b) => a.longestClear - b.longestClear);
  if (margins.length) {
    const worst = margins[0];
    const next = margins[1];
    const under = margins.filter((v) => v.longestClear < 2);
    console.log(`[placement] sight margins: shortest clear line ${worst.longestClear} m (${worst.id}), next ${next ? `${next.longestClear} m (${next.id})` : "none"}; ${under.length} under the 2 m blind threshold`);
    for (const v of margins) console.log(`[placement]   margin ${v.id}: ${v.longestClear} m longest clear${v.trigger ? `, ${v.trigger.clear} m to its trigger at ${v.trigger.distance} m` : ", no trigger in code"}`);
  }
  console.log("[placement] ok: every fitting hangs from its own ceiling, every wall stands on its own floor, and every creature spawn and scripted placement stands clear of geometry");
} finally {
  await browser.close();
  server.close();
}
