#!/usr/bin/env node
/**
 * capture-frame.mjs — one frame, at a resolution you name, with the proof attached.
 *
 * WHY THIS EXISTS. Two lanes lost a morning to the same wall: they resized the browser window to
 * 1280x720 and Chrome closed the target, then they resized the drawing buffer in-page and the
 * buffer stayed at 480x270. Face work judged at 480p is worthless - the presence's aperture is
 * 10x5 px at 480p and 27x13 px at 720p - so the resolution IS the measurement.
 *
 * THE TWO RULES THIS ENCODES, both learned the hard way tonight:
 *   1. The viewport is set ONCE, BEFORE navigation. Nothing resizes a window or a drawing buffer
 *      after load, because that is what kills the target and what silently leaves the buffer at
 *      the old size.
 *   2. Every number printed is asserted AT SHUTTER, not at setup. The camera position is read back
 *      from its world transform on the frame being written, and the canvas buffer is measured on
 *      that same frame; if the buffer is not the size that was asked for, the capture fails loudly
 *      instead of writing a frame that lies about its resolution.
 *
 * USAGE
 *   node scripts/capture-frame.mjs --width 1280 --height 720 \
 *     --pos 0,1.6,-24 --target 0,1.5,-21 --clip walk --frame 0 --out /downloads/frame.png \
 *     [--url http://127.0.0.1:8123/] [--model stalker] [--tag name]
 *
 *   --pos / --target are WORLD metres. The camera is parented, so the values are converted with
 *   the parent's inverted world transform and the world position is read back at shutter.
 *   --clip plays that animation clip on the named model (or on every skinned entity when --model
 *   is omitted) and is reported back with the clip's real name and duration.
 *   --frame advances the world that many 1/60 s steps after the pose is set, so a clip can be
 *   photographed mid-stride; it defaults to 0.
 *
 * OUTPUT: one JSON line on stdout, the frame at --out. Exit 0 clean, 1 the capture failed an
 * assertion, 2 bad arguments.
 */
import puppeteer from "puppeteer-core";
import fs from "node:fs";

const args = {};
for (let i = 2; i < process.argv.length; i += 1) {
  const a = process.argv[i];
  if (!a.startsWith("--")) continue;
  args[a.slice(2)] = process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[++i] : true;
}
const num = (v, d) => (v === undefined ? d : Number(v));
const width = num(args.width, 480), height = num(args.height, 270);
const pos = (args.pos ?? "0,1.6,-24").split(",").map(Number);
const target = (args.target ?? "0,1.5,-21").split(",").map(Number);
const frame = num(args.frame, 0);
const out = args.out ?? "/downloads/capture-frame.png";
const url = args.url ?? "http://127.0.0.1:8123/";
if (pos.length !== 3 || target.length !== 3 || !pos.every(Number.isFinite) || !target.every(Number.isFinite)) {
  console.error("capture-frame: --pos and --target need three numbers each, in world metres");
  process.exit(2);
}

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  protocolTimeout: 900000,
  args: [
    "--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage",
    "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader",
    "--autoplay-policy=no-user-gesture-required", "--mute-audio",
    `--window-size=${width},${height}`
  ]
});
const page = await browser.newPage();
page.setDefaultTimeout(900000);
// Rule 1: set the viewport BEFORE the first navigation and never touch it again.
await page.setViewport({ width, height, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
await page.goto(`${url}?f=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 900000 });
for (let i = 0; i < 2400; i += 1) {
  const hidden = await page.evaluate(() => { const e = document.querySelector("#loading-screen"); return e ? e.hidden : true; });
  if (hidden) break;
  await new Promise((r) => setTimeout(r, 400));
}

const result = await page.evaluate((width, height, pos, target, frame, clip, model) => {
  const nf = window.__nightfall;
  if (!nf) return { error: "window.__nightfall missing - is this the harness build?" };
  const cam = nf.camera;
  const V = nf.player.getPosition().constructor;
  let written = pos;
  if (cam.parent) {
    const m = cam.parent.getWorldTransform().clone().invert();
    const lp = m.transformPoint(new V(pos[0], pos[1], pos[2]));
    written = [lp.x, lp.y, lp.z];
  }
  nf.capture.hold(written[0], written[1], written[2], target[0], target[1], target[2]);

  // The clip, if one was named: play it on the named model, or on every entity that has one.
  let clipReport = null;
  if (clip) {
    const roots = [];
    if (model) {
      const found = nf.app.root.find((e) => (e.name || "").toLowerCase().includes(model.toLowerCase()));
      if (found) roots.push(found);
    } else {
      roots.push(nf.player, nf.stalkerRoot);
    }
    for (const root of roots) {
      const anim = root && root.anim;
      if (!anim || !anim.assets || !anim.assets.length) continue;
      for (const asset of anim.assets) {
        const match = (asset.resource && asset.resource.animations || []).find((a) => a.name === clip)
          || (asset.resource && asset.resource.animations || []).find((a) => a.name.toLowerCase().includes(String(clip).toLowerCase()));
        if (match) { anim.play(match.name, 0); clipReport = { played: match.name, duration: +match.duration.toFixed(3), on: root.name || "(root)" }; break; }
      }
      if (clipReport) break;
    }
    if (!clipReport) clipReport = { played: null, reason: `no clip matching "${clip}" on ${model || "player/stalker"}` };
  }

  if (frame > 0) nf.step(1 / 60, frame);
  nf.app.render();

  // Rule 2: everything asserted here is read AT SHUTTER.
  const canvas = document.querySelector("canvas");
  const world = cam.getWorldTransform().getTranslation();
  const shutter = {
    buffer: [canvas.width, canvas.height],
    requested: [width, height],
    world: [+world.x.toFixed(3), +world.y.toFixed(3), +world.z.toFixed(3)],
    written: written.map((v) => +v.toFixed(3)),
    tier: nf.render && nf.render.currentTier,
    draws: nf.app.stats && nf.app.stats.drawCalls ? nf.app.stats.drawCalls.total : null,
    head: (document.querySelector('meta[name="build-stamp"]') || {}).content
      || (window.__buildStamp || null)
  };
  const bufferOk = canvas.width === width && canvas.height === height;
  const aimOk = Math.abs(shutter.world[0] - pos[0]) < 0.02
    && Math.abs(shutter.world[1] - pos[1]) < 0.02
    && Math.abs(shutter.world[2] - pos[2]) < 0.02;
  return { shutter, bufferOk, aimOk, clipReport, dataUrl: canvas.toDataURL("image/png") };
}, width, height, pos, target, frame, args.clip ?? null, args.model ?? null);

if (result.error) { console.error(`capture-frame: ${result.error}`); await browser.close(); process.exit(1); }
if (!result.bufferOk) {
  console.error(`capture-frame: REFUSED - asked for ${result.shutter.requested.join("x")}, the canvas is ${result.shutter.buffer.join("x")}. A frame at the wrong size is not a measurement.`);
  await browser.close();
  process.exit(1);
}
if (!result.aimOk) {
  console.error(`capture-frame: REFUSED - the camera read back at ${result.shutter.world.join(",")} but ${pos.join(",")} was asked for.`);
  await browser.close();
  process.exit(1);
}
fs.writeFileSync(out, Buffer.from(result.dataUrl.split(",")[1], "base64"));
const report = { out, ...result.shutter, clip: result.clipReport, bytes: fs.statSync(out).size };
delete result.dataUrl;
console.log(JSON.stringify(report));
await browser.close();
