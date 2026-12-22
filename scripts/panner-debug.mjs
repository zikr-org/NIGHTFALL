import puppeteer from "puppeteer-core";
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
await page.setViewport({ width: 320, height: 200 });
await page.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded", timeout: 90000 });
await page.waitForFunction("window.__nightfall && window.__nightfall.audio", { timeout: 60000 });
await page.mouse.click(160, 100);
await page.evaluate(async () => { await window.__nightfall.audio.unlock(); });
await page.waitForFunction("window.__nightfall.audio.isReady", { timeout: 20000 });
await new Promise(r => setTimeout(r, 4000));
const result = await page.evaluate(async () => {
  const n = window.__nightfall;
  const ctx = n.audio.context;
  const analyser = ctx.createAnalyser(); analyser.fftSize = 2048;
  n.audio.connectTap(analyser);
  const buf = new Float32Array(2048);
  const peak = (ms) => new Promise((resolve) => { let p = 0; const t0 = performance.now();
    const tick = () => { analyser.getFloatTimeDomainData(buf); for (const v of buf) { const a = Math.abs(v); if (a > p) p = a; }
      if (performance.now() - t0 < ms) setTimeout(tick, 20); else resolve(20 * Math.log10(p + 1e-12)); }; tick(); });
  const cuesBus = n.audio.bus("cues");
  // A tone straight into the bus.
  const direct = (async () => { const p = peak(500);
    const osc = ctx.createOscillator(); osc.frequency.value = 880; const g = ctx.createGain(); g.gain.value = 0.2;
    osc.connect(g); g.connect(cuesBus); osc.start(); osc.stop(ctx.currentTime + 0.4); return p; })();
  const directDb = await direct;
  // The same tone through an HRTF panner placed 4 m away.
  const viaPanner = (async () => { const p = peak(500);
    const osc = ctx.createOscillator(); osc.frequency.value = 880; const g = ctx.createGain(); g.gain.value = 0.2;
    const pan = ctx.createPanner(); pan.panningModel = "HRTF"; pan.distanceModel = "inverse"; pan.refDistance = 9; pan.rolloffFactor = 0.35;
    if (pan.positionX) { pan.positionX.value = 4.2; pan.positionY.value = 1.5; pan.positionZ.value = 0; } else pan.setPosition(4.2, 1.5, 0);
    osc.connect(g); g.connect(pan); pan.connect(cuesBus); osc.start(); osc.stop(ctx.currentTime + 0.4); return p; })();
  const pannerDb = await viaPanner;
  const cueDb = await (async () => { const p = peak(1200); n.soundscape.playCueAt("c12-call", { x: 4.2, y: 1.5, z: 0 }); return p; })();
  return { directDb: Number(directDb.toFixed(1)), pannerDb: Number(pannerDb.toFixed(1)), cueDb: Number(cueDb.toFixed(1)) };
});
console.log(JSON.stringify(result));
await browser.close();
