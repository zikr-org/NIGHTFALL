import puppeteer from "puppeteer-core";
const log = (...a) => console.log(...a);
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
await new Promise(r => setTimeout(r, 1500));
const rows = await page.evaluate(async () => {
  const n = window.__nightfall, ctx = n.audio.context;
  for (const name of ["voice", "ambience", "footsteps", "cues"]) { const b = n.audio.bus(name); if (b) b.gain.value = 0; }
  const l = ctx.listener;
  const L = { x: l.positionX.value, y: l.positionY.value, z: l.positionZ.value };
  const fft = ctx.createAnalyser(); fft.fftSize = 8192; fft.smoothingTimeConstant = 0;
  n.audio.connectTap(fft);
  const spec = new Float32Array(fft.frequencyBinCount);
  const hz = (i) => i * ctx.sampleRate / fft.fftSize;
  const capture = async (ms, fire) => {
    const acc = new Float32Array(spec.length).fill(-200);
    const t0 = performance.now();
    if (fire) fire();
    while (performance.now() - t0 < ms) {
      fft.getFloatFrequencyData(spec);
      for (let i = 1; i < spec.length; i += 1) if (spec[i] > acc[i]) acc[i] = spec[i];
      await new Promise(r => setTimeout(r, 25));
    }
    let num = 0, den = 0, peak = -200, peakHz = 0;
    for (let i = 1; i < acc.length; i += 1) {
      const f = hz(i);
      if (f < 25 || f > 16000) continue;
      const power = Math.pow(10, acc[i] / 10);
      num += f * power; den += power;
      if (acc[i] > peak) { peak = acc[i]; peakHz = f; }
    }
    return { centroid: Math.round(num / Math.max(1e-9, den)), peakHz: Math.round(peakHz), peakDb: +peak.toFixed(1) };
  };
  const state = (id) => ({ id, position: new n.pc.Vec3(L.x, L.y, L.z - 3), motion: "move", footfallInterval: 2.2, distance: 3, active: true });
  const out = [];
  for (const id of ["stalker", "crawler", "presence", "nurse", "patient", "warden", "zombie"]) {
    const voices = n.monsters.voices;
    await new Promise(r => setTimeout(r, 900));
    const step = await capture(900, () => voices.update(0.016, [state(id)]));
    voices.update(0.016, [{ ...state(id), active: false }]);
    await new Promise(r => setTimeout(r, 1200));
    const notice = await capture(1100, () => voices.cue(id, "notice"));
    await new Promise(r => setTimeout(r, 900));
    out.push({ id, step, notice });
  }
  fft.disconnect();
  return out;
});
for (const r of rows) {
  log(r.id.padEnd(9), "step centroid", String(r.step.centroid).padStart(5), "Hz  dominant", String(r.step.peakHz).padStart(5), "Hz",
      " | notice centroid", String(r.notice.centroid).padStart(5), "Hz  dominant", String(r.notice.peakHz).padStart(5), "Hz");
}
await browser.close();
