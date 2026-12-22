import puppeteer from "puppeteer-core";
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox","--disable-dev-shm-usage","--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
await page.goto("about:blank");
const out = await page.evaluate(async () => {
  const results = [];
  for (const model of ["HRTF", "equalpower"]) {
    for (const dist of [4, 8, 21]) {
      const ctx = new AudioContext();
      await ctx.resume();
      const osc = ctx.createOscillator(); osc.type = "sine"; osc.frequency.value = 300;
      const panner = ctx.createPanner();
      panner.panningModel = model; panner.distanceModel = "linear";
      panner.refDistance = 6; panner.maxDistance = 60; panner.rolloffFactor = 0.55;
      panner.positionX.value = 0; panner.positionY.value = 0; panner.positionZ.value = dist;
      const analyser = ctx.createAnalyser(); analyser.fftSize = 1024;
      osc.connect(panner); panner.connect(analyser); analyser.connect(ctx.destination);
      osc.start();
      await new Promise(r => setTimeout(r, 200));
      const buf = new Float32Array(1024); let peak = 0;
      for (let i = 0; i < 6; i++) { analyser.getFloatTimeDomainData(buf); for (const v of buf) peak = Math.max(peak, Math.abs(v)); await new Promise(r => setTimeout(r, 30)); }
      results.push({ model, dist, db: peak > 0 ? +(20*Math.log10(peak)).toFixed(1) : -120 });
      osc.stop(); await ctx.close();
    }
  }
  return results;
});
console.log(JSON.stringify(out));
await browser.close();
