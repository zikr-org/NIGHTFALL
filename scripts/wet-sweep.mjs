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
await page.evaluate(() => {
  const n = window.__nightfall, ctx = n.audio.context;
  for (const name of ["voice", "ambience", "monsters", "footsteps"]) { const b = n.audio.bus(name); if (b) b.gain.value = 0; }
  window.__bins = (totalMs, binMs) => {
    const a = ctx.createAnalyser(); a.fftSize = 1024; n.audio.connectWetTap(a);
    const buf = new Float32Array(1024);
    const bins = new Array(Math.ceil(totalMs / binMs)).fill(0);
    const t0 = performance.now();
    return new Promise((resolve) => {
      const tick = () => {
        const t = performance.now() - t0;
        const i = Math.min(bins.length - 1, Math.floor(t / binMs));
        a.getFloatTimeDomainData(buf);
        let p = 0; for (const v of buf) p = Math.max(p, Math.abs(v));
        bins[i] = Math.max(bins[i], p);
        if (t < totalMs) setTimeout(tick, 10); else { a.disconnect(); resolve(bins); }
      };
      tick();
    });
  };
  // one click in a room, with the room chosen the way the game chooses it
  // The game calls setSpace every frame from the room the player stands in, which fights a probe
  // that sets the room itself. Freeze that one call for the length of the measurement.
  window.__room = async (space, trim) => {
    const n = window.__nightfall;
    const original = n.soundscape.setSpace.bind(n.soundscape);
    n.soundscape.setSpace = () => {};
    n.audio.setSpace(space);
    await new Promise(r => setTimeout(r, 900));
    const live = n.audio.spaces.reduce((best, s) => (s.gain.gain.value > best.gain.gain.value ? s : best), n.audio.spaces[0]);
    if (trim != null) live.gain.gain.value = trim;
    const p = window.__bins(2400, 200);
    n.soundscape.playCue("torch-on");
    const bins = await p;
    n.soundscape.setSpace = original;
    return { space: n.audio.space, trim: +live.gain.gain.value.toFixed(2), bins };
  };
});
const db = (x) => (x > 0 ? Number((20 * Math.log10(x)).toFixed(1)) : -120);
const corridor = await page.evaluate(() => window.__room("corridor", null));
log("corridor", corridor.space, "trim", corridor.trim, JSON.stringify(corridor.bins.map(db)));
for (const trim of [null, 1.6]) {
  const r = await page.evaluate((trim) => window.__room("concrete", trim), trim);
  log("concrete", r.space, "trim", r.trim, JSON.stringify(r.bins.map(db)));
}
await browser.close();
