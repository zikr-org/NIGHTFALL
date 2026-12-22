/**
 * Surface batch: one page load, many doorway frames.
 *
 * Usage: SHOT_PORT=5311 node scripts/surface-batch.mjs /tmp/shots.json
 *
 * spec: { "size": "390x844", "prefix": "before", "shots": [ { "name": "wardA", "freecam": "-2.6,1.55,10.0,90,-6", "torch": false } ], "audit": true }
 *
 * A SwiftShader page load costs a minute, so every camera is taken from the same load and the
 * architecture's own "N modules" line is the ready signal instead of a guessed sleep. Writes
 * /downloads/shots/<prefix>-<name>.png and, once, /tmp/surface-<prefix>.json.
 */
import puppeteer from "puppeteer-core";
import fs from "node:fs";

const SPEC = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const PORT = process.env.SHOT_PORT ?? 5173;
const OUT = "/downloads/shots";
fs.mkdirSync(OUT, { recursive: true });
const started = Date.now();
const log = (line) => { fs.appendFileSync("/tmp/shot.log", `${((Date.now() - started) / 1000).toFixed(1)}s ${line}\n`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: [
    "--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage",
    "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader",
    "--autoplay-policy=no-user-gesture-required", "--mute-audio"
  ]
});
const page = await browser.newPage();
let architectureDone = false;
page.on("pageerror", (e) => log(`PAGEERROR ${e.message}`));
page.on("console", (m) => {
  const text = m.text();
  if (/\[architecture\] \d+ modules|textures unavailable|\[render\] tier/.test(text)) {
    log(`C ${text}`);
    if (/\[architecture\] \d+ modules/.test(text)) architectureDone = true;
  }
});
const [vw, vh] = (SPEC.size ?? "390x844").split("x").map(Number);
await page.setViewport({ width: vw, height: vh, deviceScaleFactor: 1 });
await page.setCacheEnabled(false);
await page.goto(`http://localhost:${PORT}/?shot=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 120000 });
log("goto");

// Ready when the kit has finished merging, the debug handle exists, and the deferred texture pass
// has had a moment to land. The handle is assigned late in boot, after the kit's own log line, so
// both have to be true.
let handle = false;
for (let i = 0; i < 150; i += 1) {
  handle = await page.evaluate(() => Boolean(window.__nightfall && window.__nightfall.monsters)).catch(() => false);
  if (architectureDone && handle) break;
  await sleep(1000);
}
log(`architecture done=${architectureDone} handle=${handle}`);
await sleep(3000);

// Hide everything that is interface rather than scene, once and then on a timer.
await page.evaluate(() => {
  const hide = () => {
    for (const id of ["hud", "horror-vignette", "settings-panel", "inventory-panel", "voice-line", "story-overlay"]) {
      const el = document.getElementById(id);
      if (el) el.style.setProperty("display", "none", "important");
    }
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line")) {
      el.style.setProperty("display", "none", "important");
      el.style.setProperty("visibility", "hidden", "important");
      if ("hidden" in el) el.hidden = true;
    }
  };
  hide();
  setInterval(hide, 100);
  const nf = window.__nightfall;
  if (nf.playerRig && nf.playerRig.root) nf.playerRig.root.enabled = false;
  if (nf.companionRig && nf.companionRig.root) nf.companionRig.root.enabled = false;
});

if (SPEC.audit) {
  const audit = await page.evaluate(() => {
    const nf = window.__nightfall;
    const pc = nf.pc;
    const app = nf.app;
    const hex = (c) => (c ? `#${[c.r, c.g, c.b].map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0")).join("")}` : null);
    const texInfo = (t) => (t ? `${t.width || "?"}x${t.height || "?"}` : null);
    const byMaterial = new Map();
    const visit = (node) => {
      const render = node.render;
      if (render && render.meshInstances && render.meshInstances.length) {
        const material = render.meshInstances[0].material;
        if (material) {
          let entry = byMaterial.get(material.id);
          if (!entry) {
            const std = material instanceof pc.StandardMaterial ? material : null;
            entry = {
              id: material.id, name: material.name || "", type: material.constructor.name,
              entities: 0, names: [],
              diffuse: std ? hex(std.diffuse) : null,
              gloss: std ? std.gloss : null, metalness: std ? std.metalness : null,
              useMetalness: std ? std.useMetalness : null, bumpiness: std ? std.bumpiness : null,
              diffuseMap: std ? texInfo(std.diffuseMap) : null,
              normalMap: std ? texInfo(std.normalMap) : null,
              glossMap: std ? texInfo(std.glossMap) : null,
              metalnessMap: std ? texInfo(std.metalnessMap) : null,
              diffuseMapTiling: std && std.diffuseMapTiling ? [std.diffuseMapTiling.x, std.diffuseMapTiling.y] : null,
              emissive: std ? hex(std.emissive) : null, emissiveIntensity: std ? std.emissiveIntensity : null
            };
            byMaterial.set(material.id, entry);
          }
          entry.entities += 1;
          if (entry.names.length < 5 && !entry.names.includes(node.name)) entry.names.push(node.name);
        }
      }
      for (const child of node.children) visit(child);
    };
    visit(app.root);
    const frame = nf.render && (nf.render.frame || nf.render.cameraFrame) ? (nf.render.frame || nf.render.cameraFrame) : null;
    let postfx = null;
    if (frame) {
      postfx = {
        toneMapping: frame.rendering.toneMapping, renderTargetScale: frame.rendering.renderTargetScale,
        samples: frame.rendering.samples, sharpness: frame.rendering.sharpness,
        ssao: { type: frame.ssao.type, samples: frame.ssao.samples, radius: frame.ssao.radius, intensity: frame.ssao.intensity, power: frame.ssao.power, scale: frame.ssao.scale },
        bloom: { enabled: frame.bloom.enabled, intensity: frame.bloom.intensity, threshold: frame.bloom.threshold, blurLevel: frame.bloom.blurLevel },
        grading: { enabled: frame.grading.enabled, brightness: frame.grading.brightness, contrast: frame.grading.contrast, saturation: frame.grading.saturation, tint: hex(frame.grading.tint) },
        colorEnhance: { enabled: frame.colorEnhance.enabled, shadows: frame.colorEnhance.shadows, highlights: frame.colorEnhance.highlights, midtones: frame.colorEnhance.midtones, vibrance: frame.colorEnhance.vibrance, dehaze: frame.colorEnhance.dehaze },
        fringing: { enabled: frame.fringing.enabled, intensity: frame.fringing.intensity },
        vignette: { enabled: frame.vignette.enabled }
      };
    }
    let lights = 0, casting = 0; const lightTypes = {};
    const lightVisit = (node) => {
      if (node.light) { lights += 1; if (node.light.castShadows) casting += 1; const t = node.light.type; lightTypes[t] = (lightTypes[t] || 0) + 1; }
      for (const child of node.children) lightVisit(child);
    };
    lightVisit(app.root);
    return {
      materials: [...byMaterial.values()].sort((a, b) => b.entities - a.entities),
      postfx, lights: { total: lights, casting, types: lightTypes },
      stats: (() => { try { return { drawCalls: app.stats?.drawCalls?.total ?? null, triangles: app.stats?.triangles?.total ?? null, frameMs: app.stats?.frame?.ms ?? null }; } catch (e) { return { error: String(e) }; } })()
    };
  });
  fs.writeFileSync(`/tmp/surface-${SPEC.prefix}.json`, JSON.stringify(audit, null, 2));
  log(`audit materials=${audit.materials.length} drawCalls=${audit.stats && audit.stats.drawCalls}`);
}

