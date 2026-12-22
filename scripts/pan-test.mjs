import puppeteer from "puppeteer-core";
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
await page.goto("http://127.0.0.1:5173/", { waitUntil: "networkidle2", timeout: 90000 });
await page.waitForFunction("window.__nightfall && window.__nightfall.audio", { timeout: 90000 });
await page.mouse.click(420, 200);
await page.evaluate(async () => { await window.__nightfall.audio.unlock(); });
await page.waitForFunction("window.__nightfall.audio.isReady", { timeout: 20000 });
await new Promise(r => setTimeout(r, 1500));
const result = await page.evaluate(async () => {
  const ctx = window.__nightfall.audio.context;
  const out = {};
  for (const [model, x] of [["equalpower", 3], ["HRTF", 3], ["equalpower", -3], ["HRTF", -3]]) {
    const splitter = ctx.createChannelSplitter(2);
    const left = ctx.createAnalyser(); left.fftSize = 2048;
    const right = ctx.createAnalyser(); right.fftSize = 2048;
    splitter.connect(left, 0); splitter.connect(right, 1);
    const osc = ctx.createOscillator(); osc.type = "square"; osc.frequency.value = 2500;
    const panner = ctx.createPanner(); panner.panningModel = model; panner.distanceModel = "inverse"; panner.refDistance = 5; panner.rolloffFactor = 0.9;
    if (panner.positionX) { panner.positionX.value = x; panner.positionY.value = 1.6; panner.positionZ.value = 0; } else { panner.setPosition(x, 1.6, 0); }
    const listener = ctx.listener;
    if (listener.positionX) { listener.positionX.value = 0; listener.positionY.value = 1.6; listener.positionZ.value = 0; listener.forwardZ.value = -1; listener.upY.value = 1; }
    osc.connect(panner); panner.connect(splitter); panner.connect(ctx.destination); osc.start();
    await new Promise((r) => setTimeout(r, 400));
    const bl = new Float32Array(2048), br = new Float32Array(2048);
    left.getFloatTimeDomainData(bl); right.getFloatTimeDomainData(br);
    const rms = (a) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length) + 1e-12;
    out[`${model}-x${x}`] = Number((20 * Math.log10(rms(bl) / rms(br))).toFixed(1));
    osc.stop(); osc.disconnect(); panner.disconnect();
  }
  return out;
});
console.log(JSON.stringify(result, null, 1));
await browser.close();
