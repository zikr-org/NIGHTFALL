/** What the deployed build says about the survivor. node scripts/deployed-survivor-probe.mjs https://... */
import puppeteer from "puppeteer-core";
const url = process.argv[2];
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--mute-audio"] });
const page = await browser.newPage();
await page.setViewport({ width: 320, height: 480, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const net = [], errs = [];
page.on("response", (r) => { if (r.status() >= 400) net.push(`${r.status()} ${r.url().slice(-60)}`); });
page.on("requestfailed", (r) => net.push(`FAILED ${r.url().slice(-60)} ${r.failure()?.errorText}`));
page.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 200)); });
page.on("pageerror", (e) => errs.push("PAGEERROR " + e.message.slice(0, 200)));
const t0 = Date.now();
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 40000 });
let out = null;
for (let i = 0; i < 45; i++) {
  out = await page.evaluate(() => {
    const m = window.__nfPlayerModel;
    const nf = window.__nightfall;
    return {
      model: m ?? null,
      ready: Boolean(nf && nf.app),
      survivor: nf && nf.player ? nf.player.getChildren().map((c) => ({ name: c.name, enabled: c.enabled })).slice(0, 6) : null
    };
  }).catch(() => null);
  if (out && (out.model || out.survivor)) break;
  await new Promise((r) => setTimeout(r, 2000));
}
console.log(JSON.stringify({ atSeconds: Math.round((Date.now() - t0) / 1000), ...out, net: net.slice(0, 8), errs: errs.slice(0, 6) }, null, 1));
await browser.close();
