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
  // active = fed real audio; idle = fed from a gain of 0 (what a crossfaded-out space is)
  async function run(activeSecs, idleSecs, seconds = 20) {
    const ctx = new OfflineAudioContext(2, SR*seconds, SR);
    const master = ctx.createGain(); master.connect(ctx.destination);
    const src = ctx.createBufferSource();
    const nb = ctx.createBuffer(1, SR*seconds, SR); const nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = (Math.random()*2-1) * 0.3;
    src.buffer = nb; src.start(0);
    const mk = (secs, gainValue) => {
      const g0 = ctx.createGain(); g0.gain.value = gainValue; src.connect(g0);
      const conv = ctx.createConvolver(); conv.buffer = impulse(ctx, secs, 2.4);
      const g = ctx.createGain(); g.gain.value = 0.5;
      g0.connect(conv); conv.connect(g); g.connect(master);
    };
    mk(activeSecs, 0.3);
    if (idleSecs) mk(idleSecs, 0);
    const t0 = performance.now();
    await ctx.startRendering();
    return Math.round(performance.now() - t0);
  }
  return {
    one_active_1_6: await run(1.6, 0),
    active_1_6_plus_idle_3_4: await run(1.6, 3.4),
    active_3_4_plus_idle_1_6: await run(3.4, 1.6)
  };
});
console.log(JSON.stringify(out));
await browser.close();
