import puppeteer from "puppeteer-core";
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
await page.setViewport({ width: 320, height: 200 });
await page.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded", timeout: 90000 });
await page.waitForFunction("window.__nightfall && window.__nightfall.audio", { timeout: 60000 });
await page.mouse.click(160, 100);
await page.evaluate(async () => { await window.__nightfall.audio.unlock(); });
await page.waitForFunction("window.__nightfall.audio.isReady", { timeout: 20000 });
await new Promise(r => setTimeout(r, 1500));
await page.evaluate(() => {
  const s = window.__nightfall.soundscape, f = window.__nightfall.flashlight;
  window.__cues = []; window.__frames = 0; window.__fupd = 0;
  const orig = s.playCue.bind(s);
  s.playCue = (cue, out) => { window.__cues.push(cue); return orig(cue, out); };
  const ou = f.update.bind(f);
  f.update = (dt) => { window.__fupd++; return ou(dt); };
  // Pump frames the way the real loop would, so a stalled headless loop cannot hide the wiring.
  const pump = () => { window.__frames++; f.update(0.016); if (window.__frames < 120) requestAnimationFrame(pump); };
  requestAnimationFrame(pump);
  f.acquire();
});
await new Promise(r => setTimeout(r, 300));
await page.keyboard.press("KeyF");
await new Promise(r => setTimeout(r, 400));
await page.keyboard.press("KeyF");
await new Promise(r => setTimeout(r, 600));
const out = await page.evaluate(() => ({ cues: window.__cues, frames: window.__frames, on: window.__nightfall.flashlight.isOn }));
console.log("F key:", JSON.stringify(out));
await browser.close();
