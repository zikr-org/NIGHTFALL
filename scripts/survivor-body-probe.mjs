/**
 * Is the survivor's body actually in the scene, and does the runtime load its GLB?
 *
 *   node scripts/survivor-body-probe.mjs dir:/built-dir
 *
 * The player body is PlayerRig: an imported GLB at PLAYER_MODEL_URL with the procedural body as the
 * fallback, hidden only once the model is in the scene. So "is it loaded" is answerable from the
 * scene: count mesh instances under the player entity, and name what is under it.
 */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const dir = process.argv[2].slice(4);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".webp": "image/webp" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent(req.url.split("?")[0]);
  const file = path.join(dir, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { res.writeHead(404); res.end("no"); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
const page = await browser.newPage();
await page.setViewport({ width: 256, height: 384, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const requests = [];
const failures = [];
const errors = [];
page.on("requestfailed", (r) => { if (/glb/i.test(r.url())) failures.push({ url: r.url().split("/").pop(), error: r.failure()?.errorText }); });
page.on("response", (r) => { if (/glb/i.test(r.url())) requests.push({ file: r.url().split("/").pop(), status: r.status() }); });
page.on("pageerror", (e) => errors.push(e.message.slice(0, 120)));
page.on("console", (m) => { if (m.type() === "error" || /survivor|glb|meshopt/i.test(m.text())) errors.push(`console: ${m.text().slice(0, 140)}`); });
await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: "domcontentloaded", timeout: 40000 });
for (let i = 0; i < 200; i++) {
  if (await page.evaluate(() => Boolean(window.__nightfall?.interactions)).catch(() => false)) break;
  await new Promise((r) => setTimeout(r, 250));
}
await page.keyboard.press("Space");
// The import is async, so give it the same settle the other probes give a model.
await page.evaluate(async () => { const nf = window.__nightfall; for (let i = 0; i < 120; i++) nf.step(1 / 60, 2); });
await new Promise((r) => setTimeout(r, 3000));

const out = await page.evaluate(() => {
  const nf = window.__nightfall;
  const player = nf.player;
  const walk = (entity, depth = 0, acc = { meshes: 0, names: [], materials: new Set() }) => {
    if (entity.render?.meshInstances) {
      acc.meshes += entity.render.meshInstances.length;
      for (const instance of entity.render.meshInstances) acc.materials.add(instance.material?.name ?? "?");
    }
    for (const child of entity.children ?? []) walk(child, depth + 1, acc);
    if (depth < 2) acc.names.push(`${"  ".repeat(depth)}${entity.name || "(unnamed)"}`);
    return acc;
  };
  const acc = walk(player);
  const camera = nf.camera?.getPosition?.();
  const playerPosition = player.getPosition();
  return {
    playerChildren: player.children.map((c) => c.name),
    meshInstancesUnderPlayer: acc.meshes,
    materials: [...acc.materials].slice(0, 8),
    names: acc.names.slice(0, 14),
    cameraToPlayer: camera ? +camera.distance(playerPosition).toFixed(2) : "no camera",
    bodyOpacity: typeof player.children.length === "number" ? player.children.length : "?"
  };
});
console.log(`[survivor] build ${dir}`);
console.log(`[survivor] glb responses ${JSON.stringify(requests)}`);
console.log(`[survivor] glb failures ${JSON.stringify(failures)}`);
console.log(`[survivor] scene ${JSON.stringify(out)}`);
console.log(`errors ${JSON.stringify(errors.slice(0, 6))}`);
await browser.close(); server.close();
