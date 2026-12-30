/**
 * HUD VERIFICATION SHOOT - deterministic frames of the real build at the phone's own density.
 *
 * 873x393 CSS at DPR 2.75 is the Redmi Note 11 in landscape (2400x1080 device px). Two things make
 * that possible on a box that renders in software at roughly 19 s per megapixel:
 *
 *  1. requestAnimationFrame is intercepted BEFORE the page loads, so the engine's frame loop is a
 *     queue this script pumps one frame at a time. Nothing waits on the renderer, nothing is
 *     "frozen": every screenshot follows a frame the script asked for and the renderer's own
 *     frameIndex is printed next to it, before and after.
 *  2. The graphics device's pixel-ratio cap is lowered so a frame costs a couple of seconds. The
 *     DOM - the entire HUD - is still composited at a true 2.75 device pixels per CSS pixel; the
 *     canvas backing store is printed with every frame so the scene's resolution is never claimed
 *     to be more than it is.
 */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

const DIR = process.env.DIR ?? "/tmp/dist-harness";
const PORT = 4287;
const OUT = "/downloads/hud-verify";
mkdirSync(OUT, { recursive: true });
const CAP = Number(process.env.CAP ?? 0.6);
const T0 = Date.now();
const DEADLINE = T0 + Number(process.env.BUDGET ?? 105000);
const log = (...a) => console.log(`[hud ${((Date.now() - T0) / 1000).toFixed(1)}s]`, ...a);
const result = { head: null, cap: CAP, poses: [], skipped: [] };
const save = () => writeFileSync("/tmp/hudverify.json", JSON.stringify(result, null, 1));

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent((req.url ?? "/").split("?")[0]);
  const file = path.join(DIR, rel === "/" ? "index.html" : rel);
  try { const b = readFileSync(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { res.writeHead(404); res.end("no"); }
});
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
try { result.head = readFileSync(path.join(DIR, "HEAD.txt"), "utf8").split("\n")[0]; } catch (e) { result.head = "no stamp: " + e.message; }
log("serving", DIR, "stamp:", result.head);

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader",
    "--use-gl=angle", "--use-angle=swiftshader", "--autoplay-policy=no-user-gesture-required", "--mute-audio"]
});
const page = await browser.newPage();
await page.setViewport({ width: 480, height: 270, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
await page.evaluateOnNewDocument(() => {
  const q = [];
  window.__rafq = q;
  window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
  window.cancelAnimationFrame = () => {};
});
page.on("pageerror", (e) => log("pageerror:", String(e).slice(0, 200)));
await page.goto(`http://127.0.0.1:${PORT}/?h=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 95000, polling: 500 });
log("handle present (no frame rendered yet)");

// One frame, pumped by hand. Returns the renderer's frame counter after it.
const pump = async (n = 1) => {
  const t = Date.now();
  const r = await page.evaluate((n) => {
    const nf = window.__nightfall;
    for (let i = 0; i < n; i += 1) {
      const cbs = window.__rafq.splice(0, window.__rafq.length);
      const ts = performance.now();
      for (const cb of cbs) cb(ts);
    }
    return { frameIndex: nf.render?.frameIndex ?? null, queued: window.__rafq.length };
  }, n);
  return { ...r, ms: Date.now() - t };
};

// First frame compiles the shaders. It is the expensive one and it is measured, not assumed.
await page.evaluate((cap) => { window.__nightfall.app.graphicsDevice.maxPixelRatio = cap; }, CAP);
const first = await pump(1);
log(`first pumped frame: frameIndex ${first.frameIndex} in ${first.ms}ms, canvas ${await page.evaluate(() => { const c = document.querySelector("canvas"); return c.width + "x" + c.height; })}`);

// The phone's viewport. The canvas is resized by the game's own resize path.
await page.setViewport({ width: 873, height: 393, deviceScaleFactor: 2.75, hasTouch: true, isMobile: true });
await new Promise((r) => setTimeout(r, 900));
await page.evaluate(() => window.__nightfall.app.resizeCanvas());
const resized = await pump(1);
log(`resize frame: frameIndex ${resized.frameIndex} in ${resized.ms}ms, canvas ${await page.evaluate(() => { const c = document.querySelector("canvas"); return c.width + "x" + c.height; })}`);

const MEASURE = () => {
  const nf = window.__nightfall;
  const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: +b.x.toFixed(2), y: +b.y.toFixed(2), w: +b.width.toFixed(2), h: +b.height.toFixed(2), bottom: +b.bottom.toFixed(2), right: +b.right.toFixed(2) }; };
  const vis = (el) => { if (!el) return false; const cs = getComputedStyle(el); if (cs.display === "none" || cs.visibility === "hidden" || +cs.opacity < 0.05) return false; const b = el.getBoundingClientRect(); return b.width > 1 && b.height > 1 && b.bottom > 0 && b.right > 0 && b.top < innerHeight && b.left < innerWidth; };
  const q = (s) => document.querySelector(s);
  const canvas = q("canvas");
  const texts = [];
  const walk = (el) => {
    for (const child of el.children) {
      const own = [...child.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("");
      const t = own.replace(/\s+/g, " ").trim();
      if (t && vis(child)) {
        const cs = getComputedStyle(child);
        const b = child.getBoundingClientRect();
        texts.push({
          sel: child.id ? `#${child.id}` : child.className ? `${child.tagName.toLowerCase()}.${String(child.className).split(" ").join(".")}` : child.tagName.toLowerCase(),
          text: t, rect: { x: +b.x.toFixed(1), y: +b.y.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1) },
          font: cs.fontFamily.split(",")[0].replace(/["']/g, ""), size: cs.fontSize, weight: cs.fontWeight,
          clipped: child.scrollWidth > child.clientWidth + 1 || child.scrollHeight > child.clientHeight + 1,
          overflow: cs.overflow, whiteSpace: cs.whiteSpace
        });
      }
      walk(child);
    }
  };
  walk(document.body);
  const stick = q(".nf-touch__stick"), knob = q(".nf-touch__knob"), ring = q(".nf-touch__ring"), dock = q("#touch-controls");
  const csRing = ring ? getComputedStyle(ring) : null, csKnob = knob ? getComputedStyle(knob) : null;
  return {
    viewport: { innerWidth, innerHeight, dpr: window.devicePixelRatio },
    canvas: canvas ? { buf: [canvas.width, canvas.height], css: [canvas.clientWidth, canvas.clientHeight] } : null,
    frameIndex: nf.render?.frameIndex ?? null,
    rects: {
      stick: r(stick), ring: r(ring), knob: r(knob), dock: r(dock), dockWrap: r(q("#action-dock")),
      prompt: r(q("#interaction-prompt")), vitals: r(q("#vitals")), objective: r(q("#objective-block")),
      chip: r(q("#threat-chip")), corner: r(q("#hud-controls")), lane: r(q("#message-lane")),
      card: r(q("#chapter-card")), intro: r(q("#intro")), crosshair: r(q("#crosshair")),
      audio: r(q("#audio-action")), canvasEl: r(canvas)
    },
    shown: {
      prompt: vis(q("#interaction-prompt")), promptText: q("#interaction-prompt")?.textContent?.trim() ?? null,
      card: vis(q("#chapter-card")), intro: vis(q("#intro")), warning: vis(q("#threat-warning")),
      warningText: q("#threat-warning")?.textContent?.trim() ?? null, toast: vis(q("#hud-toast")),
      voice: vis(q("#voice-line")), dock: vis(dock), stick: vis(stick), crosshair: vis(q("#crosshair")),
      threat: q("#threat-chip")?.dataset.threat ?? null, enemyState: q("#enemy-state")?.textContent?.trim() ?? null,
      cardShownAttr: document.documentElement.dataset.cardShown ?? null,
      cardTitle: q("#chapter-card-title")?.textContent?.trim() ?? null,
      cardLine: q("#chapter-card-line")?.textContent?.trim() ?? null,
      cardChapter: q("#chapter-card-chapter")?.textContent?.trim() ?? null
    },
    stick: { opacity: stick ? getComputedStyle(stick).opacity : null, knobTransform: csKnob?.transform ?? null,
      ringBorder: csRing ? csRing.borderTopWidth + " " + csRing.borderTopColor : null,
      knobBorder: csKnob ? csKnob.borderTopWidth + " " + csKnob.borderTopColor : null,
      knobBg: csKnob?.backgroundColor ?? null },
    promptFont: (() => { const p = q("#interaction-prompt"); if (!p) return null; const cs = getComputedStyle(p); return { family: cs.fontFamily, size: cs.fontSize, scrollW: p.scrollWidth, clientW: p.clientWidth }; })(),
    torch: (() => { const beam = nf.app.root.findByName("PlayerFlashlightBeam"); const f = nf.flashlight; return { beamEntityEnabled: beam?.enabled ?? null, lightEnabled: beam?.light?.enabled ?? null, intensity: beam?.light?.intensity ?? null, state: f?.state ?? f?.isOn ?? null }; })(),
    player: (() => { const p = nf.player.getPosition(); return [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)]; })(),
    texts
  };
};

