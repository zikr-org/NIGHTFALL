/**
 * Walk the route and say, beat by beat, what the player would have got.
 *
 *   node scripts/route-audit.mjs dir:/built-dir [passes]
 *
 * Drives the game's own interaction path for every pickup in the level: move the player into
 * range, aim the camera at it (the target is found from the camera's forward vector, so range
 * alone finds nothing), raise the same flag the interact key raises, and call the interaction
 * system's own update() before a frame can move the camera back.
 *
 * Each beat is judged on what the player gets, not on a flag: the objective line, the step list,
 * the story note's title and body, the undercroft status line, the inventory text, the circuit
 * and gate state, and the escape. A beat that changes none of those is reported as a miss, and a
 * beat that changes one says which one.
 *
 * Several passes are run because the route has an order: the switches power the gate, the fuse
 * and the generator power the exit, and the exit will not open on the first pass. The audit says
 * how many passes it took to reach the exit rather than pretending one walk is the game.
 */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const dir = process.argv[2].slice(4);
const passes = Number(process.argv[3] || 3);
// Variants, because there are two endings and one of them is only reachable by a player who never
// opened the linen store. --skip takes ids; --choice takes hold or alone.
const skipArg = process.argv.includes("--skip") ? process.argv[process.argv.indexOf("--skip") + 1].split(",") : [];
const choiceArg = process.argv.includes("--choice") ? process.argv[process.argv.indexOf("--choice") + 1] : "hold";
// --walk moves the player across the floor in steps instead of placing it at each beat. A trigger
// volume can be stepped over by a driver that teleports, so a beat that only arms on the way past
// is invisible to the teleporting route and visible to this one.
const walkArg = process.argv.includes("--walk");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".webp": "image/webp" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent(req.url.split("?")[0]);
  const file = path.join(dir, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { res.writeHead(404); res.end("no"); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
const page = await browser.newPage();
// The rasteriser is this rig's clock, not the game's, so the audit reads state at a small size.
await page.setViewport({ width: 64, height: 96, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "domcontentloaded", timeout: 40000 });
for (let i = 0; i < 60; i++) {
  const ok = await page.evaluate(() => Boolean(window.__nightfall?.app?.__shellReady)).catch(() => false);
  if (ok) break;
  await new Promise((r) => setTimeout(r, 1000));
}

const snapshot = () => page.evaluate(() => {
  const nf = window.__nightfall;
  const text = (sel) => document.querySelector(sel)?.textContent?.trim() ?? "";
  nf.inventory?.refresh?.();
  return {
    objective: text("#objective"),
    steps: text("#objective-progress"),
    note: `${text("#story-note-title")}|${text("#story-note-body")}`.slice(0, 90),
    undercroft: text("#undercroft-status"),
    inventory: text("#inventory-items").replace(/\s+/g, " ").slice(0, 70),
    power: Boolean(nf.securityPuzzle?.powerRestored),
    gate: Boolean(nf.securityPuzzle?.doorOpen),
    escaped: Boolean(nf.objectives?.isComplete),
    // The refusal channel. The exit does not fail silently: it puts one of three lines here, one
    // per reason it will not open, and an audit that cannot read this calls a refusal "nothing".
    warning: text("#threat-warning"),
    hiding: Boolean(nf.hiding?.isHidden),
    // The call's own state, read off the panel's face rather than a flag: lit means the material
    // is at full emissive, dead means it is at zero. That is the thing the player sees.
    // A checkpoint's only effect is a save, so the save is what to read. The key and the id it
    // holds come from CheckpointSystem; a checkpoint that writes nothing is a dead beat.
    checkpoint: (() => {
      try {
        const raw = window.localStorage.getItem("nightfall.checkpoint.v1");
        if (!raw) return "";
        // The record's own field is checkpointId. Reading `.id` gave undefined and fell back to the
        // raw JSON, which looked like an observable and was not the one the system writes.
        const record = JSON.parse(raw);
        return `${record.checkpointId ?? "(none)"}@${record.savedAt ?? 0}`;
      } catch { return ""; }
    })(),
    // The shutter's own state, in the two places a player can see it: the pickup's prompt flips
    // between close and open, and the leaf's collider goes from parked (y -100) to the real
    // doorway volume. Neither was in this snapshot, which is why the shutter beat read as a MISS
    // while it was doing its job.
    shutterPrompt: (() => {
      const target = nf.interactions?.pickups?.find((p) => p.id === "garage-shutter");
      return target?.prompt ?? "";
    })(),
    shutter: (() => {
      const leaf = nf.level?.garageShutter;
      const c = nf.level?.garageShutterCollider;
      const box = c ? [c.min.x, c.min.y, c.min.z, c.max.x, c.max.y, c.max.z].map((n) => Number(n.toFixed(2))).join(",") : "?";
      return `${leaf ? (leaf.enabled ? "drawn" : "up") : "?"}|${box}`;
    })(),
    stalker: nf.stalkerAI?.currentState ?? "?",
    stalkerDistance: (() => {
      const s = nf.stalkerRoot?.getPosition();
      const p = nf.player.getPosition();
      return s ? Number(s.distance(p).toFixed(1)) : null;
    })(),
    c12Face: (() => {
      const panel = nf.app.root.findByName("CallPanel_C12");
      const material = panel?.render?.meshInstances?.[0]?.material;
      return material ? Number(material.emissiveIntensity) : null;
    })(),
    health: Math.round(nf.health?.currentHealth ?? -1),
    victoryLine: text("#victory-line"),
    victoryBody: text("#victory-body"),
    victoryVisible: document.querySelector("#victory")?.hidden === false,
    exitChoice: document.querySelector("#exit-choice")?.hidden === false,
    c12: typeof nf.c12?.isRinging === "function" ? nf.c12.isRinging() : null
  };
});

// The route in the order the game asks for it, not the order the pickups were added in. The
// circuit needs the utility key, the generator needs the gate open and the fuse, and the exit
// needs the station on - driving the list alphabetically reaches the door with the power off and
// is refused, which reads as a dead ending when it is a locked door.
const ROUTE = [
  "flashlight", "utility-key", "power-blue", "power-red", "power-green", "security-door",
  "generator-fuse", "generator-console", "linen-door", "lower-store-door", "hospital-exit"
];

const pickups = await page.evaluate(() => {
  const list = window.__nightfall?.interactions?.pickups ?? [];
  return list.map((p) => ({
    id: p.id, prompt: p.prompt,
    pos: p.entity ? [p.entity.getPosition().x, p.entity.getPosition().y, p.entity.getPosition().z] : null
  }));
});
console.log(`[route] ${pickups.length} pickup(s), ${passes} pass(es)${skipArg.length ? `, skipping ${skipArg.join(",")}` : ""}, exit choice "${choiceArg}"`);
const start = await snapshot();
console.log(`[route] at spawn: objective "${start.objective}" | power ${start.power} | gate ${start.gate}`);

// The C-12 panel is deliberately NOT pressed. The ending line says the call in C-12 stopped before
// he got out, and the story rule is that it is true whether or not the player ever touched the
// panel - so the audit leaves it alone and checks the call's own state after the escape.
const NOT_PRESSED = new Set(["c12-panel"]);
const byId = new Map(pickups.map((p) => [p.id, p]));
const ordered = [...ROUTE.map((id) => byId.get(id)).filter(Boolean), ...pickups.filter((p) => !ROUTE.includes(p.id) && !NOT_PRESSED.has(p.id))]
  .filter((p) => !skipArg.includes(p.id));
const verdicts = new Map();
let reachedExit = 0;
for (let pass = 1; pass <= passes; pass++) {
  for (const p of ordered) {
    if (!p.pos) continue;
    const before = await snapshot();
    if (walkArg) {
      // Walk to the beat rather than appear at it, in steps small enough to cross a trigger.
      for (let step = 0; step < 24; step++) {
        const done = await page.evaluate((pos) => {
          const nf = window.__nightfall;
          const p = nf.player.getPosition();
          const dx = pos[0] - p.x, dz = pos[2] - p.z;
          const d = Math.hypot(dx, dz);
          if (d < 1.4) return true;
          const k = 1.4 / d;
          nf.player.setPosition(p.x + dx * k, pos[1], p.z + dz * k);
          return false;
        }, p.pos).catch(() => true);
        if (done) break;
        await new Promise((r) => setTimeout(r, 60));
      }
    }
    // Approach from eight bearings at two heights and take the first that the game accepts. A
    // single fixed camera offset is not a player: the target is rejected when anything solid sits
    // between the camera and it, so one offset reports a beat as dead when the pickup is simply
    // approached through a wall or a ceiling from that one angle.
    const drove = await page.evaluate((pos, wanted) => {
      const nf = window.__nightfall;
      const target = new nf.pc.Vec3(pos[0], pos[1], pos[2]);
      nf.player.setPosition(pos[0], pos[1], pos[2]);
      // The exit refuses while she is more than ten metres behind, and a driver that teleports the
      // player around leaves her at the spawn. Bring her alongside so the beat is driven the way a
      // player who walked would arrive.
      if (wanted === "hospital-exit" && nf.companion?.entity) {
        nf.companion.entity.setPosition(pos[0] + 0.8, pos[1], pos[2] + 0.8);
      }
      for (const lift of [1.6, 0.9]) {
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          nf.camera.setPosition(pos[0] + Math.cos(a) * 1.2, pos[1] + lift, pos[2] + Math.sin(a) * 1.2);
          nf.camera.lookAt(target);
          // Aim only. update() with no interact pending selects the nearest target the camera
          // accepts, which is not necessarily the one being driven; the beat is only pressed when
          // the selection is this beat, so one pickup can never be credited to another.
          nf.interactions.currentPickup = null;
          nf.interactions.pendingInteraction = false;
          nf.interactions.update();
          if (nf.interactions.currentPickup?.id !== nf.interactions.pickups.find((t) => t.id === wanted)?.id) continue;
          nf.interactions.pendingInteraction = true;
          nf.interactions.update();
          return `bearing ${i} lift ${lift}`;
        }
      }
      return null;
    }, p.pos, p.id).catch((error) => { errors.push(`drive ${p.id}: ${error.message}`); return null; });
    await new Promise((r) => setTimeout(r, 220));
    const after = await snapshot();
    // The stalker's state and distance move because the player moved, not because the beat fired,
    // so they are recorded but never credited to a beat.
    const NOISE = new Set(["steps", "stalker", "stalkerDistance"]);
    const changed = Object.keys(after).filter((k) => after[k] !== before[k] && !NOISE.has(k));
    const stepsChanged = after.steps !== before.steps;
    const key = p.id;
    const record = verdicts.get(key) ?? { id: p.id, prompt: p.prompt, firedIn: [], observables: new Set() };
    if (changed.length || stepsChanged) {
      record.firedIn.push(pass);
      record.stalker = after.stalker;
      record.stalkerDistance = after.stalkerDistance;
      for (const k of changed) record.observables.add(k);
      if (stepsChanged) record.observables.add("steps");
    }
    verdicts.set(key, record);
    if (after.escaped) reachedExit = pass;
  }
  const state = await snapshot();
  console.log(`[route] after pass ${pass}: objective "${state.objective}" | power ${state.power} | gate ${state.gate} | escaped ${state.escaped}`);
  if (state.escaped) { reachedExit = pass; break; }
}

// The last thing the game asks: who goes through the door. Pressing it is the only way to know
// the escape registers at all.
let choicePressed = null;
const choiceOpen = await page.evaluate(() => document.querySelector("#exit-choice")?.hidden === false).catch(() => false);
if (choiceOpen) {
  choicePressed = await page.evaluate((CHOICE) => {
    const button = document.querySelector(CHOICE);
    if (!button) return "no button";
    button.click();
    return "pressed exit-choice-hold";
  }, choiceArg === "alone" ? "#exit-choice-alone" : "#exit-choice-hold").catch((error) => `press failed: ${error.message}`);
  await new Promise((r) => setTimeout(r, 1500));
} else {
  choicePressed = "the choice panel never opened";
}
console.log(`[route] exit choice: ${choicePressed}`);

const rows = [...verdicts.values()];
const fired = rows.filter((r) => r.firedIn.length);
const missed = rows.filter((r) => !r.firedIn.length);
for (const r of fired) {
  console.log(`  fired ${r.id.padEnd(22)} pass ${r.firedIn.join(",")} -> ${[...r.observables].join(", ")}`);
}
// A beat that changes nothing can be correct. These are stated in the output rather than left as
// misses, because "no effect at full health" is a fact and a MISS is a suspicion.
const NO_OP_REASON = {
  "power-blue": "registers only - the circuit flag moves on the third switch",
  "power-red": "registers only - the circuit flag moves on the third switch"
};
for (const r of missed) {
  const reason = NO_OP_REASON[r.id];
  console.log(`  ${reason ? "no-op" : "MISS "} ${r.id.padEnd(22)} ${reason ?? `"${r.prompt ?? ""}" changed nothing the player can see`}`);
}
const end = await snapshot();
console.log(`\n[route] ${fired.length}/${rows.length} fired, ${missed.length} changed nothing`);
console.log(`[route] escape registered: ${end.escaped}`);
console.log(`[route] final objective "${end.objective}" | undercroft "${end.undercroft}"`);
console.log(`[route] ending panel visible ${end.victoryVisible} | line "${end.victoryLine}"`);
console.log(`[route] body "${end.victoryBody ?? ""}"`);
console.log(`[route] C-12 panel face before the route: ${start.c12Face} emissive, after the escape: ${end.c12Face} (the panel was never pressed by this run)`);
console.log(`[route] health ${end.health}, hidden ${end.hiding}`);
// Where the stalker is and what he is doing, beat by beat. A creature that is dormant for the whole
// route is the finding; a creature that arms somewhere is worth knowing where.
const stalkerStates = new Map();
for (const r of rows) if (r.stalker) stalkerStates.set(r.stalker, (stalkerStates.get(r.stalker) ?? 0) + 1);
console.log(`[route] stalker states across the route: ${[...stalkerStates.entries()].map(([k, v]) => `${k} x${v}`).join(", ") || "not read"}`);
if (errors.length) console.log(`[route] page errors: ${errors.slice(0, 3).join(" | ")}`);
await browser.close(); server.close();
const unexplained = missed.filter((r) => !NO_OP_REASON[r.id]);
process.exit(unexplained.length || !end.escaped ? 1 : 0);
