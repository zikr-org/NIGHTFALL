/**
 * Reservation guard: no creature may take a step that puts it inside another live creature.
 *
 * MonsterDirector holds a body at the boundary of another body's footprint - a reservation, not
 * physics. The lane that wrote it proved it with a probe on its own tree: closest approach 0.04 m
 * without, 1.12 m with, against a requirement of 1.11 m. But nothing in this repository's gate set
 * exercised that path, so the proof lived in a message and the next change to movement could break
 * it in silence.
 *
 * The drive is the lane's own recipe, not a guess: both creatures in the corridor on one line, the
 * crawler 3 m behind the zombie, the player 6 m beyond him, both creatures released from whatever
 * hold their beat puts on them, and then `advance()` called directly once per frame - the crawler
 * at the zombie's CURRENT position at 2.2 m/s, the zombie walking away at 0.8 m/s. The state
 * machine is not used: `present` only walks an authored route, and `hunt`/`retreat` are gated on
 * the player, the leash and the territory, so a creature driven by state alone stands still and
 * proves nothing. Three earlier attempts here died that way.
 *
 * IT FAILS FOUR WAYS, and the last two are the ones that matter:
 *   1. closest approach below the requirement the director itself computed;
 *   2. the pair never reached the boundary, so the ten seconds proved nothing;
 *   3. the reservation never fired - zero refused steps;
 *   4. the requirement came out of range, i.e. the footprints are not the numbers the meshes give.
 *
 * (4) exists because `footprintOf` caches its sample the first time it is asked, at whatever pose
 * the creature happened to be in, so the same pair can be told 1.12 m in one run and 1.30 in the
 * next. Until that cache is fixed the gate asserts against the range the raw measurements allow -
 * the sum of the two raw half-extents at the bottom, the sum of the two capped ones at the top -
 * and prints which pair of numbers it actually got. When the cache fix lands the range collapses to
 * a point and this tightens with it.
 *
 * Exit: 0 pass, 1 fault, 3 missing harness build (no verdict).
 */
import puppeteer from "puppeteer-core";
import { launchGuarded } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";

const DIR = path.resolve("dist-harness");
const PORT = Number(process.env.RESERVATION_PORT ?? 4295);
const FRAMES = 600; // ten seconds at 60 Hz, the lane's run
const RAW_CRAWLER = 0.53; // measured half-extents, the numbers in the todo
const RAW_ZOMBIE = 0.59;
const CAP = 0.71; // the director's own cap: the warden's coat, the widest measured half-extent

if (!existsSync(path.join(DIR, "index.html"))) {
  console.error(`MISSING: ${DIR}/index.html is not there - run npm run build:harness first.`);
  console.error("[reservation] MISSING input, no verdict. This is not a pass and not a fault.");
  process.exit(3);
}
const stamp = (() => { try { return readFileSync(path.join(DIR, "HEAD.txt"), "utf8").trim(); } catch { return "(unstamped)"; } })();
console.log(`[reservation] harness ${stamp}`);

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent((req.url ?? "/").split("?")[0]);
  const file = path.join(DIR, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); }
});
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));

