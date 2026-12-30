/**
 * Functional guard: things a merged batch can silently break.
 *
 * A merged batch cannot be un-merged. So the two faults this class produces are both silent in a
 * still frame and both fatal in play: an object the game disables later stays on screen, and an
 * object the player has to open or collect is drawn by a batch the game no longer controls. Neither
 * shows up in a draw-call count, a render diff or any geometry guard. They show up when somebody
 * opens a door.
 *
 * Two checks, both against the running game:
 *
 *  1. EXCLUSION - every entity whose name says it must move at runtime (door, gate, leaf, shutter,
 *     hatch, pickup, player, companion, torch, story, checkpoint, linen, and every creature family)
 *     must carry no batch group. This is the invariant the batching pass is supposed to hold, read
 *     directly from the mesh instances rather than trusted from the pass's own log.
 *  2. THE DOOR - the linen door is driven the way the game drives it: the player stands in range,
 *     the interaction system arms its prompt, and the interact control is pressed. The door must go
 *     from enabled at its place in the room to disabled and parked at (0, -40, 0), which is what
 *     openLinenDoor() does and what "the door opened" means in this build.
 *
 * The harness renders at about 0.4 fps, so wall-clock waits move nothing: the simulation is advanced
 * with __nightfall.step() instead. Waiting in milliseconds on this box reads exactly like a broken
 * door, which is the mistake this guard was written after making.
 *
 * Usage: node scripts/functional-guard.mjs
 * Exit: 0 pass, 1 fault, 3 missing harness build (no verdict).
 */
import puppeteer from "puppeteer-core";
import { launchGuarded } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";

