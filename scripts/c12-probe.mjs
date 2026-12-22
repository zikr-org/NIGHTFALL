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
await new Promise(r => setTimeout(r, 1500));
await page.evaluate(() => {
  const n = window.__nightfall, ctx = n.audio.context;
  for (const name of ["voice", "ambience", "monsters", "footsteps"]) { const b = n.audio.bus(name); if (b) b.gain.value = 0; }
  window.__bins = (totalMs, binMs) => {
    const a = ctx.createAnalyser(); a.fftSize = 1024; n.audio.connectWetTap(a);
    const fft = ctx.createAnalyser(); fft.fftSize = 4096; n.audio.connectWetTap(fft);
    const spec = new Float32Array(fft.frequencyBinCount);
    const hz = (i) => i * ctx.sampleRate / fft.fftSize;
    const bandPeak = { low: -200, high: -200 };
    const dry = ctx.createAnalyser(); dry.fftSize = 1024; n.audio.connectTap(dry);
    const buf = new Float32Array(1024), dbuf = new Float32Array(1024);
    const bins = new Array(Math.ceil(totalMs / binMs)).fill(0);
    let dryPeak = 0;
    const t0 = performance.now();
    return new Promise((resolve) => {
      const tick = () => {
        const t = performance.now() - t0;
        const i = Math.min(bins.length - 1, Math.floor(t / binMs));
        a.getFloatTimeDomainData(buf); dry.getFloatTimeDomainData(dbuf);
        let p = 0; for (const v of buf) p = Math.max(p, Math.abs(v));
        for (const v of dbuf) dryPeak = Math.max(dryPeak, Math.abs(v));
        bins[i] = Math.max(bins[i], p);
        fft.getFloatFrequencyData(spec);
        for (let k = 1; k < spec.length; k += 1) {
          const f = hz(k);
          if (f > 100 && f < 400) bandPeak.low = Math.max(bandPeak.low, spec[k]);
          if (f > 2000 && f < 5000) bandPeak.high = Math.max(bandPeak.high, spec[k]);
        }
        if (t < totalMs) setTimeout(tick, 10); else { a.disconnect(); fft.disconnect(); dry.disconnect(); resolve({ bins, dryPeak, bandPeak }); }
      };
      tick();
    });
  };
  window.__room = async (space, cue) => {
    const original = n.soundscape.setSpace.bind(n.soundscape);
    n.soundscape.setSpace = () => {};
    n.audio.setSpace(space);
    await new Promise(r => setTimeout(r, 900));
    const p = window.__bins(1600, 200);
    if (cue === "room-pipe") n.soundscape.playCueAt(cue, { x: 5.2, y: 2.4, z: -2.4 });
    else n.soundscape.playCue(cue);
    const r = await p;
    n.soundscape.setSpace = original;
    return r;
  };
});
const db = (x) => (x > 0 ? Number((20 * Math.log10(x)).toFixed(1)) : -120);
for (const [space, cue] of [["corridor", "torch-on"], ["tile", "torch-on"], ["tile", "room-pipe"], ["tile", "room-tile"]]) {
  const r = await page.evaluate((space, cue) => window.__room(space, cue), space, cue);
  log(space.padEnd(9), cue.padEnd(11), "dry", db(r.dryPeak), "bins", JSON.stringify(r.bins.map(db)),
      "| 2-5k minus 100-400 Hz:", (r.bandPeak.high - r.bandPeak.low).toFixed(1));
}
await browser.close();
