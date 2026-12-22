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
  window.__hum = () => { analyser.getFloatTimeDomainData(buf); let re = 0, im = 0; const n = buf.length;
    for (let i = 0; i < n; i += 1) { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)); const s = buf[i] * w; re += s * Math.cos(2 * Math.PI * 100 * i / 48000); im += s * Math.sin(2 * Math.PI * 100 * i / 48000); }
    const mag = Math.sqrt(re * re + im * im) / (n / 4); return mag > 0 ? 20 * Math.log10(mag) : -120; };
});
const hum = () => page.evaluate(() => window.__hum());
await page.evaluate(() => window.__nightfall.player.setPosition(0, 0.9, 12));
await new Promise(r => setTimeout(r, 2500));
const far = await hum();
console.log("bed at 100 Hz, stalker far:", far.toFixed(1), "dB");
await page.evaluate(() => {
  const n = window.__nightfall;
  n.stalkerAI.start();
  n.player.setPosition(0, 0.9, -19);
});
await new Promise(r => setTimeout(r, 3000));
const state = await page.evaluate(() => ({ state: window.__nightfall.stalkerAI.currentState, voice: window.__nightfall.monsters.extraVoices[0], playing: window.__nightfall.voice.isPlaying }));
const near = await hum();
console.log("bed at 100 Hz, stalker close:", near.toFixed(1), "dB   drop", (near - far).toFixed(1), "dB");
console.log(JSON.stringify({ stalkerState: state.state, voice: state.voice && { id: state.voice.id, motion: state.voice.motion, active: state.voice.active, distance: Number(state.voice.distance.toFixed(1)) }, linePlaying: state.playing }, null, 1));
await browser.close();
