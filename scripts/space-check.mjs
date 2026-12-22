import puppeteer from "puppeteer-core";
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
await page.setViewport({ width: 320, height: 200 });
await page.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded", timeout: 90000 });
await page.waitForFunction("window.__nightfall && window.__nightfall.audio", { timeout: 60000 });
await page.mouse.click(300, 190);
await page.evaluate(async () => { await window.__nightfall.audio.unlock(); });
await page.waitForFunction("window.__nightfall.audio.isReady", { timeout: 20000 });
await new Promise(r => setTimeout(r, 1200));
const out = await page.evaluate(async () => {
  const n = window.__nightfall;
  const read = () => ({ space: n.audio.space, buffers: n.audio.spaces.map(s => +s.node.buffer.duration.toFixed(2)),
                        gains: n.audio.spaces.map(s => +s.gain.gain.value.toFixed(2)) });
  const before = read();
  n.audio.setSpace("concrete");
  const immediate = read();
  await new Promise(r => setTimeout(r, 900));
  const after = read();
  return { before, immediate, after };
});
console.log(JSON.stringify(out));
await browser.close();
