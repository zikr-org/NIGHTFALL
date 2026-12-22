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
});
const db = (v) => (v > 0 ? Number((20 * Math.log10(v)).toFixed(1)) : -120);
const W = [[0, 80], [300, 520], [800, 1100], [1500, 1900]];
for (const space of ["corridor", "undercroft", "concrete", "stairwell"]) {
  const rows = await page.evaluate(async (space, offsets) => {
    const n = window.__nightfall, ctx = n.audio.context;
    n.audio.setSpace(space);
    await new Promise(r => setTimeout(r, 700));
    const dry = ctx.createAnalyser(); dry.fftSize = 1024; n.audio.connectTap(dry);
    const wet = ctx.createAnalyser(); wet.fftSize = 1024; n.audio.connectWetTap(wet);
    const read = (a) => { const b = new Float32Array(1024); a.getFloatTimeDomainData(b); let p = 0; for (const v of b) p = Math.max(p, Math.abs(v)); return p; };
    const out = offsets.map(() => ({ dry: 0, wet: 0 }));
    const t0 = performance.now(); let i = 0;
    const p = new Promise((resolve) => {
      const tick = () => {
        const t = performance.now() - t0;
        if (i < offsets.length && t >= offsets[i][0] && t <= offsets[i][1]) {
          out[i].dry = Math.max(out[i].dry, read(dry)); out[i].wet = Math.max(out[i].wet, read(wet));
        }
        while (i < offsets.length && t > offsets[i][1]) i += 1;
        if (i < offsets.length) setTimeout(tick, 12); else resolve(out);
      };
      tick();
    });
    n.soundscape.playCue("torch-on");
    const result = await p;
    dry.disconnect(); wet.disconnect();
    return result;
  }, space, W);
  log(space.padEnd(10), "wet:", JSON.stringify(rows.map(r => db(r.wet))), " dry:", db(rows[0].dry));
}
for (const [label, pos] of [["4 m", { x: 0, y: 1.5, z: 4 }], ["21 m", { x: 0, y: 1.5, z: 21 }], ["21 m, 3 m below", { x: 0, y: -1.5, z: 21 }]]) {
  const peak = await page.evaluate(async (pos) => {
    const n = window.__nightfall, ctx = n.audio.context;
    n.audio.setSpace("stairwell");
    await new Promise(r => setTimeout(r, 500));
    const a = ctx.createAnalyser(); a.fftSize = 1024; n.audio.connectTap(a);
    const b = new Float32Array(1024);
    n.soundscape.playCueAt("stair-answer", pos);
    let peak = 0; const t0 = performance.now();
    while (performance.now() - t0 < 1400) { a.getFloatTimeDomainData(b); for (const v of b) peak = Math.max(peak, Math.abs(v)); await new Promise(r => setTimeout(r, 12)); }
    a.disconnect();
    return peak;
  }, pos);
  log("stair-answer at", label.padEnd(14), db(peak));
}
await browser.close();
