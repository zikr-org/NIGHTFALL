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
  window.__hum = () => { analyser.getFloatTimeDomainData(buf);
    let re = 0, im = 0; const n = buf.length;
    for (let i = 0; i < n; i += 1) { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)); const s = buf[i] * w; re += s * Math.cos(2 * Math.PI * 100 * i / 48000); im += s * Math.sin(2 * Math.PI * 100 * i / 48000); }
    const mag = Math.sqrt(re * re + im * im) / (n / 4);
    return mag > 0 ? 20 * Math.log10(mag) : -120; };
});
const hum = async (label) => { const v = await page.evaluate(() => window.__hum()); console.log(label, v.toFixed(1), "dB @100Hz"); return v; };
const a = await hum("baseline      ");
await page.evaluate(() => window.__nightfall.audio.duck("ambience", 0.5, 30));
await new Promise(r => setTimeout(r, 600));
const b = await hum("duck 0.5      ");
await page.evaluate(() => window.__nightfall.audio.duck("ambience", 0.1, 30));
await new Promise(r => setTimeout(r, 600));
const c = await hum("duck 0.1      ");
await page.evaluate(() => window.__nightfall.audio.duck("ambience", 1, 0.1));
await new Promise(r => setTimeout(r, 800));
const d = await hum("restored      ");
console.log("drop at 0.5:", (b - a).toFixed(1), "dB   drop at 0.1:", (c - a).toFixed(1), "dB   after restore:", (d - a).toFixed(1));
await page.evaluate(() => { void window.__nightfall.voice.play("bark-start-3"); });
await new Promise(r => setTimeout(r, 900));
const e = await hum("during a line ");
console.log("drop during a spoken line:", (e - a).toFixed(1), "dB");
await browser.close();
