/**
 * HUD SHOOT, SECOND PASS: settle instrument-vs-regression on the missing HUD blocks, light the torch
 * through the game's own entry point, and drive a real threat state before the shutter.
 *
 * Same apparatus as _hudverify.mjs: requestAnimationFrame is intercepted before the page loads, so
 * the engine's frame loop is a queue this script pumps. Every shot follows a frame it asked for.
 */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

const DIR = process.env.DIR ?? "/tmp/dist-harness";
const PORT = 4288;
const OUT = "/downloads/hud-verify";
mkdirSync(OUT, { recursive: true });
const CAP = Number(process.env.CAP ?? 0.6);
const T0 = Date.now();
const log = (...a) => console.log(`[hud2 ${((Date.now() - T0) / 1000).toFixed(1)}s]`, ...a);
const out = { head: null, cap: CAP, dom: null, torch: null, scare: null, objective: null, poses: [] };
const save = () => writeFileSync("/tmp/hudverify2.json", JSON.stringify(out, null, 1));

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2", ".svg": "image/svg+xml" };
const server = createServer((req, res) => {
  const rel = decodeURIComponent((req.url ?? "/").split("?")[0]);
  const file = path.join(DIR, rel === "/" ? "index.html" : rel);
  try { const b = readFileSync(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { res.writeHead(404); res.end("no"); }
});
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
out.head = readFileSync(path.join(DIR, "HEAD.txt"), "utf8").split("\n")[0];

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
await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 60000, polling: 250 });
const pump = async (n = 1) => {
  const t = Date.now();
  const r = await page.evaluate((n) => {
    const nf = window.__nightfall;
    for (let i = 0; i < n; i += 1) { const cbs = window.__rafq.splice(0, window.__rafq.length); const ts = performance.now(); for (const cb of cbs) cb(ts); }
    return { frameIndex: nf.render?.frameIndex ?? null, queued: window.__rafq.length };
  }, n);
  return { ...r, ms: Date.now() - t };
};
await page.evaluate((cap) => { window.__nightfall.app.graphicsDevice.maxPixelRatio = cap; }, CAP);
await pump(1);
await page.setViewport({ width: 873, height: 393, deviceScaleFactor: 2.75, hasTouch: true, isMobile: true });
await new Promise((r) => setTimeout(r, 900));
await page.evaluate(() => window.__nightfall.app.resizeCanvas());
await pump(1);
await page.mouse.click(240, 135);
log("booted at 873x393 @2.75");

