import puppeteer from "puppeteer-core";
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
await page.setViewport({ width: 320, height: 200 });
await page.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded", timeout: 90000 });
await page.waitForFunction("window.__nightfall && window.__nightfall.audio", { timeout: 60000 });
console.log(await page.evaluate(() => {
  const n = window.__nightfall;
  return JSON.stringify({ keys: Object.keys(n), monsters: typeof n.monsters, voices: typeof n.monsterVoices,
    monstersKeys: n.monsters ? Object.keys(n.monsters).slice(0, 12) : null });
}));
await browser.close();
