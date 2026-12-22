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
await new Promise(r => setTimeout(r, 3000));
await page.evaluate(() => {
  const s = window.__nightfall.soundscape;
  window.__cues = [];
  const original = s.playCue.bind(s);
  s.playCue = (cue, out) => { window.__cues.push(cue); return original(cue, out); };
  window.__nightfall.flashlight.acquire();
});
await page.keyboard.press("KeyF");
await new Promise(r => setTimeout(r, 400));
await page.keyboard.press("KeyF");
await new Promise(r => setTimeout(r, 400));
const cues = await page.evaluate(() => window.__cues);
console.log("cues fired by the F key:", JSON.stringify(cues));
await browser.close();
