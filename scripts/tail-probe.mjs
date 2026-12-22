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
  // Every sample is binned by its own timestamp, so a stalled timer cannot skip a window and
  // leave a zero that reads as silence.
  window.__bins = (totalMs, binMs) => {
    const analyser = ctx.createAnalyser(); analyser.fftSize = 1024;
    n.audio.connectWetTap(analyser);
    const dry = ctx.createAnalyser(); dry.fftSize = 1024; n.audio.connectTap(dry);
    const buf = new Float32Array(1024), dbuf = new Float32Array(1024);
    const bins = new Array(Math.ceil(totalMs / binMs)).fill(0);
    const dryBins = new Array(bins.length).fill(0);
    const t0 = performance.now();
    return new Promise((resolve) => {
      const tick = () => {
        const t = performance.now() - t0;
        const idx = Math.min(bins.length - 1, Math.floor(t / binMs));
        analyser.getFloatTimeDomainData(buf); dry.getFloatTimeDomainData(dbuf);
        let p = 0; for (const v of buf) p = Math.max(p, Math.abs(v));
        let q = 0; for (const v of dbuf) q = Math.max(q, Math.abs(v));
        bins[idx] = Math.max(bins[idx], p); dryBins[idx] = Math.max(dryBins[idx], q);
        if (t < totalMs) setTimeout(tick, 10);
        else { analyser.disconnect(); dry.disconnect(); resolve({ bins, dryBins, t: performance.now() - t0 }); }
      };
      tick();
    });
  };
});
const db = (x) => (x > 0 ? Number((20 * Math.log10(x)).toFixed(1)) : -120);
const BIN = 200;
for (const space of ["corridor", "undercroft", "concrete", "stairwell"]) {
  const r = await page.evaluate(async (space, bin) => {
    const n = window.__nightfall;
    // Drive it the way the game does: the room the player stands in picks the tail. Calling
    // setSpace directly fights the per-frame call and measures the corridor every time.
    const spot = { corridor: { x: 0, z: 0 }, undercroft: { x: 0, z: -30 }, concrete: { x: 0, z: -43 }, stairwell: { x: 0, z: -30 } }[space];
    n.ambience.update(0.016, spot);
    n.soundscape.setSpace(space === "stairwell" ? "stairwell" : n.ambience.space);
    await new Promise(r => setTimeout(r, 800));
    const p = window.__bins(2000, bin);
    n.soundscape.playCue("torch-on");
    return await p;
  }, space, BIN);
  log(space.padEnd(10), "dry", db(Math.max(...r.dryBins)), "wet by 200 ms bin:", JSON.stringify(r.bins.map(db)), "samples:", Math.round(r.t));
}
const L = await page.evaluate(() => { const l = window.__nightfall.audio.context.listener; return [l.positionX.value, l.positionY.value, l.positionZ.value]; });
const placed = await page.evaluate(async (pos) => {
  const n = window.__nightfall;
  const p = window.__bins(1200, 200);
  n.soundscape.playCueAt("stair-answer", pos);
  const r = await p;
  return Math.max(...r.dryBins);
}, { x: L[0], y: L[1], z: L[2] });
const bus = await page.evaluate(async () => {
  const n = window.__nightfall;
  const p = window.__bins(1200, 200);
  n.soundscape.playCue("stair-answer");
  const r = await p;
  return Math.max(...r.dryBins);
});
log("stair-answer placed at listener:", db(placed), " on the bus:", db(bus));
await browser.close();
