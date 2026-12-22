import puppeteer from "puppeteer-core";
const log = (...a) => console.log(new Date().toISOString().slice(11,19), ...a);
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox","--disable-dev-shm-usage","--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
await page.goto("about:blank");
const out = await page.evaluate(async (DECAY) => {
  window.__decay = DECAY;
  const ctx = new AudioContext(); await ctx.resume();
  const sr = ctx.sampleRate, len = Math.floor(sr * 3.4);
  const ir = ctx.createBuffer(2, len, sr);
  // the same envelope the game builds: noise (1-t)^1.5, levelled to 0.09 RMS, plus late taps
  const DECAY = Number(window.__decay || 1.5);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    let sum = 0;
    for (let i = 0; i < len; i++) { const t = i / len; d[i] = (Math.random()*2-1) * Math.pow(1-t, DECAY); }
    for (let i = 0; i < Math.floor(sr*0.3); i++) sum += d[i]*d[i];
    const scale = 0.09 / Math.sqrt(sum / Math.floor(sr*0.3));
    for (let i = 0; i < len; i++) d[i] *= scale;
    for (const [time, gain] of [[0.018,0.62],[0.31,0.5],[0.62,0.28],[0.95,0.12],[1.35,0.06]]) {
      const idx = Math.floor(time * sr); if (idx < len) d[idx] += (c === 0 ? 1 : -1) * gain;
    }
  }
  const conv = ctx.createConvolver(); conv.normalize = false; conv.buffer = ir;
  const master = ctx.createGain(); master.gain.value = 1; conv.connect(master); master.connect(ctx.destination);
  const analyser = ctx.createAnalyser(); analyser.fftSize = 1024; master.connect(analyser);
  const click = ctx.createBuffer(1, 2, sr); click.getChannelData(0)[0] = 0.7;
  const src = ctx.createBufferSource(); src.buffer = click; src.connect(conv);
  const buf = new Float32Array(1024);
  const bins = new Array(17).fill(0);
  const t0 = performance.now();
  src.start(0);
  await new Promise((resolve) => {
    const tick = () => {
      const t = performance.now() - t0;
      analyser.getFloatTimeDomainData(buf);
      let p = 0; for (const v of buf) p = Math.max(p, Math.abs(v));
      const idx = Math.min(bins.length - 1, Math.floor(t / 200));
      bins[idx] = Math.max(bins[idx], p);
      if (t < 3400) setTimeout(tick, 8); else resolve();
    };
    tick();
  });
  await ctx.close();
  return bins.map(v => v > 0 ? +(20*Math.log10(v)).toFixed(1) : -120);
}, Number(process.env.DECAY || 1.5));
log("decay", process.env.DECAY || 1.5, "bins:", JSON.stringify(out));
await browser.close();