// ---- WHY ARE BLOCKS MISSING: element by element, with the ancestor chain ----
out.dom = await page.evaluate(() => {
  const sels = ["#threat-chip", "#enemy-state", "#vitals", "#fear-status", "#survival-status", "#hud-controls",
    "#audio-action", "#settings-action", "#pause-action", "#action-dock", "#touch-controls", "#interact-action",
    "#flashlight-action", "#defense-action", "#breath-action", "#inventory-action", "#hide-action", "#objective"];
  const chain = (el) => {
    const rows = [];
    let n = el;
    while (n && n !== document.documentElement) {
      const cs = getComputedStyle(n);
      rows.push({ tag: n.tagName.toLowerCase(), id: n.id || null, cls: n.className ? String(n.className) : null,
        hidden: n.hasAttribute("hidden"), display: cs.display, visibility: cs.visibility, opacity: cs.opacity });
      n = n.parentElement;
    }
    return rows;
  };
  const res = {};
  for (const s of sels) {
    const el = document.querySelector(s);
    if (!el) { res[s] = { present: false }; continue; }
    const cs = getComputedStyle(el);
    const b = el.getBoundingClientRect();
    res[s] = { present: true, hiddenAttr: el.hasAttribute("hidden"), disabled: el.disabled ?? null,
      display: cs.display, visibility: cs.visibility, opacity: cs.opacity, text: (el.textContent ?? "").trim().slice(0, 60),
      rect: { x: +b.x.toFixed(1), y: +b.y.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1) },
      chain: chain(el) };
  }
  return res;
});
save();
for (const [k, v] of Object.entries(out.dom)) {
  if (!v.present) { log(`DOM ${k}: NOT IN THE DOM`); continue; }
  const cut = v.chain.find((c) => c.hidden || c.display === "none" || c.visibility === "hidden" || +c.opacity < 0.05);
  log(`DOM ${k}: ${v.rect.w}x${v.rect.h} hidden=${v.hiddenAttr} display=${v.display} vis=${v.visibility} op=${v.opacity} disabled=${v.disabled} | hidden-in-chain=${cut ? `${cut.tag}#${cut.id ?? ""}.${cut.cls ?? ""} hidden=${cut.hidden} display=${cut.display} op=${cut.opacity}` : "none"} | "${v.text}"`);
}

// ---- THE TORCH, through the game's own entry point -------------------------
out.torch = await page.evaluate(() => {
  const nf = window.__nightfall;
  const beam = () => { const b = nf.app.root.findByName("PlayerFlashlightBeam"); return { enabled: b?.enabled ?? null, light: b?.light?.enabled ?? null, intensity: b?.light?.intensity ?? null }; };
  const before = { beam: beam(), owned: nf.flashlight.owned, active: nf.flashlight.active, charge: nf.flashlight.charge, suppressed: nf.flashlight.suppressed };
  const acquired = nf.flashlight.acquire();          // grants it; does NOT light it
  const mid = { acquired, beam: beam(), owned: nf.flashlight.owned, active: nf.flashlight.active, charge: nf.flashlight.charge };
  nf.flashlight.cycle();                             // first cycle from off is what lights it
  nf.step(1 / 60, 2);
  const after = { beam: beam(), owned: nf.flashlight.owned, active: nf.flashlight.active, charge: nf.flashlight.charge, suppressed: nf.flashlight.suppressed, beamId: nf.flashlight.beamId };
  return { before, mid, after };
});
log("torch:", JSON.stringify(out.torch));
save();

const MEASURE = () => {
  const nf = window.__nightfall;
  const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: +b.x.toFixed(2), y: +b.y.toFixed(2), w: +b.width.toFixed(2), h: +b.height.toFixed(2), bottom: +b.bottom.toFixed(2), right: +b.right.toFixed(2) }; };
  const q = (s) => document.querySelector(s);
  const canvas = q("canvas");
  return {
    viewport: { innerWidth, innerHeight, dpr: window.devicePixelRatio },
    canvas: canvas ? { buf: [canvas.width, canvas.height], css: [canvas.clientWidth, canvas.clientHeight] } : null,
    frameIndex: nf.render?.frameIndex ?? null,
    rects: { ring: r(q(".nf-touch__ring")), knob: r(q(".nf-touch__knob")), dock: r(q("#touch-controls")),
      prompt: r(q("#interaction-prompt")), vitals: r(q("#vitals")), objective: r(q("#objective-block")),
      chip: r(q("#threat-chip")), corner: r(q("#hud-controls")), card: r(q("#chapter-card")), audio: r(q("#audio-action")) },
    shown: { promptText: q("#interaction-prompt")?.textContent?.trim() ?? null,
      threat: q("#threat-chip")?.dataset.threat ?? null, enemyState: q("#enemy-state")?.textContent?.trim() ?? null,
      warning: q("#threat-warning")?.hidden === false, warningText: q("#threat-warning")?.textContent?.trim() ?? null,
      objective: q("#objective")?.textContent?.trim() ?? null, health: q("#health-value")?.textContent?.trim() ?? null,
      fear: q("#fear-value")?.textContent?.trim() ?? null, card: q("#chapter-card")?.hidden === false },
    torch: (() => { const b = nf.app.root.findByName("PlayerFlashlightBeam"); return { enabled: b?.enabled ?? null, intensity: b?.light?.intensity ?? null, active: nf.flashlight.active }; })(),
    player: (() => { const p = nf.player.getPosition(); return [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)]; })(),
    stalker: { state: nf.stalkerAI?.currentState ?? null, pos: (() => { const p = nf.stalkerRoot?.getPosition(); return p ? [+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)] : null; })() }
  };
};
const shoot = async (name) => {
  const before = await page.evaluate(() => window.__nightfall.render?.frameIndex ?? -1);
  let p = null, tries = 0;
  while (tries < 8) { tries += 1; p = await pump(1); if (p.frameIndex !== null && p.frameIndex !== before) break; await new Promise((r) => setTimeout(r, 200)); }
  const m = await page.evaluate(MEASURE);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  out.poses.push({ name, head: out.head, at: new Date().toISOString(), pumps: tries, pumped: p, shutter: m });
  save();
  log(`${name}: frameIndex ${before} -> ${m.frameIndex} | torch ${JSON.stringify(m.torch)} | chip ${m.shown.threat} "${m.shown.enemyState}" | card ${m.shown.card} | canvas ${m.canvas.buf.join("x")}`);
};

