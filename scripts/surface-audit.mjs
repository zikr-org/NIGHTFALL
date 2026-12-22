/**
 * Surface audit harness.
 *
 * Usage: node scripts/surface-audit.mjs <name> [freecam x,y,z,yaw,pitch] [size 390x844]
 *
 * Loads the built app in headless Chrome, puts a detached camera where asked, then dumps what the
 * scene's materials actually are - map or flat colour, gloss, metalness, tint - grouped by
 * material, plus the frame's post-processing state and draw-call count. Writes the JSON to
 * /tmp/surface-<name>.json and a frame to /downloads/shots/<name>.png.
 *
 * A fresh SHOT_PORT is a fresh service-worker scope; a stale shell will serve last night's bundle.
 */
import puppeteer from "puppeteer-core";
import fs from "node:fs";

const NAME = process.argv[2] ?? "surface";
const FREE = process.argv[3] ?? "";
const SIZE = process.argv[4] ?? "390x844";
const PORT = process.env.SHOT_PORT ?? 5173;
const OUT = "/downloads/shots";
fs.mkdirSync(OUT, { recursive: true });

const started = Date.now();
const log = (line) => fs.appendFileSync("/tmp/shot.log", `${((Date.now() - started) / 1000).toFixed(1)}s ${line}\n`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: [
    "--no-sandbox",
    "--disable-setuid-sandbox",
    "--disable-dev-shm-usage",
    "--enable-unsafe-swiftshader",
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--autoplay-policy=no-user-gesture-required",
    "--mute-audio"
  ]
});
const page = await browser.newPage();
page.on("pageerror", (e) => log(`PAGEERROR ${e.message}`));
page.on("console", (m) => {
  const text = m.text();
  if (/architecture|render|texture|Hospital|monsters/.test(text)) log(`C_${m.type().toUpperCase()} ${text}`);
});
const [vw, vh] = SIZE.split("x").map(Number);
await page.setViewport({ width: vw, height: vh, deviceScaleFactor: 1 });
await page.setCacheEnabled(false);
await page.goto(`http://localhost:${PORT}/?shot=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 120000 });
log("goto");

let ready = false;
for (let i = 0; i < 90; i += 1) {
  const state = await page.evaluate(() => ({
    handle: Boolean(window.__nightfall),
    monsters: Boolean(window.__nightfall && window.__nightfall.monsters)
  }));
  if (state.handle && state.monsters) { ready = true; log("ready"); break; }
  await sleep(1000);
}
if (!ready) { log("NOT READY"); await browser.close(); process.exit(2); }

// Let the deferred texture pass finish: it runs after the first frame is scheduled.
await sleep(4000);

if (FREE) {
  const [x, y, z, yaw, pitch] = FREE.split(",").map(Number);
  await page.evaluate(({ x, y, z, yaw, pitch }) => {
    const nf = window.__nightfall;
    nf.followCamera.update = () => {};
    nf.camera.setPosition(x, y, z);
    nf.camera.setEulerAngles(pitch, yaw, 0);
  }, { x, y, z, yaw, pitch });
}

const audit = await page.evaluate(() => {
  const nf = window.__nightfall;
  const pc = nf.pc;
  const app = nf.app;
  const hex = (c) => (c ? `#${[c.r, c.g, c.b].map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0")).join("")}` : null);
  const texInfo = (t) => (t ? `${t.width || t._width || "?"}x${t.height || t._height || "?"}` : null);

  const byMaterial = new Map();
  let entities = 0;
  const visit = (node) => {
    const entity = node;
    const render = entity.render;
    if (render && render.meshInstances && render.meshInstances.length) {
      entities += 1;
      const material = render.meshInstances[0].material;
      if (material) {
        let entry = byMaterial.get(material.id);
        if (!entry) {
          const std = material instanceof pc.StandardMaterial ? material : null;
          entry = {
            id: material.id,
            name: material.name || "",
            type: material.constructor.name,
            entities: 0,
            names: [],
            diffuse: std ? hex(std.diffuse) : null,
            gloss: std ? std.gloss : null,
            metalness: std ? std.metalness : null,
            useMetalness: std ? std.useMetalness : null,
            bumpiness: std ? std.bumpiness : null,
            diffuseMap: std ? texInfo(std.diffuseMap) : null,
            normalMap: std ? texInfo(std.normalMap) : null,
            glossMap: std ? texInfo(std.glossMap) : null,
            metalnessMap: std ? texInfo(std.metalnessMap) : null,
            diffuseMapTiling: std && std.diffuseMapTiling ? [std.diffuseMapTiling.x, std.diffuseMapTiling.y] : null,
            emissive: std ? hex(std.emissive) : null,
            emissiveIntensity: std ? std.emissiveIntensity : null
          };
          byMaterial.set(material.id, entry);
        }
        entry.entities += 1;
        if (entry.names.length < 4 && !entry.names.includes(entity.name)) entry.names.push(entity.name);
      }
    }
    for (const child of node.children) visit(child);
  };
  visit(app.root);

  const frame = app.scene.layers.getLayerByName("Immediate") ? null : null;
  const cameraFrame = app.root.findByName("camera") || null;
  void frame; void cameraFrame;
  const scene = app.scene;
  const postfx = scene && scene.rendering ? {
    toneMapping: scene.rendering.toneMapping,
    renderTargetScale: scene.rendering.renderTargetScale,
    samples: scene.rendering.samples,
    sharpness: scene.rendering.sharpness,
    ssao: { type: scene.ssao.type, samples: scene.ssao.samples, radius: scene.ssao.radius, intensity: scene.ssao.intensity, power: scene.ssao.power, scale: scene.ssao.scale },
    bloom: { enabled: scene.bloom.enabled, intensity: scene.bloom.intensity, threshold: scene.bloom.threshold, blurLevel: scene.bloom.blurLevel },
    grading: { enabled: scene.grading.enabled, brightness: scene.grading.brightness, contrast: scene.grading.contrast, saturation: scene.grading.saturation, tint: hex(scene.grading.tint) },
    colorEnhance: { enabled: scene.colorEnhance.enabled, shadows: scene.colorEnhance.shadows, highlights: scene.colorEnhance.highlights, midtones: scene.colorEnhance.midtones, vibrance: scene.colorEnhance.vibrance, dehaze: scene.colorEnhance.dehaze },
    fringing: { enabled: scene.fringing.enabled, intensity: scene.fringing.intensity },
    vignette: { enabled: scene.vignette.enabled },
    exposure: scene.exposure
  } : null;

  let lights = 0, casting = 0;
  const lightTypes = {};
  const lightVisit = (node) => {
    if (node.light) {
      lights += 1;
      if (node.light.castShadows) casting += 1;
      const t = node.light.type;
      lightTypes[t] = (lightTypes[t] || 0) + 1;
    }
    for (const child of node.children) lightVisit(child);
  };
  lightVisit(app.root);

  const stats = app.stats ? { drawCalls: app.stats.drawCalls.total, triangles: app.stats.triangles.total, frameMs: app.stats.frame.ms } : null;

  return {
    entities,
    materials: [...byMaterial.values()].sort((a, b) => b.entities - a.entities),
    postfx,
    lights: { total: lights, casting, types: lightTypes },
    stats,
    camera: { position: nf.camera.getPosition().toString(), angles: nf.camera.getEulerAngles().toString() }
  };
});

fs.writeFileSync(`/tmp/surface-${NAME}.json`, JSON.stringify(audit, null, 2));

await page.evaluate(() => {
  for (const id of ["hud", "horror-vignette", "settings-panel", "inventory-panel", "voice-line", "story-overlay"]) {
    const el = document.getElementById(id);
    if (el) el.style.setProperty("display", "none", "important");
  }
  const killCards = () => {
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line")) {
      el.style.setProperty("display", "none", "important");
      el.style.setProperty("visibility", "hidden", "important");
      if ("hidden" in el) el.hidden = true;
    }
  };
  killCards();
  setInterval(killCards, 100);
  const nf = window.__nightfall;
  if (nf.playerRig && nf.playerRig.root) nf.playerRig.root.enabled = false;
  if (nf.companionRig && nf.companionRig.root) nf.companionRig.root.enabled = false;
});
await sleep(1500);
await page.screenshot({ path: `${OUT}/${NAME}.png` });
log(`shot ${OUT}/${NAME}.png`);
console.log(JSON.stringify({ name: NAME, entities: audit.entities, materials: audit.materials.length, stats: audit.stats, shot: `${OUT}/${NAME}.png` }));
await browser.close();
