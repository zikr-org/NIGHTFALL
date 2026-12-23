// Does the chart wake the patient, and does the rise stay fair?
//
// Two cases that must differ, and the probe fails if they do not:
//   watched - the camera has the chart and the patient in view when the chart is read: he rises at
//             once, because a player who watches gets the information.
//   away    - the camera has the chart in view and the patient out of it: the rise waits 1.6 s and
//             happens behind him.
//
// Three ways this probe has been wrong before, all of them fixed by measuring rather than assuming:
//   it set the aim with lookAt() and the follow camera overwrote it every frame, so both cases ran
//   with the same camera and produced identical traces; it ran the second case on a page the first
//   case had already left the patient up on; and it reported a rise time without checking that the
//   chart had actually been read. The aim is now searched and reported, the patient's state is read
//   before anything is stepped, the chart read is asserted, and the two traces must differ.
import { execSync } from "node:child_process";
import puppeteer from "puppeteer-core";

const BUILD = execSync("git rev-parse --short HEAD").toString().trim();
const CHART = { x: -6.9, z: -8.6 };
const PLAYER = { watched: { x: -6.9, z: -7.2 }, away: { x: -4.6, z: -8.6 } };

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--autoplay-policy=no-user-gesture-required"]
});
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
await page.setViewport({ width: 400, height: 260 });

const run = async (kind) => {
  await page.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction("window.__nightfall && window.__nightfall.monsters", { timeout: 90000 });
  return page.evaluate((kind, CHART, spot) => {
    const n = window.__nightfall;
    const patient = () => n.monsters.status.find((s) => s.id === "patient");
    const dot = (target) => {
      const to = new n.pc.Vec3(target.x - n.camera.getPosition().x, 0, target.z - n.camera.getPosition().z);
      return n.camera.forward.dot(to.normalize());
    };
    n.player.setPosition(new n.pc.Vec3(spot.x, 0, spot.z));
    const before = patient().state;
    const deltas = [0, Math.PI / 2, -Math.PI / 2, Math.PI, Math.PI / 4, -Math.PI / 4];
    let aim = null;
    for (const delta of deltas) {
      n.followCamera.addLook(delta, 0);
      for (let i = 0; i < 45; i += 1) {
        n.step(1 / 60, 1);
        const onChart = dot(CHART);
        const onPatient = dot(n.monsters.entityFor("patient").getPosition());
        const chartInView = onChart > 0.85;
        const patientInView = onPatient > 0.5;
        if (chartInView && (kind === "watched" ? patientInView : !patientInView)) {
          aim = { delta: Number(delta.toFixed(2)), onChart: Number(onChart.toFixed(2)), onPatient: Number(onPatient.toFixed(2)) };
          break;
        }
      }
      if (aim) break;
    }
    const stateAtRead = patient().state;
    const samples = [];
    let roseAt = null;
    for (let frame = 0; frame < 60 * 4; frame += 1) {
      n.step(1 / 60, 1);
      const state = patient().state;
      if (roseAt === null && state !== "asleep") roseAt = Number((frame / 60).toFixed(2));
      if (frame % 30 === 0) samples.push({ t: Number((frame / 60).toFixed(2)), state });
    }
    return { kind, build: null, aim, before, stateAtRead, player: spot, roseAt, samples };
  }, kind, CHART, PLAYER[kind]);
};

const watched = await run("watched");
const away = await run("away");
watched.build = BUILD;
away.build = BUILD;

const problems = [];
if (!watched.aim) problems.push("no aim put the chart and the patient both in view, so the watched case never ran");
if (!away.aim) problems.push("no aim put the chart in view with the patient out of it, so the away case never ran");
if (watched.before !== "asleep" || away.before !== "asleep") problems.push(`the patient was already up before the chart was read (${watched.before}, ${away.before})`);
if (JSON.stringify(watched.samples) === JSON.stringify(away.samples)) problems.push("the two cases produced identical traces, so this probe cannot tell them apart");
if (watched.roseAt === null) problems.push("the patient never rose in the watched case");
if (away.roseAt === null) problems.push("the patient never rose in the away case");
if (watched.roseAt !== null && away.roseAt !== null && away.roseAt < watched.roseAt + 0.8) {
  problems.push(`the unwatched rise was not later (${away.roseAt}s vs ${watched.roseAt}s)`);
}

console.log(JSON.stringify({ watched, away }, null, 1));
if (problems.length > 0) {
  console.error("PROBE FAILED:\n- " + problems.join("\n- "));
  process.exitCode = 1;
} else {
  console.log(`OK on ${BUILD}: watched rose at ${watched.roseAt}s with the patient in view (dot ${watched.aim.onPatient}); away rose at ${away.roseAt}s with the patient out of it (dot ${away.aim.onPatient}).`);
}
await browser.close();
