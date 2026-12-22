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
await new Promise(r => setTimeout(r, 1200));
const db = (x) => (x > 0 ? Number((20 * Math.log10(x)).toFixed(1)) : -120);
const rows = await page.evaluate(async () => {
  const n = window.__nightfall, ctx = n.audio.context;
  for (const name of ["voice", "ambience", "footsteps", "cues"]) { const b = n.audio.bus(name); if (b) b.gain.value = 0; }
  const l = ctx.listener;
  const L = [l.positionX.value, l.positionY.value, l.positionZ.value];
  const out = [];
  for (const d of [0, 3, 8, 21]) {
    // the same settings MonsterVoices uses, into the same bus
    const panner = ctx.createPanner();
    panner.panningModel = "HRTF"; panner.distanceModel = "inverse";
    panner.refDistance = 5; panner.maxDistance = 55; panner.rolloffFactor = 0.9;
    panner.positionX.value = L[0]; panner.positionY.value = L[1]; panner.positionZ.value = L[2] - d;
    const gain = ctx.createGain(); gain.gain.value = 1;
    const osc = ctx.createOscillator(); osc.type = "sine"; osc.frequency.value = 300;
    gain.connect(panner); panner.connect(n.audio.bus("monsters"));
    osc.connect(gain);
    const a = ctx.createAnalyser(); a.fftSize = 1024; n.audio.connectTap(a);
    const buf = new Float32Array(1024);
    osc.start();
    let peak = 0; const t0 = performance.now();
    while (performance.now() - t0 < 400) { a.getFloatTimeDomainData(buf); for (const v of buf) peak = Math.max(peak, Math.abs(v)); await new Promise(r => setTimeout(r, 10)); }
    osc.stop(); a.disconnect();
    out.push({ d, peak });
    await new Promise(r => setTimeout(r, 120));
  }
  return { L, out };
});
log("listener", JSON.stringify(rows.L));
for (const r of rows.out) log("monster-style panner at", String(r.d).padStart(2), "m:", db(r.peak));
await browser.close();
