/**
 * Where the crawler's drawn body meets the floor, in the built game.
 *
 * The content gate reports that his skinned rest bounds differ from his authored bounds by
 * 0.139 m on y. That number is a file fact; the player's question is a scene fact: in the
 * garage, in the pose he actually crawls in, does his body touch the ground, float above it,
 * or sink into it?
 *
 * So this measures it twice over, from two independent references:
 *   - the floor collider under him, from level.colliders, not from his own node;
 *   - the pixels: his silhouette (creature meshes hidden vs shown, shadows off in both passes
 *     so the diff is body and nothing else) against the projection of the floor point at his
 *     own x/z. A world point on the floor at his position projects exactly where his contact
 *     point belongs, so the row difference is his vertical offset at that depth, and the
 *     unprojection turns it back into metres.
 *
 * usage: node scripts/crawler-ground.mjs [out.png]
 */
import { launchGuarded, sweepStaleChrome } from "./lib/browser-guard.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

sweepStaleChrome({ quiet: true });
const DIR = path.resolve("dist-harness");
const PORT = 4341;
const OUT = process.argv[2] ?? "/downloads/crawler-ground.png";
const BUILD = execSync("git rev-parse --short HEAD").toString().trim();
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent((req.url ?? "/").split("?")[0]);
  const file = path.join(DIR, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); }
});
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await launchGuarded({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });

try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?cg=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 150000, polling: 500 });

  const res = await page.evaluate(async () => {
    const nf = window.__nightfall; const pc = nf.pc;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const body = nf.monsters.entityFor("crawler");
    if (!body) return { error: "no crawler entity" };
    try { nf.monsters.loadAll?.(); } catch (e) {}
    for (let i = 0; i < 160; i += 1) { if (nf.monsters.models.loaded.get("crawler")) break; await wait(250); }
    if (!nf.monsters.models.loaded.get("crawler")) {
      return { error: "crawler model never loaded", keys: [...nf.monsters.models.loaded.keys()],
        deferredCount: nf.monsters.models.deferredCount,
        failed: nf.monsters.models.failed ? [...nf.monsters.models.failed] : null,
        defs: nf.monsters.models.definitions.map((d) => d.id) };
    }
    const p0 = body.getPosition();
    // Stand the player in the garage near him so the director keeps him up.
    nf.player.setPosition(new pc.Vec3(p0.x + 0.6, p0.y + 0.9, p0.z + 3.6));
    nf.monsters.wake("crawler");
    let state = null; let clip = null;
    for (let i = 0; i < 120; i += 1) {
      nf.step(1 / 60, 2); await wait(12);
      const st = nf.monsters.status.find((e) => e.id === "crawler");
      state = st ? st.state : state;
      if (state && /crawl|chase|hunt/i.test(state)) break;
    }
    for (let i = 0; i < 10; i += 1) { nf.step(1 / 60, 2); await wait(12); }

    const entry = nf.monsters.models.loaded.get("crawler");
    const anims = entry?.anim ? Object.keys(entry.anim.animationsMap ?? {}) : [];
    clip = entry?.anim?.baseLayer?.activeStateName ?? null;
    const host = body.getPosition().clone();

    // The floor, from the level's own colliders: a box under him whose top is at or below his node.
    let floor = null;
    for (const c of nf.colliders ?? []) {
      const mn = c.min, mx = c.max;
      if (host.x < mn.x - 0.01 || host.x > mx.x + 0.01 || host.z < mn.z - 0.01 || host.z > mx.z + 0.01) continue;
      const top = mx.y;
      if (top > host.y + 0.06 || top < host.y - 1.5) continue;
      if (!floor || top > floor.y) floor = { y: top, name: c.name ?? null, box: [mn.x, mn.y, mn.z, mx.x, mx.y, mx.z].map((v) => +v.toFixed(2)) };
    }

    // The meshes that draw him, and their engine-side lowest point.
    const mis = [];
    entry.model.forEach((n) => { const r = n.render; if (r?.meshInstances) for (const mi of r.meshInstances) mis.push(mi); });
    let aabbMin = Infinity, boneMin = Infinity;
    for (const mi of mis) { if (mi.aabb) aabbMin = Math.min(aabbMin, mi.aabb.getMin().y); }
    entry.model.forEach((n) => { if (n.__isBone || /mixamorig|^[A-Z][a-z]+(Head|Leg|Arm|Spine|Foot|Hips)/.test(n.name || "")) boneMin = Math.min(boneMin, n.getWorldTransform().getTranslation(new pc.Vec3()).y); });

    // Frame him side-on, low, floor in shot.
    for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
      el.style.setProperty("display", "none", "important"); el.style.setProperty("visibility", "hidden", "important");
    }
    const fl = nf.flashlight; if (fl) { fl.acquire(); fl.setSuppressed(false); if (!fl.isOn) fl.cycle(); }
    nf.followCamera.update = () => {};
    const cam = nf.camera;
    try { if (cam.setFov) cam.setFov(34); } catch (e) {}
    const cx = host.x + 2.3, cy = (floor ? floor.y : host.y) + 0.62, cz = host.z;
    const tx = host.x, ty = (floor ? floor.y : host.y) + 0.22, tz = host.z;
    for (let i = 0; i < 2; i += 1) {
      cam.setPosition(cx, cy, cz); cam.lookAt(new pc.Vec3(tx, ty, tz));
      if (nf.flashlight?.light) nf.flashlight.light.intensity = 2.2;
      nf.step(1 / 60, 2); await wait(25);
    }
    nf.app.autoRender = false;
    const c = document.querySelector("canvas");
    const W = c.width, H = c.height;
    const off = document.createElement("canvas"); off.width = W; off.height = H;
    const ctx = off.getContext("2d", { willReadFrequently: true });
    const grab = () => { nf.app.render(); ctx.drawImage(c, 0, 0); return { url: c.toDataURL("image/png"), px: ctx.getImageData(0, 0, W, H).data }; };

    // Pass A: no creature, no creature shadow. Pass B: creature. Diff is body pixels only.
    const shadows = mis.map((mi) => mi.castShadow);
    for (const mi of mis) { mi.visible = false; mi.castShadow = false; }
    const a = grab();
    for (const mi of mis) mi.visible = true;
    const b = grab();
    for (let i = 0; i < mis.length; i += 1) mis[i].castShadow = shadows[i];

    // Body mask: changed pixels, largest connected-ish bottom row per column.
    let bottomRow = -1, bottomCol = -1, maskPixels = 0;
    const cols = new Array(W).fill(-1);
    for (let y = 0; y < H; y += 1) {
      for (let x = 0; x < W; x += 1) {
        const i = (y * W + x) * 4;
        const d = Math.abs(a.px[i] - b.px[i]) + Math.abs(a.px[i + 1] - b.px[i + 1]) + Math.abs(a.px[i + 2] - b.px[i + 2]);
        if (d > 10) { maskPixels += 1; cols[x] = y; if (y > bottomRow) { bottomRow = y; bottomCol = x; } }
      }
    }

    // Project the floor point at his own x/z, and unproject his bottom pixel at the same depth.
    const vp = new pc.Mat4(); vp.mul2(cam.camera.projectionMatrix, cam.camera.viewMatrix);
    const proj = (x, y, z) => {
      const v = new pc.Vec4(x, y, z, 1); const o = new pc.Vec4();
      vp.transformVec4(v, o);
      const nx = o.x / o.w, ny = o.y / o.w;
      return { col: (nx * 0.5 + 0.5) * W, row: (1 - (ny * 0.5 + 0.5)) * H, w: o.w };
    };
    const floorPt = proj(host.x, floor ? floor.y : host.y, host.z);
    const camPos = cam.getPosition(); const fwd = cam.forward;
    const depth = (host.x - camPos.x) * fwd.x + (host.z - camPos.z) * fwd.z + ((floor ? floor.y : host.y) - camPos.y) * fwd.y;
    const unproject = (col, row, d) => {
      const inv = new pc.Mat4(); inv.copy(vp).invert();
      const nx = (col / W) * 2 - 1, ny = 1 - (row / H) * 2;
      const near = new pc.Vec4(nx, ny, -1, 1); const far = new pc.Vec4(nx, ny, 1, 1);
      const n4 = new pc.Vec4(); const f4 = new pc.Vec4();
      inv.transformVec4(near, n4); inv.transformVec4(far, f4);
      const n = new pc.Vec3(n4.x / n4.w, n4.y / n4.w, n4.z / n4.w);
      const f = new pc.Vec3(f4.x / f4.w, f4.y / f4.w, f4.z / f4.w);
      const dir = f.sub(n).normalize();
      const t = d / dir.dot(new pc.Vec3(fwd.x, fwd.y, fwd.z));
      return n.add(dir.mul(t));
    };
    let pixelGap = null, worldGap = null, bottomWorldY = null;
    if (bottomRow >= 0 && floor) {
      pixelGap = +(floorPt.row - bottomRow).toFixed(1);           // >0: body stops above the floor line
      const p = unproject(bottomCol, bottomRow, depth);
      bottomWorldY = +p.y.toFixed(3);
      worldGap = +(p.y - floor.y).toFixed(3);
    }

    // Annotated frame: red = floor line at his x/z, green = lowest body pixel.
    const ann = document.createElement("canvas"); ann.width = W; ann.height = H;
    const actx = ann.getContext("2d");
    const img = new Image(); img.src = b.url; await new Promise((r) => { img.onload = r; });
    actx.drawImage(img, 0, 0);
    actx.lineWidth = 1;
    actx.strokeStyle = "#ff2d2d";
    actx.beginPath(); actx.moveTo(0, Math.round(floorPt.row) + 0.5); actx.lineTo(W, Math.round(floorPt.row) + 0.5); actx.stroke();
    actx.strokeStyle = "#2dff6a";
    actx.beginPath(); actx.moveTo(Math.max(0, bottomCol - 40), Math.round(bottomRow) + 0.5); actx.lineTo(Math.min(W, bottomCol + 40), Math.round(bottomRow) + 0.5); actx.stroke();
    actx.fillStyle = "#ffffff"; actx.font = "9px monospace";
    actx.fillText(`floor y=${(floor ? floor.y : 0).toFixed(3)} row ${floorPt.row.toFixed(1)}`, 4, Math.max(10, Math.round(floorPt.row) - 4));
    actx.fillText(`body bottom row ${bottomRow}  gap ${pixelGap} px / ${worldGap} m`, 4, Math.min(H - 4, Math.round(bottomRow) + 12));
    nf.app.autoRender = true;
    return { state, clip, anims, host: [+host.x.toFixed(2), +host.y.toFixed(3), +host.z.toFixed(2)], floor,
      aabbMinY: Number.isFinite(aabbMin) ? +aabbMin.toFixed(3) : null, boneMinY: Number.isFinite(boneMin) ? +boneMin.toFixed(3) : null,
      aabbGap: floor && Number.isFinite(aabbMin) ? +(aabbMin - floor.y).toFixed(3) : null,
      meshInstances: mis.length, maskPixels, bottomRow, bottomCol, floorRow: +floorPt.row.toFixed(1),
      pixelGap, worldGap, bottomWorldY, canvas: [W, H], cam: [+cx.toFixed(2), +cy.toFixed(2), +cz.toFixed(2)],
      png: ann.toDataURL("image/png") };
  });
  const { png, ...info } = res;
  console.log(`[crawler-ground] build ${BUILD} ${JSON.stringify(info)}`);
  if (png) { fs.writeFileSync(OUT, Buffer.from(png.split(",")[1], "base64")); console.log(`[crawler-ground] wrote ${OUT}`); }
} finally { await browser.close(); server.close(); }