for (const shot of SPEC.shots) {
  const state = await page.evaluate(({ freecam, torch, setup }) => {
    const nf = window.__nightfall;
    const [x, y, z, yaw, pitch] = freecam.split(",").map(Number);
    nf.followCamera.update = () => {};
    nf.camera.setPosition(x, y, z);
    nf.camera.setEulerAngles(pitch, yaw, 0);
    if (torch) {
      nf.flashlight.restoreState(true, 100);
      if (!nf.flashlight.isOn) nf.flashlight.cycle();
    } else {
      nf.flashlight.setSuppressed(true);
      if (nf.flashlight.isOn) nf.flashlight.cycle();
    }
    // setSuppressed latches: leaving it set is what made a torch-on shot a duplicate of the
    // torch-off one. Clear it whenever the torch is wanted, and re-arm it when it is not.
    nf.flashlight.setSuppressed(!torch);
    // A per-shot probe: change one thing in the running scene, so a frame can answer a question
    // about one material instead of about the whole room.
    let probe = "";
    if (setup) { try { probe = String(new Function("nf", setup)(nf)); } catch (e) { probe = `SETUP_ERROR ${e.message}`; } }
    return { torch: nf.flashlight.isOn, at: `${x},${y},${z}`, probe };
  }, { freecam: shot.freecam, torch: Boolean(shot.torch), setup: shot.setup ?? "" });
  await sleep(1500);
  const file = `${OUT}/${SPEC.prefix}-${shot.name}.png`;
  await page.screenshot({ path: file });
  log(`shot ${file} torch=${state.torch} at=${state.at} probe=${state.probe}`);
  console.log(JSON.stringify({ shot: shot.name, file, torch: state.torch }));
}
await browser.close();
