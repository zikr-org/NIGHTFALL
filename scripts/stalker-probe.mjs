import puppeteer from "puppeteer-core";
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
await page.setViewport({ width: 844, height: 390 });
await page.goto("http://127.0.0.1:5173/", { waitUntil: "networkidle2", timeout: 90000 });
await page.waitForFunction("window.__nightfall && window.__nightfall.audio", { timeout: 90000 });
await page.mouse.click(420, 200);
await page.evaluate(async () => { await window.__nightfall.audio.unlock(); });
await page.waitForFunction("window.__nightfall.audio.isReady", { timeout: 20000 });
await new Promise(r => setTimeout(r, 2500));
await page.evaluate(() => {
  const ctx = window.__nightfall.audio.context;
  const analyser = ctx.createAnalyser(); analyser.fftSize = 2048;
  window.__nightfall.audio.connectTap(analyser);
  window.__p = { analyser, buf: new Float32Array(2048), run(ms) { return new Promise((res) => { const t0 = performance.now(); const out = [];
    const tick = () => { analyser.getFloatTimeDomainData(this.buf); let p = 0; for (const v of this.buf) { const a = Math.abs(v); if (a > p) p = a; } out.push(p);
      if (performance.now() - t0 < ms) setTimeout(tick, 25); else res(out); }; tick(); }); } };
});
const db = (v) => (v > 0 ? 20 * Math.log10(v) : -120);
const extra = await page.evaluate(() => { const e = window.__nightfall.monsters.extraVoices[0]; return e ? { id: e.id, motion: e.motion, active: e.active, distance: Number(e.distance.toFixed(1)) } : null; });
console.log("extraVoices[0]:", JSON.stringify(extra));
await page.evaluate(() => { window.__nightfall.audio.duck("ambience", 0.02, 20); });
const cuePeaks = await page.evaluate(() => { window.__nightfall.monsters.voices.cue("stalker", "scare"); return window.__p.run(2000); });
console.log("stalker scare cue peak", db(Math.max(...cuePeaks)).toFixed(1), "dBFS");
const stepPeaks = await page.evaluate(() => { window.__nightfall.monsters.voices.cue("stalker", "notice"); return window.__p.run(2000); });
console.log("stalker notice cue peak", db(Math.max(...stepPeaks)).toFixed(1), "dBFS");
await browser.close();