// ---- POSE 2: in play, torch LIT -------------------------------------------
const cardState = await page.evaluate(() => {
  const nf = window.__nightfall;
  for (let i = 0; i < 12; i += 1) {
    nf.step(1 / 60, 60);
    if (document.querySelector("#chapter-card")?.hidden !== false) return { cleared: true, i };
  }
  return { cleared: false };
});
log("card:", JSON.stringify(cardState));
await new Promise((r) => setTimeout(r, 900));
await shoot("2-in-play-torch");

// ---- POSE 3: a scare, driven through the game's own threat path ------------
out.scare = await page.evaluate(() => {
  const nf = window.__nightfall;
  const p = nf.player.getPosition();
  const steps = [];
  const read = () => ({ state: nf.stalkerAI?.currentState ?? null, threat: document.querySelector("#threat-chip")?.dataset.threat ?? null,
    text: document.querySelector("#enemy-state")?.textContent?.trim() ?? null,
    warning: document.querySelector("#threat-warning")?.hidden === false,
    warningText: document.querySelector("#threat-warning")?.textContent?.trim() ?? null,
    dockButtons: [...document.querySelectorAll("#touch-controls button")].filter((b) => getComputedStyle(b).display !== "none").map((b) => b.textContent.trim()) });
  // The AI starts dormant; the game's own "it heard you" call needs a real Vec3, so take it from the
  // engine handle rather than the page global.
  try { nf.stalkerAI.start(); } catch (e) { steps.push("start: " + e.message); }
  steps.push(read());
  try { nf.stalkerAI.disturb(new nf.pc.Vec3(p.x, p.y, p.z)); } catch (e) { steps.push("disturb: " + e.message); }
  nf.step(1 / 60, 20); steps.push(read());
  // Put the body where he would see it and let the AI's own sight decide, frame by frame.
  try { nf.stalkerRoot.setPosition(p.x + 0.9, p.y, p.z - 4.4); nf.stalkerRoot.enabled = true; } catch (e) { steps.push("place: " + e.message); }
  for (let i = 0; i < 10; i += 1) {
    nf.step(1 / 60, 20);
    steps.push(read());
    if (steps[steps.length - 1].state === "chase") break;
  }
  return steps;
});
log("scare:", JSON.stringify(out.scare));
save();
await shoot("3-scare");

// ---- #objective clipped? --------------------------------------------------
out.objective = await page.evaluate(() => {
  const o = document.querySelector("#objective");
  if (!o) return null;
  const cs = getComputedStyle(o);
  return { text: o.textContent.trim(), scrollW: o.scrollWidth, clientW: o.clientWidth, offsetW: o.offsetWidth,
    scrollH: o.scrollHeight, clientH: o.clientHeight, overflow: cs.overflow, textOverflow: cs.textOverflow,
    whiteSpace: cs.whiteSpace, fontSize: cs.fontSize, rectW: +o.getBoundingClientRect().width.toFixed(2),
    parentW: +o.parentElement.getBoundingClientRect().width.toFixed(2) };
});
log("objective:", JSON.stringify(out.objective));
save();
await browser.close();
server.close();
log("done");