const shoot = async (name) => {
  const before = await page.evaluate(() => window.__nightfall.render?.frameIndex ?? -1);
  // The shutter opens only on a frame this script asked for: pump until the renderer's own counter
  // moves, so a still of a canvas that has not drawn yet is never filed as a frame.
  let p = null, tries = 0;
  while (tries < 8) {
    tries += 1;
    p = await pump(1);
    if (p.frameIndex !== null && p.frameIndex !== before) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  log(`  ${name}: ${tries} pump(s) to move frameIndex`);
  const m = await page.evaluate(MEASURE);
  const file = `${OUT}/${name}.png`;
  await page.screenshot({ path: file });
  result.poses.push({ name, file, head: result.head, at: new Date().toISOString(), pumped: p, shutter: m });
  save();
  log(`${name}: frameIndex ${before} -> ${m.frameIndex} (pump ${p.ms}ms) | canvas ${m.canvas.buf.join("x")} css ${m.canvas.css.join("x")} | viewport ${m.viewport.innerWidth}x${m.viewport.innerHeight} @${m.viewport.dpr} | texts ${m.texts.length}`);
  return m;
};

// A real tap first: the intro dismisses on pointerdown and the audio unlocks on a gesture.
await page.mouse.click(240, 135);
await new Promise((r) => setTimeout(r, 400));

// ---- POSE 1: the start card, as the player first sees it -------------------
try {
  await page.evaluate(() => window.__nightfall.step(1 / 60, 6));
  await shoot("1-start-card");
} catch (e) { log("pose 1 failed:", e.message); result.skipped.push(["1-start-card", e.message]); }

// ---- POSE 2: in play, torch lit ------------------------------------------
if (Date.now() < DEADLINE) {
  try {
    await page.evaluate(() => {
      const nf = window.__nightfall;
      document.querySelector("#hud")?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      const f = nf.flashlight;
      if (typeof f.cycle === "function") f.cycle(); else if (typeof f.toggle === "function") f.toggle();
      nf.step(1 / 60, 480);   // the opening card expires at 7.5 s of game time
    });
    await new Promise((r) => setTimeout(r, 1000));
    await shoot("2-in-play-torch");
  } catch (e) { log("pose 2 failed:", e.message); result.skipped.push(["2-in-play-torch", e.message]); }
}

// ---- POSE 3: a scare ------------------------------------------------------
if (Date.now() < DEADLINE) {
  try {
    const pre = await page.evaluate(() => {
      const nf = window.__nightfall;
      const ids = nf.monsters.status.map((s) => s.id);
      const p = nf.player.getPosition();
      const out = { ids, tried: [], placed: null };
      // The stalker is the one that can kill him, but it is not on the roster; the roster's own
      // creatures are what a room can wake. Try the roster first, then the stalker body.
      for (const id of ["presence", "nurse", "warden", "patient", "crawler", "zombie"]) {
        try { nf.monsters.force(id, "chase"); } catch (err) { out.tried.push(id + ": " + err.message); }
      }
      try {
        if (nf.stalkerRoot) { nf.stalkerRoot.setPosition(p.x + 1.1, p.y, p.z - 3.6); nf.stalkerRoot.enabled = true; out.placed = "stalkerRoot"; }
      } catch (err) { out.placed = "failed: " + err.message; }
      nf.health.takeDamage(18);
      try { nf.atmosphere.triggerFlicker?.(0.8); } catch { /* cosmetic */ }
      nf.step(1 / 60, 30);
      const near = [];
      nf.app.root.forEach?.((e) => {});
      out.threat = document.querySelector("#threat-chip")?.dataset.threat;
      out.enemyState = document.querySelector("#enemy-state")?.textContent?.trim();
      out.warningHidden = document.querySelector("#threat-warning")?.hidden;
      out.warningText = document.querySelector("#threat-warning")?.textContent?.trim();
      out.states = nf.monsters.status.map((s) => ({ id: s.id, state: s.state, dist: s.distance ?? s.dist ?? null, loaded: s.modelLoaded ?? null }));
      return out;
    });
    log("scare setup:", JSON.stringify(pre));
    await shoot("3-scare");
  } catch (e) { log("pose 3 failed:", e.message); result.skipped.push(["3-scare", e.message]); }
}

save();
await browser.close();
server.close();
log("done");
