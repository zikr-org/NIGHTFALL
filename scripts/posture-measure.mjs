/** Does the posture table move a bone in a real frame?
 *  Real requestAnimationFrame frames only: nf.step() does not fire the prerender hook.
 *  A: hook neutered, frames run, read the clip value. B: bookkeeping zeroed, hook restored, one
 *  real frame, read. C: a second real frame, read. The bone is never hand-set to anything. */
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const DIR = path.resolve("dist-harness");
const PORT = 4193;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  const rel = decodeURIComponent((req.url ?? "/").split("?")[0]);
  const file = path.join(DIR, rel === "/" ? "index.html" : rel);
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }); res.end(b); }
  catch { const b = await readFile(path.join(DIR, "index.html")); res.writeHead(200, { "content-type": "text/html" }); res.end(b); }
});
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 270 });
  await page.goto(`http://127.0.0.1:${PORT}/?pm=${Date.now()}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 60000 });
  const out = await page.evaluate(async () => {
    const nf = window.__nightfall;
    const models = nf.monsters.models;
    const entries = [...models.loaded.values()];
    const entry = entries.find((e) => e.id === "presence") ?? entries[0];
    if (!entry) return { error: "no loaded monster" };
    const off = entry.pose.find((o) => /Spine2/i.test(o.bone.name)) ?? entry.pose[0];
    if (!off) return { error: "no posture offset on this creature", id: entry.id, ids: entries.map((e) => e.id) };
    const read = () => { const v = off.bone.getLocalEulerAngles(); return [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)]; };
    const raf = (n) => new Promise((res) => { let i = 0; const tick = () => { i += 1; if (i >= n) res(); else requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
    const original = nf.monsters.applyPosture;
    let hookCalls = 0;
    nf.monsters.applyPosture = () => { hookCalls += 1; };
    await raf(12);
    const clip = read();
    off.applied = [0, 0, 0];
    nf.monsters.applyPosture = () => { hookCalls += 1; original.call(nf.monsters); };
    const beforeFirst = read();
    await raf(1);
    const firstFrame = read();
    await raf(1);
    const secondFrame = read();
    nf.monsters.applyPosture = original;
    return { ids: entries.map((e) => e.id), id: entry.id, bone: off.bone.name, euler: off.euler, clip, beforeFirst, firstFrame, secondFrame, hookCalls };
  });
  console.log(JSON.stringify(out, null, 2));
} finally { await browser.close(); server.close(); }
