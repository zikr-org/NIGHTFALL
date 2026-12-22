import puppeteer from "puppeteer-core";
const log = (...a) => console.log(new Date().toISOString().slice(11,19), ...a);
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
page.on("pageerror", (e) => log("PAGE ERROR:", e.message));
await page.setViewport({ width: 320, height: 200 });
await page.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded", timeout: 90000 });
await page.waitForFunction("window.__nightfall && window.__nightfall.audio", { timeout: 60000 });
await page.mouse.click(300, 190);
await page.evaluate(async () => { await window.__nightfall.audio.unlock(); });
await page.waitForFunction("window.__nightfall.audio.isReady", { timeout: 20000 });
await page.waitForFunction("window.__nightfall.monsters && window.__nightfall.monsters.voices", { timeout: 20000 });
await new Promise(r => setTimeout(r, 1200));
const db = (x) => (x > 0 ? Number((20 * Math.log10(x)).toFixed(1)) : -120);
const measure = (distance) => page.evaluate(async (distance) => {
  const n = window.__nightfall, ctx = n.audio.context;
  if (!n.monsters || !n.monsters.voices) return { error: "missing monsters", keys: Object.keys(n), monsters: typeof n.monsters };
  for (const name of ["voice", "ambience", "footsteps", "cues"]) { const b = n.audio.bus(name); if (b) b.gain.value = 0; }
  const l = ctx.listener;
  const L = { x: l.positionX.value, y: l.positionY.value, z: l.positionZ.value };
  const state = { id: "presence", position: new n.pc.Vec3(L.x, L.y, L.z - distance), motion: "move", footfallInterval: 2.2, distance, active: true };
  const a = ctx.createAnalyser(); a.fftSize = 2048; n.audio.connectTap(a);
  const buf = new Float32Array(2048);
  const spec = new Float32Array(a.frequencyBinCount);
  const hz = (i) => i * ctx.sampleRate / a.fftSize;
  const bands = () => {
    a.getFloatFrequencyData(spec);
    let sub = -120, mid = -120;
    for (let i = 1; i < spec.length; i++) {
      const f = hz(i);
      if (f > 25 && f < 60) sub = Math.max(sub, spec[i]);
      if (f > 700 && f < 1600) mid = Math.max(mid, spec[i]);
    }
    return { sub, mid };
  };
  const run = async (ms, trigger) => {
    let sum = 0, count = 0; let band = { sub: -120, mid: -120 };
    const t0 = performance.now();
    if (trigger) n.monsters.voices.update(0.016, [state]);
    while (performance.now() - t0 < ms) {
      a.getFloatTimeDomainData(buf);
      for (const v of buf) { sum += v * v; count += 1; }
      const b = bands(); band.sub = Math.max(band.sub, b.sub); band.mid = Math.max(band.mid, b.mid);
      await new Promise(r => setTimeout(r, 25));
    }
    return { rms: Math.sqrt(sum / Math.max(1, count)), band };
  };
  // the mute click from muting the other buses lands before the window opens, and the previous
  // measurement's drone burst has a 2.6 s tail that must not leak into this one
  await new Promise(r => setTimeout(r, 3000));
  const quiet = await run(400, false);
  const drag = await run(900, true);      // the drag and breath fire on the first update
  const drone = await run(1200, false);   // then what is left is the held drone
  a.disconnect();
  n.monsters.voices.update(0.016, [{ ...state, active: false }]);
  return { quiet, drag, drone };
}, distance);
for (const d of [3, 10]) {
  const r = await measure(d);
  if (r.error) { log("probe error:", JSON.stringify(r)); continue; }
  log("presence at", String(d).padStart(2), "m  quiet", db(r.quiet.rms), " drag", db(r.drag.rms), " drone", db(r.drone.rms),
      "| mid band drag", r.drag.band.mid.toFixed(1), "drone", r.drone.band.mid.toFixed(1));
}
await browser.close();
