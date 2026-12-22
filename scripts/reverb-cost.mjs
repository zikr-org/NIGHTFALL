import puppeteer from "puppeteer-core";
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox","--disable-dev-shm-usage","--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
await page.goto("about:blank");
const out = await page.evaluate(async () => {
  const SR = 48000;
  function impulse(ctx, seconds, decay) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < len; i++) { const t = i / len; d[i] = (Math.random()*2-1) * Math.pow(1-t, decay); }
    }
    return b;
  }
  async function run(spaceSeconds, count, seconds = 20) {
    const ctx = new OfflineAudioContext(2, SR*seconds, SR);
    const master = ctx.createGain(); master.connect(ctx.destination);
    // a noise-ish source so the convolver has real work to do
    const src = ctx.createBufferSource();
    const nb = ctx.createBuffer(1, SR*seconds, SR);
    const nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = (Math.random()*2-1) * 0.3;
    src.buffer = nb;
    const inGain = ctx.createGain(); inGain.gain.value = 0.3;
    src.connect(inGain);
    for (let i = 0; i < count; i++) {
      const conv = ctx.createConvolver();
      conv.buffer = impulse(ctx, spaceSeconds, 2.4);
      const g = ctx.createGain(); g.gain.value = 0.5;
      inGain.connect(conv); conv.connect(g); g.connect(master);
    }
    src.start(0);
    const t0 = performance.now();
    await ctx.startRendering();
    return performance.now() - t0;
  }
  const r = [];
  for (const [label, secs, count] of [["1 conv 1.6s", 1.6, 1], ["2 conv 1.6+3.4s", 3.4, 2], ["1 conv 3.4s", 3.4, 1]]) {
    const ms = await run(secs, count);
    r.push({ label, ms: Math.round(ms), pctOfRealTime: +(100*ms/(20000)).toFixed(1) });
  }
  const bytes = (s) => Math.round(s*48000*2*4/1024);
  return { r, memKB: { corridor_1_6: bytes(1.6), garage_3_4: bytes(3.4), stairwell_2_6: bytes(2.6) } };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
