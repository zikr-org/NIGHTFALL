/** Screenshot the deployed build with the survivor in frame. node scripts/survivor-shot.mjs https://... out.png */
import puppeteer from "puppeteer-core";
const url = process.argv[2], out = process.argv[3];
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
const page = await browser.newPage();
await page.setViewport({ width: 320, height: 480, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 40000 });
for (let i = 0; i < 40; i++) {
  const ok = await page.evaluate(() => Boolean(window.__nfPlayerModel && window.__nfPlayerModel.loaded)).catch(() => false);
  if (ok) break;
  await new Promise((r) => setTimeout(r, 1500));
}
await page.keyboard.press("Space");
await new Promise((r) => setTimeout(r, 4000));
await page.screenshot({ path: out });
console.log("shot", out);
await browser.close();
