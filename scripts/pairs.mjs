import puppeteer from "puppeteer-core";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { buildStamp } from "./build-stamp.mjs";
import { launchGuarded } from "./lib/browser-guard.mjs";
const OUT = "/downloads/shots";
const PORT = process.env.SHOT_PORT ?? 5173;
const log = (l) => fs.appendFileSync("/tmp/pairs.log", `${new Date().toISOString()} ${l}\n`);
/**
 * EVERY FRAME CARRIES THE HEAD IT WAS SHOT AT, THE POSE AND A MODULE STAMP.
 *
 * Three harness failures cost this lane three round trips today, and each one was invisible in the
 * frame it produced: a module served five days stale, a readback that timed out, and a capture that
 * came back INVALID without saying which check failed. A frame that looks current is worse than no
 * frame, so a frame now writes a sidecar with everything needed to disbelieve it.
 */
const repoDir = process.cwd();
const git = (args) => {
  try { return execFileSync("git", args, { cwd: repoDir, encoding: "utf8" }).trim(); } catch (e) { return null; }
};
const shortHash = (text) => {
  let h = 0;
  for (let i = 0; i < text.length; i += 1) h = (Math.imul(31, h) + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(16).padStart(8, "0");
};
const HEAD = git(["rev-parse", "--short", "HEAD"]) ?? "no-git";
const DIRTY = (git(["status", "--porcelain"]) ?? "").split("\n").filter(Boolean).length;
const STARTED = new Date().toISOString();
const moduleCheck = async (page) => {
  // Compare what the page says it is running against the tree on disk. Comparing the SERVED TEXT of
  // a .ts module with the file is meaningless - vite hands the browser transformed JavaScript - so
  // the build carries its own stamp instead, computed the same way on both sides.
  try {
    const servedStamp = await page.evaluate(() => (window.__buildStamp ?? null));
    const diskStamp = buildStamp(repoDir);
    return { servedStamp, diskStamp, match: Boolean(servedStamp) && servedStamp === diskStamp };
  } catch (e) {
    return { error: String(e), match: false };
  }
};
const writeMeta = (path, meta) => {
  try { fs.writeFileSync(`${path}.meta.json`, JSON.stringify(meta, null, 2)); } catch (e) { log(`META failed ${String(e)}`); }
  log(`FRAME ${JSON.stringify(meta)}`);
};
// The door pose of each room, derived from the level's own bounds:
//   garage  door in the east wall at x -2.1, LAUNDRY door at x -2.1 z -30, control door on its west side.
const POSES = {
  garage: [-2.80, -3.20, -24.9, 90, -2],
  control: [5.80, -3.20, -46.0, -90, -3],
  laundry: [-3.20, -3.20, -30.0, 90, -3],
  // Wards and corridor, from the level's own numbers: corridor half width 1.9, ward depth 6.8 outward
  // from that wall, ward centres z -10 / 0 / 10 with dividers at z -5 and 5. A ward pose stands 0.9 m
  // inside its own door looking into the room; the corridor pose stands at the centre -10 ward door,
  // which is where the roster says the player meets the presence.
  corridor: [1.0, 0, -10.0, 0, -3],
  wardA: [2.80, 0, 0.0, 270, -3],
  wardC: [-2.80, 0, -10.0, 90, -3]
};
const BOUNDS = {
  garage: [-14.1, -2.1, -27.0, -18.0],
  control: [5.1, 13.1, -48.8, -41.5],
  laundry: [-11.1, -2.1, -33.4, -26.6],
  corridor: [-1.9, 1.9, -15, 15],
  wardA: [1.9, 8.7, -5, 5],
  wardC: [-8.7, -1.9, -15, -5]
};
const rooms = (process.env.ROOMS ?? "garage").split(",");
const FREEZE = Boolean(process.env.FREEZE);
const FAST = Boolean(process.env.FAST);
// A CDP screenshot costs about 25 s in this build (swiftshader at 480x270). Reading the frame out of
// the WebGL buffer inside the app's own postrender hook costs about a second, which is the difference
// between a creature pair fitting in one call and not.
const captureFast = async (path) => {
  const b64 = await page.evaluate(() => new Promise((res) => {
    const nf = window.__nightfall;
    nf.app.renderNextFrame = true;
    const once = () => {
      nf.app.off("postrender", once);
      const gl = nf.app.graphicsDevice.gl;
      const W = 480, H = 270;
      const buf = new Uint8Array(4 * W * H);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      const rgb = new Uint8Array(W * H * 3);
      for (let y = 0; y < H; y += 1) {
        const src = (H - 1 - y) * W;
        for (let x = 0; x < W; x += 1) {
          const i = (src + x) * 4, o = (y * W + x) * 3;
          rgb[o] = buf[i]; rgb[o + 1] = buf[i + 1]; rgb[o + 2] = buf[i + 2];
        }
      }
      let bin = "";
      for (let i = 0; i < rgb.length; i += 0x8000) bin += String.fromCharCode.apply(null, rgb.subarray(i, i + 0x8000));
      res(btoa(bin));
    };
    nf.app.on("postrender", once);
  }));
  const raw = Buffer.from(b64, "base64");
  const ppmPath = path.replace(/\.png$/, ".ppm");
  fs.writeFileSync(ppmPath, Buffer.concat([Buffer.from("P6\n480 270\n255\n"), raw]));
  return ppmPath;
  return raw.length;
};
// captureFast reads the WebGL buffer and gets nothing: measured 26 Dec, every byte of a
// 480x270 readback is 0, and two frames 2 s apart with the camera moved 0.6 m between them came
// back byte-identical. That is a black frame, not a still one - a FAST frame proves nothing. The
// CDP surface capture is the only path that returns pixels; it costs ~11 s a frame.
const captureCdp = async (path) => {
  const cdp = await page.createCDPSession();
  const shot = await cdp.send("Page.captureScreenshot", { format: "png", fromSurface: false, captureBeyondViewport: false });
  fs.writeFileSync(path, Buffer.from(shot.data, "base64"));
  await cdp.detach();
  return path;
};
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox","--disable-setuid-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--autoplay-policy=no-user-gesture-required","--mute-audio","--disable-renderer-backgrounding","--disable-backgrounding-occluded-windows","--disable-background-timer-throttling"] });
const page = await browser.newPage();
// A headless page can be treated as hidden, and a hidden page gets no animation frames - so the app
// never renders, the frame counter stands still, and a CDP capture waits for a frame that never
// comes. That is a property of the page, not of the game.
try {
  const focus = await page.createCDPSession();
  await focus.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await focus.send("Page.setWebLifecycleState", { state: "active" });
  await focus.detach();
} catch (e) { /* older protocol: the launch flags cover most of it */ }
await page.bringToFront();
page.on("pageerror", (e) => log(`PAGEERROR ${e.message}`));
// The game picks its build by pointer type: `const isMobile = matchMedia("(pointer: coarse)").matches`
// in Game.ts, and the phone gets the "cheap" architecture - which is the build he actually plays.
// Every frame this harness shot before today was desktop "full" detail, so none of them showed him
// the building he sees. DEVICE=mobile makes the page a touch device at the same 480x270 frame.
// DEVICE=phone: make matchMedia("(pointer: coarse)") true WITHOUT mobile viewport emulation, so the
// game builds its cheap architecture at the same 480x270 desktop frame. True mobile emulation
// (isMobile: true) changes the layout viewport to 980 px and the screenshot becomes a crop of a
// different render - measured: same pose, same tree, a wall instead of a corridor.
const PHONE = process.env.DEVICE === "phone";
if (PHONE) {
  await page.evaluateOnNewDocument(() => {
    const orig = window.matchMedia.bind(window);
    window.matchMedia = (q) => (q === "(pointer: coarse)"
      ? { matches: true, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return false; } }
      : orig(q));
  });
}
// The frame size is a measurement, not a convention: his phone is 1080x2400 (393x873 CSS at DPR
// 2.75), and a 0.11 m skirting that is 4 px at 480 wide is 9 px there. SHOT_W/SHOT_H/SHOT_DPR
// render at his size; the default stays 480x270 for the creature table's continuity.
const VW = Number(process.env.SHOT_W ?? 480);
const VH = Number(process.env.SHOT_H ?? 270);
const DPR = Number(process.env.SHOT_DPR ?? 1);
await page.setViewport({ width: VW, height: VH, deviceScaleFactor: DPR });
await page.setCacheEnabled(false);
page.on("console", (m) => { const t = m.text(); if (/monster|model|fail|error|glb/i.test(t)) log(`console ${m.type()}: ${t}`); });
page.on("pageerror", (e) => log(`pageerror: ${e && e.message ? e.message : String(e)}`));
page.on("requestfailed", (r) => log(`requestfailed: ${r.url()} ${r.failure() ? r.failure().errorText : ""}`));
await page.goto(`http://localhost:${PORT}/?probe=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 120000 });
const moduleStamp = await moduleCheck(page);
log(`STAMP head=${HEAD} dirty=${DIRTY} module served=${moduleStamp.servedStamp} disk=${moduleStamp.diskStamp} match=${moduleStamp.match}${moduleStamp.match ? "" : "  <-- STALE MODULE: this frame is NOT the working tree"}`);
for (let i = 0; i < 90; i += 1) {
  if (await page.evaluate(() => Boolean(window.__nightfall && window.__nightfall.monsters && window.__nightfall.player))) break;
  await new Promise((r) => setTimeout(r, 500));
}
const device = await page.evaluate(() => ({ coarse: matchMedia("(pointer: coarse)").matches, touch: "ontouchstart" in window }));
log(`ready freeze=${FREEZE} device=${JSON.stringify(device)}`);

const setPose = (p) => page.evaluate(({ x, y, z, yaw, pitch }) => {
  const nf = window.__nightfall;
  nf.followCamera.update = () => {};
  if (nf.playerRig && nf.playerRig.root) nf.playerRig.root.enabled = false;
  if (nf.companionRig && nf.companionRig.root) nf.companionRig.root.enabled = false;
  const kill = () => { for (const sel of ["#hud","#horror-vignette","#settings-panel","#inventory-panel","#voice-line","#story-overlay","#chapter-card"]) { const el = document.querySelector(sel); if (el) { el.style.setProperty("display","none","important"); if ("hidden" in el) el.hidden = true; } } };
  kill(); setInterval(kill, 150);
  nf.player.setPosition(x, y, z);
  nf.camera.setPosition(x, y + 1.6, z);
  nf.camera.setEulerAngles(pitch, yaw, 0);
  const fl = nf.flashlight; fl.acquire(); fl.setSuppressed(false); if (!fl.isOn) fl.cycle();
}, { x: p[0], y: p[1], z: p[2], yaw: p[3], pitch: p[4] });

// By identity, not by mesh name. A creature is Monster_<id>; whether it is drawn is a question
// about that entity's visible render descendants, and where it stands is that entity's world
// position. The old version looked for meshes called Human.* - which six of the seven creatures
// have and the zombie does not (Zombie_Reference / Zombie_Hips / sborka_*), so the garage read
// EMPTY three times with the zombie loaded and standing in it.
const census = () => page.evaluate(() => {
  const nf = window.__nightfall;
  const cam = nf.camera.getPosition();
  const out = [];
  const round = (v) => Math.round(v * 100) / 100;
  const visibleMeshes = (e) => {
    if (!e.enabled) return 0;
    let n = e.render && e.render.meshInstances ? e.render.meshInstances.length : 0;
    for (const c of e.children) n += visibleMeshes(c);
    return n;
  };
  const walk = (e) => {
    if (/^Monster_/.test(e.name)) {
      const id = e.name.slice("Monster_".length);
      // getPosition, not getWorldPosition: this PlayCanvas build has no getWorldPosition on GraphNode,
      // and a Monster_<id> root sits directly under app.root, so its local position is its world one.
      const p = e.getPosition();
      const child = (suffix) => e.children.find((c) => c.name === `${id}_${suffix}`) || null;
      const model = child("model");
      const primitive = child("primitive");
      out.push({ name: e.name, id, model: model ? model.enabled : null,
        primitive: primitive ? primitive.enabled : null, meshes: visibleMeshes(e),
        d: round(Math.hypot(p.x - cam.x, p.y - cam.y, p.z - cam.z)),
        pos: [round(p.x), round(p.y), round(p.z)] });
    }
  };
  // forEach on a GraphNode already visits every descendant, so walk must not recurse as well -
  // doing both listed each creature once per ancestor and made the nearest list read doubled.
  nf.app.root.forEach(walk);
  out.sort((a, b) => a.d - b.d);
  return out.slice(0, 8);
});

const PIN = process.env.PIN ? process.env.PIN.split(",").map(Number) : null;
const PIN_ID = process.env.PIN_ID ?? "";
const HIDE = Boolean(process.env.HIDE);
const DUMP_ID = process.env.DUMP_ID ?? "";
const MODEL_ID = process.env.MODEL_ID ?? "";
const OVERRIDE = process.env.POSE_OVERRIDE ? process.env.POSE_OVERRIDE.split(",").map(Number) : null;
const SKIP_CENSUS = Boolean(process.env.SKIP_CENSUS);
for (const room of rooms) {
  const door = OVERRIDE ?? POSES[room];
  await setPose(door);
  if (MODEL_ID) {
    // The director loads by the PLAYER entity and only from update(dt), so the pose has to be set
    // with the player moved and the app running, and the wait has to be on the models system, not
    // on the graph - a graph that shows only the primitive looks exactly like a failed load.
    const t0 = Date.now();
    let loaded = false;
    for (let i = 0; i < 40; i += 1) {
      loaded = await page.evaluate((id) => {
        const nf = window.__nightfall;
        try { return Boolean(nf.monsters && nf.monsters.models && nf.monsters.models.isModelLoaded(id)); } catch (e) { return false; }
      }, MODEL_ID);
      if (loaded) break;
      await new Promise((r) => setTimeout(r, 500));
    }
    log(`${room} model ${MODEL_ID} loaded=${loaded} after ${Math.round((Date.now() - t0) / 100) / 10}s`);
    // The entity is attached on a later frame than the model load completing, so a census taken
    // the instant isModelLoaded flips reports the room empty while the creature is standing in it.
    await new Promise((r) => setTimeout(r, 800));
    // Let the state machine settle before freezing: a freeze taken the instant the model attaches
    // catches whatever the mixer happened to be showing, which is why a creature standing at an
    // idle spot was frozen mid-stride. Two seconds at full speed puts her in her idle clip.
    await new Promise((r) => setTimeout(r, 2000));
  }
  const bb = BOUNDS[room];
  const inRoom = (list) => list.filter((c) => c.pos[0] > bb[0] && c.pos[0] < bb[1] && c.pos[2] > bb[2] && c.pos[2] < bb[3]);
  let all = [];
  let who = [];
  for (let i = 0; i < (SKIP_CENSUS ? 0 : 4); i += 1) { all = await census(); who = inRoom(all); if (who.length) break; await new Promise((r) => setTimeout(r, 1500)); }
  log(`${room} nearest anywhere: ${all.length ? all.map((c) => `${c.name} @${c.d}m pos ${JSON.stringify(c.pos)}`).join(" | ") : "none"}`);
  log(`${room} in room ${JSON.stringify(bb)}: ${who.length ? who.map((c) => `${c.name} @${c.d}m`).join(" | ") : "NONE"}`);
  let pose = door;
  if (who.length) {
    const c = who[0].pos;
    const dx = door[0] - c[0], dz = door[2] - c[2];
    const len = Math.hypot(dx, dz) || 1;
    const stand = Math.min(len, 4.5);
    const AIM_ONLY = Boolean(process.env.DOOR_AIM);
    const px = AIM_ONLY ? door[0] : c[0] + (dx / len) * stand;
    const pz = AIM_ONLY ? door[2] : c[2] + (dz / len) * stand;
    const horiz = Math.hypot(c[0] - px, c[2] - pz) || 1;
    const yaw = Math.round((Math.atan2(-(c[0] - px), -(c[2] - pz)) * 180) / Math.PI * 10) / 10;
    const pitch = Math.round((Math.atan2((c[1] + 1.0) - (door[1] + 1.6), horiz) * 180) / Math.PI * 10) / 10;
    pose = [Math.round(px * 100) / 100, door[1], Math.round(pz * 100) / 100, yaw, pitch];
    log(`${room} creatures: ${who.map((c2) => `${c2.name} @${c2.d}m pos ${JSON.stringify(c2.pos)}`).join(" | ")}`);
    log(`${room} pose from creature: door ${JSON.stringify(door)} -> ${JSON.stringify(pose)} (${AIM_ONLY ? "standing at the door, aiming at it" : `standing ${Math.round(stand * 100) / 100} m from it`})`);
    await setPose(pose);
  } else {
    log(`${room} creatures: NONE in scene - door pose kept`);
  }
  if (PIN_ID && PIN) {
    const pinned = await page.evaluate((arg) => {
      const nf = window.__nightfall;
      const cam = nf.camera.camera; const camEnt = cam.entity || nf.camera;
      let root = null;
      const find = (e) => {
        if (!root && e.name === `Monster_${arg.id}`) root = e;
        if (!root) e.children.forEach(find);
      };
      nf.app.root.forEach(find);
      if (!root) return { pinned: false, wanted: `Monster_${arg.id}` };
      root.setPosition(arg.pos[0], arg.pos[1], arg.pos[2]);
      const p = root.getPosition();
      const feet = cam.worldToScreen(p);
      const torso = cam.worldToScreen({ x: p.x, y: p.y + 1.0, z: p.z });
      const inFrame = (s) => s && s.z > 0 && s.x >= 0 && s.x <= 480 && s.y >= 0 && s.y <= 270;
      return { pinned: true, name: root.name, pos: [Math.round(p.x*100)/100, Math.round(p.y*100)/100, Math.round(p.z*100)/100],
        feet: feet ? [Math.round(feet.x), Math.round(feet.y), Math.round(feet.z*100)/100] : null,
        torso: torso ? [Math.round(torso.x), Math.round(torso.y), Math.round(torso.z*100)/100] : null,
        feetInFrame: inFrame(feet), torsoInFrame: inFrame(torso) };
    }, { id: PIN_ID, pos: PIN });
    log(`${room} pin Monster_${PIN_ID} -> ${JSON.stringify(pinned)}`);
  }
  if (HIDE && PIN_ID) {
    await page.evaluate((id) => { window.__hideId = id; }, PIN_ID);
    log(`${room} hide mode: second frame hides Monster_${PIN_ID} with the torch still on`);
  }
  if (process.env.TIER) {
    const forced = await page.evaluate((t) => { try { window.__nightfall.render.forceTier(t); return window.__nightfall.render.currentTier; } catch (e) { return String(e); } }, process.env.TIER);
    log(`${room} TIER forced -> ${forced}`);
  }
  if (process.env.ANIM_STATE) {
    const st = await page.evaluate((id) => {
      const nf = window.__nightfall;
      let root = null;
      const find = (e) => { if (!root && e.name === `Monster_${id}`) root = e; if (!root) e.children.forEach(find); };
      nf.app.root.forEach(find);
      if (!root) return { found: false };
      let holder = null;
      const w = (e) => { if (!holder && e.anim) holder = e; e.children.forEach(w); };
      w(root);
      if (!holder) return { found: true, anim: false };
      const a = holder.anim;
      const base = a.baseLayer || null;
      const keysA = Object.keys(a).filter((k) => /layer|state|clip|graph|play/i.test(k));
      const keysB = base ? Object.keys(base).filter((k) => /state|name|weight|play|clip|time/i.test(k)) : null;
      const stateNames = base && base.states ? (Array.isArray(base.states) ? base.states.map((s2) => (s2 && s2.name) || typeof s2) : Object.keys(base.states)) : null;
      const clipCount = a.assets ? null : null;
      return { found: true, anim: true, entity: holder.name,
        animKeys: keysA, layerKeys: keysB,
        activeStateName: base ? (base.activeStateName || null) : null,
        layerWeight: base ? base.weight : null,
        playingCount: base && base.playable ? base.playable.length : null,
        stateNames,
        clips: a.assets ? a.assets.map((x) => x && x.name).slice(0, 12) : null,
        enabled: a.enabled };
    }, process.env.ANIM_STATE);
    log(`${room} ANIM_STATE ${process.env.ANIM_STATE} -> ${JSON.stringify(st)}`);
  }
  const DUMP_ALL = process.env.DUMP_ALL ?? "";
  if (DUMP_ALL) {
    const re = new RegExp(DUMP_ALL, "i");
    const dump = await page.evaluate((pat) => {
      const nf = window.__nightfall;
      const rx = new RegExp(pat, "i");
      const out = [];
      const walk = (e, depth, ancEnabled) => {
        const en = ancEnabled && e.enabled;
        const hasRender = Boolean(e.render);
        const meshes = hasRender && e.render.meshInstances ? e.render.meshInstances.length : 0;
        if (rx.test(e.name || "")) {
          const p = e.getWorldPosition ? e.getWorldPosition() : e.getPosition();
          let mat = null, hasMap = null, matName = null;
          if (meshes) {
            const mi = e.render.meshInstances[0];
            mat = mi.material || null;
            if (mat) {
              matName = mat.name || null;
              hasMap = Boolean(mat.diffuseMap);
            }
          }
          out.push({ name: e.name, depth, enabled: e.enabled, effEnabled: en, hasRender, meshes,
            pos: [Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100, Math.round(p.z * 100) / 100],
            mat: matName, hasDiffuseMap: hasMap, parent: e.parent ? e.parent.name : null });
        }
        e.children.forEach((c) => walk(c, depth + 1, en));
      };
      nf.app.root.forEach((e) => walk(e, 0, true));
      return out;
    }, DUMP_ALL);
    log(`${room} DUMP_ALL /${DUMP_ALL}/ -> ${JSON.stringify(dump)}`);
  }
  if (DUMP_ID) {
    const tree = await page.evaluate((id) => {
      const nf = window.__nightfall;
      let root = null;
      const find = (e) => { if (!root && e.name === `Monster_${id}`) root = e; if (!root) e.children.forEach(find); };
      nf.app.root.forEach(find);
      if (!root) return { found: false };
      const out = [];
      const walk = (e, depth) => {
        out.push({ n: e.name, en: e.enabled, d: depth,
          hasRender: Boolean(e.render),
          renderEnabled: e.render ? e.render.enabled : null,
          meshes: e.render ? (e.render.meshInstances || []).length : 0,
          pos: (() => { const p = e.getPosition(); return [Math.round(p.x*100)/100, Math.round(p.y*100)/100, Math.round(p.z*100)/100]; })() });
        e.children.forEach((c) => walk(c, depth + 1));
      };
      walk(root, 0);
      return { found: true, rootEnabled: root.enabled, out };
    }, DUMP_ID);
    log(`${room} render tree Monster_${DUMP_ID}: ${JSON.stringify(tree)}`);
  }
  if (process.env.DIFF) {
    // Behaviour over internals: does the creature move while the clock runs? Three real frames:
    // a at the stance, b with the camera moved 0.6 m (the instrument's positive control - if a
    // camera move reads 0 the capture is stale and nothing else it says counts), c back at the
    // stance 2 s later. a vs c is the question: the creature moving, or a rest pose.
    const clock = async () => page.evaluate(() => {
      const nf = window.__nightfall;
      return { frame: nf.app.frame, scale: nf.app.timeScale, on: nf.flashlight.isOn };
    });
    const waitMs = Number(process.env.DIFF_WAIT_MS ?? 2000);
    const bytes = (path) => fs.readFileSync(path);
    const diff = (A, B) => {
      let changed = 0;
      const n = Math.min(A.length, B.length);
      for (let i = 0; i < n; i += 1) if (Math.abs(A[i] - B[i]) > 6) changed += 1;
      return { changed, n };
    };
    const t0 = await clock();
    const a = await captureCdp(`${OUT}/diff-a.png`);
    const moved = [pose[0] + 0.6, pose[1], pose[2], pose[3], pose[4]];
    await setPose(moved);
    const t1 = await clock();
    const b = await captureCdp(`${OUT}/diff-b.png`);
    await setPose(pose);
    await new Promise((r) => setTimeout(r, waitMs));
    const t2 = await clock();
    const c = await captureCdp(`${OUT}/diff-c.png`);
    const ctl = diff(bytes(a), bytes(b));
    const anim = diff(bytes(a), bytes(c));
    log(`${room} DIFF control camera+0.6m ${JSON.stringify(moved)}: ${ctl.changed} differing bytes(>6) of ${ctl.n} (${Math.round((ctl.changed / ctl.n) * 1000) / 10}%)`);
    log(`${room} DIFF anim ${waitMs}ms at ${JSON.stringify(pose)}: ${anim.changed} differing bytes(>6) of ${anim.n} (${Math.round((anim.changed / anim.n) * 1000) / 10}%)`);
    log(`${room} DIFF clock ${JSON.stringify(t0)} -> ${JSON.stringify(t1)} -> ${JSON.stringify(t2)}`);
  }
  if (FREEZE && process.env.WAIT_ANIM) {
    for (let i = 0; i < 30; i += 1) {
      const w = await page.evaluate((id) => {
        const nf = window.__nightfall;
        let root = null;
        const find = (e) => { if (!root && e.name === `Monster_${id}`) root = e; if (!root) e.children.forEach(find); };
        nf.app.root.forEach(find);
        if (!root) return 0;
        let anim = null;
        const walk2 = (e) => { if (!anim && e.anim) anim = e; e.children.forEach(walk2); };
        walk2(root);
        if (!anim || !anim.anim.baseLayer || !anim.anim.baseLayer.states) return 0;
        return Math.max(...anim.anim.baseLayer.states.map((s2) => s2.weight || 0));
      }, process.env.WAIT_ANIM);
      if (w > 0.1) { log(`${room} anim settled, max weight ${Math.round(w * 100) / 100}`); break; }
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  if (FREEZE) {
    await page.evaluate(() => { window.__nightfall.app.timeScale = 0; });
    log(`${room} frozen: timeScale 0`);
  }
  // Main's rule, 26 Dec: the census proves the subject is IN THE SCENE, not that it is IN THE FRAME.
  // Every capture now carries the subject's projected centre and height in pixels, and a frame whose
  // subject is outside the viewport or shorter than 15 px is INVALID rather than a pass or a fail.
  let subject = null;
  if (who.length) {
    const proj = await page.evaluate((pos) => {
      const nf = window.__nightfall;
      const Vec3 = nf.app.root.children[0].getPosition().constructor;
      const cands = [];
      try { cands.push(["nightfall.camera.camera", nf.camera.camera]); } catch (e) { /* ignore */ }
      try { cands.push(["cameraSystem0", nf.app.systems.camera.cameras[0]]); } catch (e) { /* ignore */ }
      try { cands.push(["cameraSystem1", nf.app.systems.camera.cameras[1]]); } catch (e) { /* ignore */ }
      const feetP = new Vec3(pos[0], pos[1], pos[2]);
      const headP = new Vec3(pos[0], pos[1] + 1.8, pos[2]);
      const out = [];
      for (const [label, cam] of cands) {
        if (!cam || typeof cam.worldToScreen !== "function") { out.push({ label, why: "no worldToScreen" }); continue; }
        let f2 = null, h2 = null;
        try { f2 = cam.worldToScreen(feetP.clone()); } catch (e) { /* ignore */ }
        try { h2 = cam.worldToScreen(headP.clone()); } catch (e) { /* ignore */ }
        out.push({ label, feet: f2 ? [Math.round(f2.x), Math.round(f2.y), Math.round(f2.z * 100) / 100] : null,
          head: h2 ? [Math.round(h2.x), Math.round(h2.y), Math.round(h2.z * 100) / 100] : null,
          fov: cam.fov });
      }
      return out;
    }, who[0].pos);
    log(`${room} projection candidates ${JSON.stringify(proj)}`);
    const hit = (proj || []).find((c) => c.feet && c.head);
    const proj2 = hit || { feet: null, head: null };
    const f = proj2.feet, hd = proj2.head;
    const inFrame = Boolean(f && hd && f[2] > 0 && hd[2] > 0 && f[0] >= 0 && f[0] <= 480 && f[1] >= 0 && f[1] <= 270);
    const hPx = f && hd ? Math.abs(f[1] - hd[1]) : 0;
    subject = { name: who[0].name, centre: hd && f ? [hd[0], Math.round((hd[1] + f[1]) / 2)] : null, h: Math.round(hPx), inFrame, valid: inFrame && hPx >= 15 };
    log(`${room} SUBJECT ${subject.name} centre=${JSON.stringify(subject.centre)} h=${subject.h}px inFrame=${subject.inFrame} VALID=${subject.valid}`);
  } else if (PIN) {
    // No census in this call (the counter ran in its own call), but the roster fixes the spawn, so
    // the rect can still be measured from that position: the frame is judged, the placement is not.
    const proj = await page.evaluate((pos) => {
      const nf = window.__nightfall;
      const Vec3 = nf.app.root.children[0].getPosition().constructor;
      const cam = nf.camera.camera; const camEnt = cam.entity || nf.camera;
      const feet = cam.worldToScreen(new Vec3(pos[0], pos[1], pos[2]));
      const head = cam.worldToScreen(new Vec3(pos[0], pos[1] + 1.8, pos[2]));
      const pick = (s2) => (s2 ? [Math.round(s2.x), Math.round(s2.y), Math.round(s2.z * 100) / 100] : null);
      return { feet: pick(feet), head: pick(head) };
    }, PIN);
    const f = proj.feet, hd = proj.head;
    const inFrame = Boolean(f && hd && f[2] > 0 && hd[2] > 0 && f[0] >= 0 && f[0] <= 480 && f[1] >= 0 && f[1] <= 270);
    const hPx = f && hd ? Math.abs(f[1] - hd[1]) : 0;
    subject = { name: "roster-pin", centre: hd && f ? [hd[0], Math.round((hd[1] + f[1]) / 2)] : null, h: Math.round(hPx), inFrame, valid: inFrame && hPx >= 15 };
    log(`${room} SUBJECT roster-pin centre=${JSON.stringify(subject.centre)} h=${subject.h}px inFrame=${subject.inFrame} VALID=${subject.valid} (census not run in this call)`);
  } else {
    subject = { name: null, centre: null, h: 0, inFrame: false, valid: false };
    const why = await page.evaluate(() => {
      const nf = window.__nightfall;
      const cam = nf && nf.camera && nf.camera.camera;
      const p = cam && cam.entity ? cam.entity.getPosition() : null;
      const f = cam && cam.entity ? cam.entity.forward : null;
      const c = document.querySelector("canvas");
      return {
        nightfall: Boolean(nf),
        camera: p ? [Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100, Math.round(p.z * 100) / 100] : null,
        forward: f ? [Math.round(f.x * 100) / 100, Math.round(f.y * 100) / 100, Math.round(f.z * 100) / 100] : null,
        canvas: c ? `${c.width}x${c.height}` : null,
        tier: nf && nf.render ? nf.render.currentTier : null
      };
    }).catch((e) => ({ error: String(e) }));
    log(`${room} SUBJECT INVALID reasons=${JSON.stringify({
      censusRun: !process.env.SKIP_CENSUS,
      pinGiven: Boolean(PIN),
      nightfallLoaded: why.nightfall === true,
      canvasPresent: Boolean(why.canvas)
    })} saw=${JSON.stringify(why)} expected="a monster in the room, a census run, or a PIN"`);
  }
  if (process.env.OCC) {
    // A projected rect proves the subject is in front of the camera, not that it is visible: at
    // (1.0, 0, -10.0) the presence projected VALID at [173,170] and the frame was the inside of a
    // wall. So cast from the camera to the subject and report what is hit first and how far.
    const occ = await page.evaluate((pos) => {
      const nf = window.__nightfall;
      const r = (v) => Math.round(v * 100) / 100;
      const out = { havePhysics: false };
      try {
        const rb = nf.app.systems.rigidbody;
        out.havePhysics = Boolean(rb && rb.raycastFirst);
        if (!rb || !rb.raycastFirst) return out;
        const Vec3 = nf.app.root.children[0].getPosition().constructor;
        const cam = nf.camera.getPosition();
        const from = new Vec3(cam.x, cam.y, cam.z);
        const to = new Vec3(pos[0], pos[1] + 1.0, pos[2]);
        const hit = rb.raycastFirst(from, to, false);
        out.hit = hit ? { entity: hit.entity ? hit.entity.name : null, point: hit.point ? [r(hit.point.x), r(hit.point.y), r(hit.point.z)] : null } : null;
        out.distance = hit && hit.point ? r(Math.hypot(hit.point.x - cam.x, hit.point.y - cam.y, hit.point.z - cam.z)) : null;
        out.subjectDistance = r(Math.hypot(pos[0] - cam.x, pos[1] + 1.0 - cam.y, pos[2] - cam.z));
        out.clear = hit ? out.distance > out.subjectDistance - 0.6 : true;
      } catch (e) { out.error = String(e); }
      return out;
    }, PIN ?? [0, 0, -13]);
    log(`${room} OCC ${JSON.stringify(occ)}`);
  }
  if (process.env.DUMPWIN) {
    const val = await page.evaluate((k) => {
      const v = window[k];
      try { return JSON.parse(JSON.stringify(v)); } catch (e) { return String(v); }
    }, process.env.DUMPWIN);
    log(`${room} DUMPWIN ${process.env.DUMPWIN} ${JSON.stringify(val)}`);
  }
  if (process.env.PROJECT) {
    // WHERE AN OBJECT ACTUALLY LANDS. After three lanes were confident about a pixel they had not
    // isolated, a frame now says where the object is on the screen instead of leaving it to be
    // inferred from which side of the corridor it ought to be on.
    const pts = process.env.PROJECT.split(";").map((pair) => {
      const [label, coords] = pair.split("@");
      const [x, y, z] = coords.split(",").map(Number);
      return { label, x, y, z };
    });
    const projected = await page.evaluate((pts) => {
      const nf = window.__nightfall;
      const Vec3 = nf.app.root.children[0].getPosition().constructor;
      const cam = nf.camera.camera;
      const c = document.querySelector("canvas");
      return pts.map((p) => {
        const s2 = cam.worldToScreen(new Vec3(p.x, p.y, p.z));
        if (!s2) return { label: p.label, onScreen: false };
        const px = Math.round(s2.x * c.width);
        const py = Math.round(s2.y * c.height);
        return {
          label: p.label,
          world: [p.x, p.y, p.z],
          px: [px, py],
          depth: Math.round(s2.z * 100) / 100,
          insideFrame: px >= 0 && px <= c.width && py >= 0 && py <= c.height,
          canvas: `${c.width}x${c.height}`
        };
      });
    }, pts);
    log(`${room} PROJECT ${JSON.stringify(projected)}`);
  }
  if (process.env.PICK) {
    const pts = process.env.PICK.split(";").map((s2) => s2.split(",").map(Number));
    const picked = await page.evaluate((pts) => {
      const nf = window.__nightfall;
      const cam = nf.camera.camera; const camEnt = cam.entity || nf.camera;
      const r = (v) => Math.round(v * 100) / 100;
      const Vec3 = nf.app.root.children[0].getPosition().constructor;
      const res = [];
      for (const [sx, sy] of pts) {
        const hits = [];
        nf.app.root.forEach((e) => {
          if (!(e.render && e.render.meshInstances)) return;
          const wt = e.getWorldTransform();
          for (const mi of e.render.meshInstances) {
            const bb = mi.mesh ? mi.mesh.aabb : null;
            if (!bb) continue;
            let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9, ok = true, depth = 0;
            for (let i = 0; i < 8; i++) {
              const c = new Vec3(i & 1 ? bb.halfExtents.x : -bb.halfExtents.x,
                                 i & 2 ? bb.halfExtents.y : -bb.halfExtents.y,
                                 i & 4 ? bb.halfExtents.z : -bb.halfExtents.z);
              c.add(bb.center);
              wt.transformPoint(c, c);
              const sp = cam.worldToScreen(c);
              if (!sp) { ok = false; break; }
              minx = Math.min(minx, sp.x); maxx = Math.max(maxx, sp.x);
              miny = Math.min(miny, sp.y); maxy = Math.max(maxy, sp.y);
            }
            if (!ok) continue;
            if (sx < minx || sx > maxx || sy < miny || sy > maxy) continue;
            const wp = e.getPosition();
            const cp = camEnt.getPosition(); depth = Math.hypot(wp.x - cp.x, wp.y - cp.y, wp.z - cp.z);
            hits.push({ n: e.name, mat: mi.material ? mi.material.name : null, p: [r(wp.x), r(wp.y), r(wp.z)], depth: r(depth),
                        box: [Math.round(maxx - minx), Math.round(maxy - miny)] });
          }
        });
        hits.sort((a, b) => a.depth - b.depth);
        res.push({ px: [sx, sy], hits: hits.slice(0, 6) });
      }
      return res;
    }, pts);
    log(`${room} PICK ${JSON.stringify(picked)}`);
  }
  if (process.env.POSDUMP) {
    const [px, py, pz, rad] = process.env.POSDUMP.split(",").map(Number);
    const near = await page.evaluate(({ px, py, pz, rad }) => {
      const nf = window.__nightfall;
      const out = [];
      const r = (v) => Math.round(v * 100) / 100;
      nf.app.root.forEach((e) => {
        if (!(e.render && e.render.meshInstances && e.render.meshInstances.length)) return;
        const p = e.getPosition();
        const d = Math.hypot(p.x - px, p.y - py, p.z - pz);
        if (d > rad) return;
        const mi = e.render.meshInstances[0];
        out.push({ n: e.name, d: r(d), p: [r(p.x), r(p.y), r(p.z)],
          scale: [r(e.getLocalScale().x), r(e.getLocalScale().y), r(e.getLocalScale().z)],
          mat: mi.material ? mi.material.name : null });
      });
      out.sort((a, b) => a.d - b.d);
      return out.slice(0, 25);
    }, { px, py, pz, rad });
    log(`${room} POSDUMP ${JSON.stringify(near)}`);
  }
  if (process.env.CAMPROBE) {
    const probe = await page.evaluate(() => {
      const nf = window.__nightfall;
      const r = (v) => Math.round(v * 100) / 100;
      const cams = [];
      try { cams.push(["nf.camera.camera", nf.camera.camera, "nf.camera"]); } catch (e) { /* ignore */ }
      try { (nf.app.systems.camera.cameras || []).forEach((c, i) => cams.push([`systems.camera[${i}]`, c, c.entity ? c.entity.name : "?"])); } catch (e) { /* ignore */ }
      const out = [];
      for (const [label, cam, ent] of cams) {
        if (!cam) { out.push({ label, missing: true }); continue; }
        const row = { label, entity: ent };
        try { const p = cam.getPosition(); row.pos = [r(p.x), r(p.y), r(p.z)]; } catch (e) { /* ignore */ }
        try { const f = cam.forward; row.forward = [r(f.x), r(f.y), r(f.z)]; } catch (e) { /* ignore */ }
        try { row.fov = cam.fov; } catch (e) { /* ignore */ }
        try {
          const Vec3 = nf.app.root.children[0].getPosition().constructor;
          const s2 = cam.worldToScreen(new Vec3(0, 1.0, -13));
          row.presence = s2 ? [Math.round(s2.x), Math.round(s2.y), r(s2.z)] : null;
        } catch (e) { row.presence = "err"; }
        out.push(row);
      }
      let nfc = null;
      try { const e = nf.camera.getEulerAngles(); const p = nf.camera.getPosition(); nfc = { pos: [r(p.x), r(p.y), r(p.z)], euler: [r(e.x), r(e.y), r(e.z)] }; } catch (e) { /* ignore */ }
      let pl = null;
      try { const p = nf.player.getPosition(); pl = [r(p.x), r(p.y), r(p.z)]; } catch (e) { /* ignore */ }
      return { cameras: out, nfCameraEntity: nfc, player: pl };
    });
    log(`${room} CAMPROBE ${JSON.stringify(probe)}`);
  }
  if (process.env.NOCAP) {
    const f1 = await page.evaluate(() => ({ frame: window.__nightfall.app.frame, ts: window.__nightfall.app.timeScale }));
    await new Promise((r) => setTimeout(r, 3000));
    const f2 = await page.evaluate(() => ({ frame: window.__nightfall.app.frame, ts: window.__nightfall.app.timeScale }));
    log(`${room} NOCAP frame ${JSON.stringify(f1)} -> ${JSON.stringify(f2)}`);
  }
  const STATES = (process.env.STATES ?? "on,off").split(",");
  for (const state of STATES) {
    const set = await page.evaluate((st) => {
      const fl = window.__nightfall.flashlight;
      if (st === "off" && window.__hideId) {
        let root = null;
        const find = (e) => { if (!root && e.name === `Monster_${window.__hideId}`) root = e; if (!root) e.children.forEach(find); };
        window.__nightfall.app.root.forEach(find);
        let moved = null;
        if (root) { const p = root.getPosition(); root.setPosition(p.x, p.y + 60, p.z); moved = [p.x, p.y + 60, p.z]; }
        return { movedTo: moved, isOn: fl.isOn, beam: fl.beam.enabled };
      }
      if (st === "off") fl.setSuppressed(true);
      else { fl.setSuppressed(false); if (!fl.isOn) fl.cycle(); }
      return { isOn: fl.isOn, beam: fl.beam.enabled };
    }, state);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(1)))));
    await new Promise((r) => setTimeout(r, 300));
    const readback = await page.evaluate(() => { const fl = window.__nightfall.flashlight; return { isOn: fl.isOn, beam: fl.beam.enabled, ts: window.__nightfall.app.timeScale }; });
    const path = `${OUT}/row-${room}-${state}.${process.env.SHOT_JPEG ? "jpg" : "png"}`;
    if (process.env.CANVAS_SHOT) {
      // The compositor path has become unusably slow on this box, so take the picture from inside
      // the page: the canvas is read in the app's own postrender hook, where the frame it just drew
      // is still the canvas contents. No CDP round trip, no compositor.
      const t0 = Date.now();
      const MIME = process.env.SHOT_JPEG ? "image/jpeg" : "image/png";
      const shot = await page.evaluate((MIME) => new Promise((res) => {
        const nf = window.__nightfall;
        const canvas = document.querySelector("canvas");
        const once = () => {
          nf.app.off("postrender", once);
          try { res({ url: canvas.toDataURL(MIME, MIME === "image/jpeg" ? 0.92 : undefined), frame: nf.app.frame }); }
          catch (e) { res({ error: String(e) }); }
        };
        nf.app.on("postrender", once);
        nf.app.renderNextFrame = true;
        setTimeout(() => res({ timeout: true, frame: nf.app.frame }), 25000);
      }), MIME);
      if (shot && shot.url) {
        fs.writeFileSync(path, Buffer.from(shot.url.split(",")[1], "base64"));
        const stats = await page.evaluate(() => {
          const st = window.__nightfall.app.stats;
          return { drawCalls: st.drawCalls && st.drawCalls.total, tris: st.frame && st.frame.triangles, ms: st.frame && Math.round(st.frame.ms * 10) / 10 };
        });
        const renderFacts = await page.evaluate(() => {
          try {
            const nf = window.__nightfall;
            const c = document.querySelector("canvas");
            return { tier: nf.render.currentTier, css: `${c.clientWidth}x${c.clientHeight}`, canvas: `${c.width}x${c.height}`, dpr: window.devicePixelRatio };
          } catch (e) { return { error: String(e) }; }
        });
        log(`${room} CANVAS_SHOT wrote ${path} frame=${shot.frame} in ${Date.now() - t0}ms ${JSON.stringify(renderFacts)} stats=${JSON.stringify(stats)}`);
        writeMeta(path, {
          frame: path, room, head: HEAD, dirtyFiles: DIRTY, startedAt: STARTED, shotAt: new Date().toISOString(),
          pose: OVERRIDE ?? POSES[room] ?? null,
          poseSource: process.env.POSE_OVERRIDE ? "POSE_OVERRIDE" : "room default",
          render: renderFacts, stats, subject: subject.valid ? subject : { invalid: true }, module: moduleStamp
        });
        if (process.env.FLOORPROBE) {
          const dump = await page.evaluate(() => {
            const nf = window.__nightfall;
            const pc = nf.pc;
            const out = {};
            const all = [];
            nf.app.root.forEach((n) => {
              const mi = n.render && n.render.meshInstances && n.render.meshInstances[0];
              if (mi && /floor/i.test(n.name)) {
                const vb = mi.mesh && mi.mesh.vertexBuffer;
                all.push({ name: n.name, verts: vb ? vb.numVertices : null, mat: mi.material && mi.material.name });
              }
            });
            out.allFloors = all;
            for (const name of ["Floor_Main", "Floor_Corridor"]) {
              const e = nf.app.root.findByName(name);
              const mi = e && e.render && e.render.meshInstances && e.render.meshInstances[0];
              const vb = mi && mi.mesh && mi.mesh.vertexBuffer;
              const fmt = vb && vb.format;
              out[name] = mi ? {
                verts: vb ? vb.numVertices : null,
                hasColor: fmt ? fmt.hasColor : null,
                elements: fmt ? fmt.elements.map((el) => el.name + ":" + el.numComponents) : null,
                material: mi.material && mi.material.name,
                vcolFlag: mi.material ? mi.material.diffuseVertexColor : null,
                vcolorDefine: pc.SHADERDEF_VCOLOR ? ((mi._shaderDefs & pc.SHADERDEF_VCOLOR) !== 0) : "no-const",
                vcolorConst: pc.SHADERDEF_VCOLOR ?? null,
                shaderDefsPrivate: mi._shaderDefs ?? null,
                shaderDefsPublic: mi.shaderDefs ?? null,
                batchGroup: e.render.batchGroupId
              } : "missing";
            }
            return out;
          });
          log(`${room} FLOORPROBE ${JSON.stringify(dump)}`);
        }

      } else {
        log(`${room} CANVAS_SHOT failed ${JSON.stringify(shot)} after ${Date.now() - t0}ms`);
      }
      continue;
    }
    if (FAST) { const wrote = await captureFast(path); log(`fast wrote ${wrote}`); }
    else {
      // page.screenshot costs about 25 s per frame in this build; the renderer's own surface capture
      // is the same pixels without the compositor round trip, which is the difference between a
      // room-state fitting in one call and not.
      // Ask for a frame before asking for a picture. With the clock frozen the app renders on
      // demand, and a capture that lands between renders waits for a frame that never comes.
      await page.evaluate(() => { try { window.__nightfall.app.renderNextFrame = true; } catch (e) { /* ignore */ } });
      const cdp = await page.createCDPSession();
      const shot = await cdp.send("Page.captureScreenshot", { format: "png", fromSurface: false, captureBeyondViewport: false });
      fs.writeFileSync(path, Buffer.from(shot.data, "base64"));
      await cdp.detach();
    }
    log(`wrote ${path} set=${JSON.stringify(set)} readback=${JSON.stringify(readback)} frame=${subject.valid ? "VALID" : "INVALID"} subject=${JSON.stringify(subject.centre)} h=${subject.h}px`);
  }
  if (FREEZE) await page.evaluate(() => { window.__nightfall.app.timeScale = 1; });
}
await browser.close();
log("done");