const DIR = path.resolve("dist-harness");
if (!existsSync(path.join(DIR, "index.html"))) {
  console.error(`MISSING: ${DIR}/index.html is not there - run npm run build:harness first.`);
  console.error("[functional] MISSING input, no verdict. This is not a pass and not a fault.");
  process.exit(3);
}
const PORT = 4283;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent((req.url ?? "/").split("?")[0]);
  const file = path.join(DIR, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); }
});
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
let failed = false;
try {
  const t0 = Date.now();
  const stamp = (label) => console.log(`[functional] ${label}: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  await page.goto(`http://127.0.0.1:${PORT}/?fg=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  stamp("page loaded");
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 180000, polling: 500 });
  stamp("player present");
  await page.waitForFunction("window.__nightfall.monsters && window.__nightfall.monsters.status.length > 0", { timeout: 180000, polling: 500 });
  stamp("monsters present");
  // The first click can be swallowed - by the loading screen or by the tap-to-start overlay - and a
  // game that never started reads downstream as a door whose prompt never arms. So click until the
  // game answers: the player entity is already there, the check is that the interaction system runs.
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    await page.mouse.click(240, 135);
    await new Promise((r) => setTimeout(r, 1200));
    const started = await page.evaluate(() => {
      const nf = window.__nightfall;
      const before = nf.player.getPosition().z;
      nf.step(1 / 60, 5);
      return { frame: nf.render?.frameIndex ?? null, z: +nf.player.getPosition().z.toFixed(2), moved: Math.abs(nf.player.getPosition().z - before) > 1e-6 };
    });
    if (attempt === 1 || started.frame !== null) console.log(`[functional] start attempt ${attempt}: frameIndex ${started.frame}`);
    if (started.frame !== null && started.frame > 0) break;
  }

  const exclusion = await page.evaluate(() => {
    const nf = window.__nightfall;
    // Names that must move at runtime. Panel, Vent, Decal and Glass are deliberately NOT here:
    // static architecture carries those words too, and the batching lane's own check had 50 false
    // positives from exactly that. This list is things the game enables, disables or moves.
    const MUST_MOVE = /door|gate|leaf|shutter|hatch|pickup|player|companion|torch|story|checkpoint|linen|creature|monster|stalker|patient|nurse|warden|crawler|zombie|presence|yassin/i;
    const bad = []; let scanned = 0;
    const walk = (e) => {
      const insts = e.render?.meshInstances ?? [];
      if (insts.length && MUST_MOVE.test(e.name)) {
        scanned += 1;
        const batched = insts.filter((m) => typeof m.batchGroupId === "number" && m.batchGroupId !== -1).length;
        if (batched) bad.push({ name: e.name, batched, of: insts.length });
      }
      for (const c of e.children) walk(c);
    };
    walk(nf.app.root);
    return { scanned, bad };
  });
  console.log(`[functional] exclusion: ${exclusion.scanned} entities that must move at runtime, ${exclusion.bad.length} carrying a batch group`);
  for (const b of exclusion.bad) console.log(`[functional]   FAULT ${b.name}: ${b.batched} of ${b.of} mesh instance(s) batched - a merged batch cannot be un-merged`);
  if (exclusion.bad.length) failed = true;

  const door = await page.evaluate(() => {
    const nf = window.__nightfall;
    const doorEntity = nf.linenDoor?.entity ?? nf.linenDoor;
    if (!doorEntity) return { error: "no linenDoor entity on the harness handle" };
    const d = doorEntity.getPosition();
    const prompt = document.querySelector("#interaction-prompt");
    const btn = document.querySelector("#interact-action");
    const tries = [];
    let armed = false;
    for (const [dx, dz] of [[0.9, 0.9], [0, 1.2], [0, -1.2], [1.2, 0], [-1.2, 0], [-0.9, -0.9]]) {
      nf.player.setPosition(d.x + dx, d.y, d.z + dz);
      nf.step(1 / 60, 20);
      const shown = prompt && !prompt.hidden && (prompt.textContent ?? "").trim().length > 0;
      tries.push({ dx, dz, promptShown: !!shown, text: shown ? (prompt.textContent ?? "").trim().slice(0, 40) : null });
      if (shown) { armed = true; break; }
    }
    const before = { enabled: doorEntity.enabled, x: +doorEntity.getPosition().x.toFixed(2), y: +doorEntity.getPosition().y.toFixed(2), z: +doorEntity.getPosition().z.toFixed(2) };
    if (!armed) return { tries, before, opened: false, why: "the prompt never armed at any of six standable offsets" };
    if (btn) btn.click(); else window.dispatchEvent(new KeyboardEvent("keydown", { key: "e", code: "KeyE", keyCode: 69, bubbles: true }));
    nf.step(1 / 60, 40);
    const after = { enabled: doorEntity.enabled, x: +doorEntity.getPosition().x.toFixed(2), y: +doorEntity.getPosition().y.toFixed(2), z: +doorEntity.getPosition().z.toFixed(2) };
    return { tries, before, after, opened: before.enabled === true && after.enabled === false && after.y < -20 };
  });
  if (door.error) { console.error(`[functional] door: ${door.error}`); failed = true; }
  else {
    const promptLine = door.tries.find((t) => t.promptShown);
    console.log(`[functional] door: prompt ${promptLine ? `armed at (${promptLine.dx}, ${promptLine.dz}) - "${promptLine.text}"` : "never armed"}`);
    if (door.before) console.log(`[functional] door: before enabled=${door.before.enabled} at (${door.before.x}, ${door.before.y}, ${door.before.z})`);
    if (door.after) console.log(`[functional] door: after  enabled=${door.after.enabled} at (${door.after.x}, ${door.after.y}, ${door.after.z})`);
    if (!door.opened) { console.error(`[functional] FAIL the door did not open${door.why ? `: ${door.why}` : ""}`); failed = true; }
    else console.log("[functional] ok: the door opens when the interaction is driven from the player's position");
  }
  if (failed) process.exit(1);
  console.log("[functional] ok: nothing that must move is batched, and the door still opens");
} finally {
  await browser.close();
  server.close();
}
