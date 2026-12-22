import puppeteer from "puppeteer-core";
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
await page.setViewport({ width: 320, height: 200 });
await page.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded", timeout: 90000 });
await page.waitForFunction("window.__nightfall && window.__nightfall.audio", { timeout: 60000 });
await page.mouse.click(420, 200);
await page.evaluate(async () => { await window.__nightfall.audio.unlock(); });
await page.waitForFunction("window.__nightfall.audio.isReady", { timeout: 20000 });
await new Promise(r => setTimeout(r, 5000));
await page.evaluate(() => {
  const n = window.__nightfall;
  const ctx = n.audio.context;
  for (const name of ["voice", "ambience", "monsters", "footsteps"]) { const b = n.audio.bus(name); if (b) b.gain.value = 0; }
  const analyser = ctx.createAnalyser(); analyser.fftSize = 2048;
  n.audio.connectTap(analyser);
  const buf = new Float32Array(2048);
  window.__peak = (ms) => new Promise((resolve) => { let peak = 0; const t0 = performance.now();
    const tick = () => { analyser.getFloatTimeDomainData(buf); for (const v of buf) { const a = Math.abs(v); if (a > peak) peak = a; }
      if (performance.now() - t0 < ms) setTimeout(tick, 20); else resolve(peak); }; tick(); });
});
const db = (v) => (v > 0 ? 20 * Math.log10(v) : -120);
const cues = ["warmup", "torch-on", "torch-off", "door-locked", "paper-open", "paper-close", "hinge", "door-slam", "c12-call", "c12-silence-first", "c12-silence-final"];
const out = {};
for (const cue of cues) {
  const peak = await page.evaluate(async (cue) => {
    // The meter has to be running before the cue: a click is 30 ms and a bell peaks in its
    // first 50 ms, so a meter started afterwards measures the decay and under-reports.
    const measured = window.__peak(1600);
    if (cue === "warmup") window.__nightfall.soundscape.playCue("pickup");
    else if (cue.startsWith("c12-spatial-")) window.__nightfall.soundscape.playCueAt(cue.replace("spatial-", ""), { x: 4.2, y: 1.5, z: 0 });
    else window.__nightfall.soundscape.playCue(cue);
    return measured;
  }, cue);
  out[cue] = Number(db(peak).toFixed(1));
}
console.log(JSON.stringify(out, null, 1));
await browser.close();
