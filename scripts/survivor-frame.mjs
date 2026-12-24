/**
 * A frame of the survivor in the game, from two sides, with the numbers beside it.
 *
 * Every survivor judgement tonight was a Blender render in a stand-in corridor at 16-18 luma on
 * the walls. The game's own corridor lights the player to a chest mean near 67 at the shipping
 * torch, so the mock cannot say whether the material work reads. This puts the real follow camera
 * behind and in front of the real player rig at the shipping 3.46 m, under the torch, in the
 * undercroft corridor, and reports three pixel means per frame: his chest, the wall beside him and
 * the wall behind him, each sampled through the camera's own projection rather than by eye.
 *
 *   node scripts/survivor-frame.mjs [--dir dist-harness] [--port 4181] [--prefix /downloads/survivor]
 *
 * The follow camera is disabled for the shot and the camera is placed by hand: the point is a
 * fixed distance, not whatever the follow camera does on the frame. The player rig itself is
 * untouched - same model, same materials, same lighting path as a real frame.
 */
import puppeteer from "puppeteer-core";
import sharp from "sharp";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const DIR = path.resolve(arg("dir", "dist-harness"));
const PORT = Number(arg("port", "4181"));
const PREFIX = arg("prefix", "/downloads/survivor");

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary",
  ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent((req.url ?? "/").split("?")[0]);
  const file = path.join(DIR, rel === "/" ? "index.html" : rel);
  if (!file.startsWith(DIR)) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    const body = await readFile(path.join(DIR, "index.html"));
    res.writeHead(200, { "content-type": "text/html" });
    res.end(body);
  }
});
await new Promise((resolve) => server.listen(PORT, "127.0.0.1", resolve));

/** Mean luma over a square window of the rendered frame, centred on a screen point. */
async function windowMean(file, point, half) {
  if (!point) return null;
  const meta = await sharp(file).metadata();
  const left = Math.max(0, Math.min(meta.width - 1, Math.round(point.x) - half));
  const top = Math.max(0, Math.min(meta.height - 1, Math.round(point.y) - half));
  const width = Math.min(meta.width - left, half * 2 + 1);
  const height = Math.min(meta.height - top, half * 2 + 1);
  const stats = await sharp(file).extract({ left, top, width, height }).greyscale().stats();
  return { mean: +stats.channels[0].mean.toFixed(1), px: [left, top, width, height] };
}

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage",
    "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"]
});
try {
  const page = await browser.newPage();
  await page.setViewport({ width: Number(arg("w","720")), height: Number(arg("h","405")), deviceScaleFactor: 1 });
  await page.setCacheEnabled(false);
  page.on("console", (m) => { if (m.type() === "error") console.log("console:", m.text().slice(0, 160)); });
  page.on("pageerror", (e) => console.log("pageerror:", e.message.slice(0, 160)));
  const cdp = await page.createCDPSession();
  await cdp.send("Network.setBypassServiceWorker", { bypass: true }).catch(() => {});
  await page.goto(`http://127.0.0.1:${PORT}/?survivor=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.player", { timeout: 30000 }).catch(() => {});

  const results = {};
  const only = arg("side", "");
  for (const side of only ? [only] : ["behind", "front"]) {
    const shot = await page.evaluate(({ side }) => {
      const nf = window.__nightfall;
      const px = 0;
      const floorY = -3.2;
      const pz = -24;
      nf.player.setPosition(px, floorY + 0.9, pz);
      nf.followCamera.update = () => {};
      const fl = nf.flashlight;
      fl.acquire();
      fl.setSuppressed(false);
      if (!fl.isOn) fl.cycle();
      // "behind" is +z of the player, "front" is -z, in the undercroft corridor. Which one is his
      // back depends on the model's facing, so the forward vector is reported with the frame.
      const dz = side === "behind" ? 3.46 : -3.46;
      const chest = { x: px, y: floorY + 0.9 + 0.55, z: pz };
      nf.camera.setPosition(px, floorY + 0.9 + 0.9, pz + dz);
      nf.camera.lookAt(new nf.pc.Vec3(chest.x, chest.y, chest.z));
      for (const el of document.querySelectorAll("#chapter-card, #story-overlay, #voice-line, #hud")) {
        el.style.setProperty("display", "none", "important");
        el.style.setProperty("visibility", "hidden", "important");
      }
      for (let i = 0; i < 120; i += 1) nf.step(1 / 60, 2);
      // Project through the camera's own view-projection matrix rather than worldToScreen: that
      // helper returned the same point for three different world positions, which produced three
      // identical means and looked like a measurement.
      const canvas = nf.app.graphicsDevice.canvas;
      const w = canvas.clientWidth || canvas.width;
      const h = canvas.clientHeight || canvas.height;
      const vp = nf.camera.camera.viewProjectionMatrix;
      const project = (v) => {
        const x = vp.data[0] * v.x + vp.data[4] * v.y + vp.data[8] * v.z + vp.data[12];
        const y = vp.data[1] * v.x + vp.data[5] * v.y + vp.data[9] * v.z + vp.data[13];
        const wc = vp.data[3] * v.x + vp.data[7] * v.y + vp.data[11] * v.z + vp.data[15];
        const ndcX = x / (wc || 1e-6);
        const ndcY = y / (wc || 1e-6);
        return { x: (ndcX * 0.5 + 0.5) * w, y: (1 - (ndcY * 0.5 + 0.5)) * h, w: wc };
      };
      let meshes = 0;
      const materials = new Set();
      nf.player.root?.forEach?.((node) => {
        if (node.render?.meshInstances) {
          meshes += node.render.meshInstances.length;
          for (const instance of node.render.meshInstances) materials.add(instance.material?.name ?? "?");
        }
      });
      const forward = nf.player.root?.forward ? nf.player.root.forward.clone() : null;
      return {
        torch: fl.isOn,
        forward: forward ? [+forward.x.toFixed(2), +forward.y.toFixed(2), +forward.z.toFixed(2)] : null,
        camera: nf.camera.getPosition().toArray().map((v) => +v.toFixed(2)),
        chest: project(chest),
        wallBeside: project({ x: px + 1.4, y: chest.y, z: pz }),
        wallBehind: project({ x: px, y: chest.y, z: pz + dz * 0.9 }),
        meshes,
        materials: [...materials].sort()
      };
    }, { side });

    await new Promise((resolve) => setTimeout(resolve, 1400));
    const file = `${PREFIX}-${side}.png`;
    await page.screenshot({ path: file, captureBeyondViewport: false });
    results[side] = {
      file,
      torch: shot.torch,
      forward: shot.forward,
      camera: shot.camera,
      meshes: shot.meshes,
      materials: shot.materials,
      chest: await windowMean(file, shot.chest, 6),
      wallBeside: await windowMean(file, shot.wallBeside, 4),
      wallBehind: await windowMean(file, shot.wallBehind, 4)
    };
  }
  console.log(JSON.stringify(results, null, 2));
} finally {
  await browser.close();
  server.close();
}
