// The chart wakes the patient, and the rise waits a beat and a half - in front of you or not.
//
// The chart is read on sight and bed 2 and the patient stand on one line inside ward C, so the old
// branch ("rise at once if the player is looking at him") always fired from the natural reading
// spot and the 1.6 s get-up was unreachable: a beat written to be missed could not be missed. The
// fix makes the delay unconditional, and the note panel is what covers it - he is up by the time
// the player closes the paper.
//
// Measures, in this order:
//   1. the geometry: where the patient sits relative to the camera at every reading spot within
//      reach of the chart, so "he is in frame from where you read it" is a number and not a claim;
//   2. the timing: the rise latency from the frame the chart note appears, at the natural spot.
// The camera is held by the harness (`capture.hold`) rather than aimed and then overwritten by the
// follow camera, which is what made an earlier version of this probe measure one camera twice.
// `--baseline` reports the same numbers without the 1.6 s assertion, for the code before the fix.
import { execSync } from "node:child_process";
import puppeteer from "puppeteer-core";

const BASELINE = process.argv.includes("--baseline");
const BUILD = execSync("git rev-parse --short HEAD").toString().trim();
const CHART = { x: -6.9, y: 1.2, z: -8.6 };
const CHART_TITLE = "ورقة مراقبة";
/** Standing where the ward is read from: in front of bed 2, chart and patient ahead. */
const SPOT = { x: -6.9, z: -7.2 };
/** The reach the interaction system gives a target, so a spot outside it cannot read the chart. */
const REACH = 3.25;
/** The dot product the old branch used as "in view". */
const IN_VIEW = 0.55;

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--autoplay-policy=no-user-gesture-required"]
});
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
await page.setViewport({ width: 400, height: 260 });
await page.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded", timeout: 90000 });
await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 90000 });

const result = await page.evaluate((CHART, SPOT, CHART_TITLE, REACH, IN_VIEW) => {
  const n = window.__nightfall;
  const patient = () => n.monsters.status.find((s) => s.id === "patient");
  const patientPos = n.monsters.entityFor("patient").getPosition();
  const panel = document.querySelector("#story-note");
  const title = document.querySelector("#story-note-title");
  // Camera behind the player on the player-chart line, at standing eye height, aimed at the paper:
  // the aim a player has with the reticle on the chart, with no follow-camera smoothing in between.
  const holdAt = (spot) => {
    const len = Math.hypot(CHART.x - spot.x, CHART.z - spot.z);
    const ux = (CHART.x - spot.x) / len;
    const uz = (CHART.z - spot.z) / len;
    n.capture.hold(spot.x - ux * 1.3, 1.55, spot.z - uz * 1.3, CHART.x, CHART.y, CHART.z);
    return len;
  };
  const patientDot = () => {
    const c = n.camera.getPosition();
    const f = n.camera.forward;
    const v = new n.pc.Vec3(patientPos.x - c.x, patientPos.y - c.y, patientPos.z - c.z);
    return f.dot(v.mulScalar(1 / v.length()));
  };
  // 1. Geometry, no stepping: every spot inside reach of the chart, camera on the paper.
  const dots = [];
  for (let ring = 0; ring < 8; ring += 1) {
    const radius = 0.6 + ring * 0.35;
    for (let a = 0; a < 24; a += 1) {
      const angle = (a / 24) * Math.PI * 2;
      const spot = { x: CHART.x + Math.cos(angle) * radius, z: CHART.z + Math.sin(angle) * radius };
      if (Math.hypot(CHART.x - spot.x, CHART.z - spot.z) > REACH - 0.25) continue;
      holdAt(spot);
      dots.push({ spot, dot: patientDot() });
    }
  }
  const outOfFrame = dots.filter((d) => d.dot < IN_VIEW);
  const min = dots.reduce((m, d) => (d.dot < m.dot ? d : m), dots[0]);
  // 2. Timing at the natural reading spot.
  const chartDistance = holdAt(SPOT);
  n.player.setPosition(new n.pc.Vec3(SPOT.x, 0, SPOT.z));
  const aim = n.capture.read(CHART.x, CHART.y, CHART.z);
  const naturalDot = patientDot();
  const before = patient().state;
  let readAt = null;
  let readTitle = "";
  for (let frame = 0; frame < 60 * 3 && readAt === null; frame += 1) {
    n.step(1 / 60, 1);
    if (!panel.hidden) { readAt = frame; readTitle = title.textContent ?? ""; }
  }
  const stateAtRead = patient().state;
  let roseAt = null;
  let panelAtRise = null;
  if (readAt !== null) {
    for (let frame = 0; frame < 60 * 4 && roseAt === null; frame += 1) {
      n.step(1 / 60, 1);
      if (patient().state !== "asleep") { roseAt = Number((frame / 60).toFixed(2)); panelAtRise = !panel.hidden; }
    }
  }
  n.capture.release();
  return {
    geometry: {
      spotsInReach: dots.length,
      outOfFrameCount: outOfFrame.length,
      naturalDot: Number(naturalDot.toFixed(2)),
      minDot: Number(min.dot.toFixed(2)),
      minDotSpot: { x: Number(min.spot.x.toFixed(1)), z: Number(min.spot.z.toFixed(1)) }
    },
    timing: {
      aim, chartDistance: Number(chartDistance.toFixed(2)), before, stateAtRead,
      readAt, chartRead: readTitle.startsWith(CHART_TITLE), chartTitle: readTitle.slice(0, 22),
      roseAt, panelAtRise, after: patient().state
    }
  };
}, CHART, SPOT, CHART_TITLE, REACH, IN_VIEW);

console.log(JSON.stringify({ build: BUILD, baseline: BASELINE, ...result }, null, 1));

const { geometry, timing } = result;
const problems = [];
if (!timing.chartRead) problems.push("the chart note never appeared, so nothing was measured");
if (timing.roseAt === null) problems.push("the patient never woke after the chart was read");
if (geometry.naturalDot < IN_VIEW) problems.push(`the patient is out of frame at the natural reading spot (dot ${geometry.naturalDot}), so the case does not test what it claims`);
if (!BASELINE && !problems.length) {
  if (Math.abs(timing.roseAt - 1.6) > 0.12) problems.push(`he rose at ${timing.roseAt}s, not the 1.6s beat`);
  if (timing.panelAtRise !== true) problems.push("the note was already closed when he rose, so the beat was not behind it");
  if (timing.before !== "asleep" || timing.stateAtRead !== "asleep") problems.push("he was already up before the chart was read");
}
if (problems.length) { console.log("FAIL\n - " + problems.join("\n - ")); process.exitCode = 1; }
else console.log(`OK${BASELINE ? " (baseline, no 1.6s assertion)" : ""} rose at ${timing.roseAt}s with the note ${timing.panelAtRise ? "up" : "closed"}; patient dot at the natural spot ${geometry.naturalDot}, out of frame at ${geometry.outOfFrameCount}/${geometry.spotsInReach} reading spots`);
await browser.close();
