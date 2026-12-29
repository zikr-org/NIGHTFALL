#!/usr/bin/env node
/**
 * Does «n من m» render in the order the template builds it?
 *
 * Run: node scripts/bidi-render-test.mjs  (needs a harness build for its CSS, then look at
 * /downloads/bidi-test.png). Two orders, same CSS, one look: the first number in the template is
 * the one on the right. A left-to-right eye reads every Arabic counter in this game backwards, and
 * that is not a bug in the template.
 *
 * The counter is built as bidiNumber(done) + " من " + bidiNumber(total), so done is first. In an RTL
 * paragraph the first inline item is rightmost, so done should read on the right. This renders both
 * orders side by side, in the real CSS, and photographs them.
 */
import puppeteer from "puppeteer-core";
import { readdirSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const assets = path.join(ROOT, "dist-harness", "assets");
const css = readdirSync(assets).find((f) => f.endsWith(".css"));
const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<link rel="stylesheet" href="file://${path.join(assets, css)}">
<style>body{background:#0a0d11;margin:0;padding:16px;font-size:14px;color:#e7e9ec}
.row{margin:10px 0}.cap{color:#8b97a1;font-size:11px;margin-bottom:4px}</style></head><body>
<div class="row"><div class="cap">template: done + " من " + total  (done=1, total=7)</div>
<div class="objective-kicker"><span class="kicker-label">المهمة</span><span id="c1"><span class="bidi-num">1</span> من <span class="bidi-num">7</span></span></div></div>
<div class="row"><div class="cap">template: done + " من " + total  (done=7, total=1)</div>
<div class="objective-kicker"><span class="kicker-label">المهمة</span><span id="c2"><span class="bidi-num">7</span> من <span class="bidi-num">1</span></span></div></div>
<div class="row"><div class="cap">one isolated run: dir=rtl on the counter itself (done=1, total=7)</div>
<div class="objective-kicker"><span class="kicker-label">المهمة</span><span id="c3" dir="rtl" style="unicode-bidi:isolate"><span class="bidi-num">1</span> من <span class="bidi-num">7</span></span></div></div>
</body></html>`;

const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage", "--allow-file-access-from-files"] });
const page = await browser.newPage();
await page.setViewport({ width: 480, height: 200, deviceScaleFactor: 2 });
await page.goto(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`, { waitUntil: "load" });
await page.screenshot({ path: "/downloads/bidi-test.png" });
console.log("shot /downloads/bidi-test.png", css);
await browser.close();