const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
let verdict = "unknown";
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  const refused = [];
  const footprints = [];
  page.on("console", (m) => {
    const t = m.text();
    if (/step refused/i.test(t)) refused.push(t);
    if (/footprint .* for reservation/i.test(t)) footprints.push(t);
  });
  await page.goto(`http://127.0.0.1:${PORT}/?rg=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 180000, polling: 500 });
  await page.waitForFunction("window.__nightfall.monsters && window.__nightfall.monsters.status.length > 0", { timeout: 180000, polling: 500 });
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    await page.mouse.click(240, 135);
    await new Promise((r) => setTimeout(r, 900));
    const frame = await page.evaluate(() => { const nf = window.__nightfall; nf.step(1 / 60, 4); return nf.render?.frameIndex ?? -1; });
    if (frame > 0) { console.log(`[reservation] game started on click ${attempt} (frameIndex ${frame})`); break; }
  }

  const run = await page.evaluate(({ FRAMES }) => {
    const nf = window.__nightfall;
    const m = nf.monsters;
    const pc = nf.pc;
    const crawler = m.entityFor("crawler");
    const zombie = m.entityFor("zombie");
    if (!crawler || !zombie) return { error: "crawler or zombie entity missing" };
    const rc = m.runtime.find((r) => r.definition.id === "crawler");
    const rz = m.runtime.find((r) => r.definition.id === "zombie");
    if (!rc || !rz) return { error: "runtime entry missing" };

    // PLACEMENT: one line in the corridor, 3 m apart, player 6 m beyond the zombie. Both enabled,
    // both awake, both released - a held creature does not move, and that alone is a still frame.
    nf.player.setPosition(0, 0.9, -12);
    crawler.enabled = true;
    zombie.enabled = true;
    crawler.setPosition(0, 0, -21);
    zombie.setPosition(0, 0, -18);
    m.wake("crawler");
    m.wake("zombie");
    m.release("crawler");
    m.release("zombie");
    // Count refusals for this run only: the director keeps its own running tally and only logs the
    // first three of them.
    rc.holdLogs = 0;
    rz.holdLogs = 0;

    // The requirement is the director's own, read through its own function, not recomputed here.
    const fpCrawler = m.footprintOf(rc);
    const fpZombie = m.footprintOf(rz);
    const need = fpCrawler + fpZombie;

    const away = new pc.Vec3(0, 0, -12);
    let minSep = Infinity;
    let minAt = 0;
    const trace = [];
    for (let i = 0; i < FRAMES; i += 1) {
      // The lane's drive, verbatim: the crawler at the zombie's CURRENT position, fast; the zombie
      // walking away from her, slow.
      m.advance(rc, zombie.getPosition().clone(), 2.2, 1 / 60);
      m.advance(rz, away.clone(), 0.8, 1 / 60);
      nf.step(1 / 60, 2);
      const a = crawler.getPosition();
      const b = zombie.getPosition();
      const sep = Math.hypot(a.x - b.x, a.z - b.z);
      if (sep < minSep) { minSep = sep; minAt = i / 60; }
      if (i % 60 === 0) trace.push(`${(i / 60).toFixed(0)}s sep ${sep.toFixed(3)} her z ${a.z.toFixed(2)} his z ${b.z.toFixed(2)}`);
    }
    const a = crawler.getPosition();
    const b = zombie.getPosition();
    return {
      fpCrawler: +fpCrawler.toFixed(3),
      fpZombie: +fpZombie.toFixed(3),
      need: +need.toFixed(3),
      minSep: +minSep.toFixed(3),
      minAt: +minAt.toFixed(1),
      finalSep: +Math.hypot(a.x - b.x, a.z - b.z).toFixed(3),
      refusals: rc.holdLogs ?? 0,
      zombieRefusals: rz.holdLogs ?? 0,
      trace
    };
  }, { FRAMES });

  if (run.error) {
    console.error(`[reservation] FAIL ${run.error}`);
    verdict = "fault";
  } else {
    const low = RAW_CRAWLER + RAW_ZOMBIE;
    const high = CAP + CAP;
    const problems = [];
    if (!Number.isFinite(run.need) || run.need <= 0) problems.push(`no requirement was computed (${run.need}) - the footprints never resolved, so nothing was reserved`);
    if (run.need < low - 1e-6 || run.need > high + 1e-6) problems.push(`requirement ${run.need} m is outside the range the meshes allow (${low.toFixed(2)} raw to ${high.toFixed(2)} capped)`);
    if (run.minSep < run.need - 0.005) problems.push(`closest approach ${run.minSep} m is inside the requirement ${run.need} m - a step went through`);
    if (run.minSep > run.need + 0.30) problems.push(`closest approach ${run.minSep} m never reached the requirement ${run.need} m - the ten seconds did not exercise the boundary`);
    if (run.refusals < 1) problems.push("the reservation never fired: zero refused steps, so this run proves nothing");
    console.log(`[reservation] footprints crawler ${run.fpCrawler} m, zombie ${run.fpZombie} m, requirement ${run.need} m`);
    console.log(`[reservation] closest approach ${run.minSep} m at ${run.minAt} s, final ${run.finalSep} m, refused steps ${run.refusals} (zombie ${run.zombieRefusals})`);
    for (const line of run.trace) console.log(`[reservation]   ${line}`);
    for (const line of refused.slice(0, 6)) console.log(`[reservation]   log: ${line}`);
    if (footprints.length === 0) console.log("[reservation] note: the director printed no footprint lines (they are logged once per creature per page)");
    if (problems.length > 0) {
      for (const p of problems) console.error(`[reservation] FAIL ${p}`);
      verdict = "fault";
    } else {
      console.log(`[reservation] PASS closest approach ${run.minSep} m against a ${run.need} m requirement, ${run.refusals} refused step(s)`);
      verdict = "pass";
    }
  }
} finally {
  await browser.close();
  server.close();
}
process.exit(verdict === "pass" ? 0 : 1);
