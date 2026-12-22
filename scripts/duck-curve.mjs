/**
 * The isolated duck figure, measured as a subtraction.
 *
 * Player stationary in one room for the whole run, voice bus muted so nothing but the bed is
 * in the window, and the duck driven by script through the same AudioEngine.duck the game
 * calls: the bed is read at each factor, and the drop is baseline minus that reading.
 */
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
  const analyser = ctx.createAnalyser(); analyser.fftSize = 8192;
  window.__nightfall.audio.connectTap(analyser);
  const buf = new Float32Array(analyser.fftSize);
  window.__rms = () => { analyser.getFloatTimeDomainData(buf); let s = 0; for (const v of buf) s += v * v; return Math.sqrt(s / buf.length); };
  // One room, one position, for the whole run: the corridor.
  window.__nightfall.player.setPosition(0, 0.9, 0);
  // Everything except the bed is muted at the bus, so the window holds the room tone only.
  for (const name of ["voice", "footsteps", "monsters", "cues"]) {
    const bus = window.__nightfall.audio.bus(name);
    if (bus) bus.gain.value = 0;
  }
});
await new Promise(r => setTimeout(r, 2500));
const level = async () => {
  const samples = [];
  // Long enough to average across the bed's own slow flicker (0.37 Hz), which is several
  // decibels on its own and would otherwise swamp a two-decibel duck step.
  for (let i = 0; i < 100; i += 1) { samples.push(await page.evaluate(() => window.__rms())); await new Promise(r => setTimeout(r, 50)); }
  const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
  return 20 * Math.log10(mean + 1e-12);
};
const rows = [];
const baseline = await level();
rows.push({ factor: 1, distance: "12 m or more", db: Number(baseline.toFixed(1)), drop: 0 });
for (const [factor, distance] of [[0.9, "9.6 m"], [0.8, "7.2 m"], [0.7, "4.8 m"], [0.6, "2.4 m"], [0.5, "contact"]]) {
  await page.evaluate((f) => window.__nightfall.audio.duck("ambience", f, 30), factor);
  await new Promise(r => setTimeout(r, 700));
  const db = await level();
  rows.push({ factor, distance, db: Number(db.toFixed(1)), drop: Number((db - baseline).toFixed(1)) });
}
await page.evaluate(() => window.__nightfall.audio.duck("ambience", 1, 0.3));
console.log(JSON.stringify(rows, null, 1));
await browser.close();
