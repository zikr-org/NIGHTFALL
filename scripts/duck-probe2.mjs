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
await new Promise(r => setTimeout(r, 3000));
await page.evaluate(() => {
  const ctx = window.__nightfall.audio.context;
  const analyser = ctx.createAnalyser(); analyser.fftSize = 8192;
  window.__nightfall.audio.connectTap(analyser);
  const buf = new Float32Array(analyser.fftSize);
  window.__hum = () => { analyser.getFloatTimeDomainData(buf); let re = 0, im = 0; const n = buf.length;
    for (let i = 0; i < n; i += 1) { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)); const s = buf[i] * w; re += s * Math.cos(2 * Math.PI * 100 * i / 48000); im += s * Math.sin(2 * Math.PI * 100 * i / 48000); }
    const mag = Math.sqrt(re * re + im * im) / (n / 4); return mag > 0 ? 20 * Math.log10(mag) : -120; };
  // Silence the voice bus so the only thing measured is the bed the line ducks.
  window.__nightfall.audio.duck("voice", 0.001, 60);
});
const hum = async () => page.evaluate(() => window.__hum());
const baseline = await hum();
await page.evaluate(() => { void window.__nightfall.voice.play("bark-start-3"); });
await new Promise(r => setTimeout(r, 700));
const during = await hum();
await new Promise(r => setTimeout(r, 5200));
const after = await hum();
console.log("bed 100Hz baseline", baseline.toFixed(1), "during line", during.toFixed(1), "after", after.toFixed(1));
console.log("duck drop", (during - baseline).toFixed(1), "dB; recovered to", (after - baseline).toFixed(1), "dB of baseline");
await browser.close();
