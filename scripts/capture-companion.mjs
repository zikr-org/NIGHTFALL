import { writeFileSync } from "node:fs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const base = "http://127.0.0.1:9222";

async function pageTarget() {
  for (let i = 0; i < 80; i += 1) {
    try {
      const res = await fetch(base + "/json/list");
      const list = await res.json();
      const page = list.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(500);
  }
  throw new Error("no debuggable page");
}

const ws = new WebSocket(await pageTarget());
let nextId = 0;
const pending = new Map();
ws.addEventListener("message", (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  }
});
await new Promise((resolve) => ws.addEventListener("open", resolve));

const send = (method, params = {}) =>
  new Promise((resolve) => {
    const id = ++nextId;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });

async function evaluate(expression) {
  const res = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (res.result?.exceptionDetails) throw new Error(JSON.stringify(res.result.exceptionDetails.exception ?? res.result.exceptionDetails));
  return res.result?.result?.value;
}

async function shot(path) {
  const res = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(path, Buffer.from(res.result.data, "base64"));
}

await send("Page.enable");
await send("Runtime.enable");

let ready = false;
for (let i = 0; i < 100; i += 1) {
  ready = await evaluate("Boolean(window.__nightfall && window.__nightfall.companion)").catch(() => false);
  if (ready) break;
  await sleep(500);
}
if (!ready) throw new Error("game did not expose __nightfall");

// 1. The meeting: door forced open, Lilian out, player in the corridor looking at her.
await evaluate(`(() => {
  const n = window.__nightfall;
  n.player.setPosition(0.15, 0.9, -29.0);
  n.openLinenDoor();
  n.companion.setOrder("wait");
  return true;
})()`);
await sleep(1600);
await shot("/tmp/shots/desktop-meeting.png");
const meetState = await evaluate(`({
  panel: document.querySelector("#companion-state")?.textContent,
  line: document.querySelector("#companion-line-text")?.textContent,
  lineHidden: document.querySelector("#companion-line")?.hidden,
  grade: window.__nightfall.companion.silenceGrade,
  fear: window.__nightfall.companion.fearMultiplier
})`);

// 1b. Close up: the player steps into the doorway beside her.
await evaluate(`(() => {
  const n = window.__nightfall;
  n.player.setPosition(0.3, 0.9, -30.2);
  n.companion.setOrder("wait");
  return true;
})()`);
await sleep(1400);
await shot("/tmp/shots/desktop-closeup.png");

// 2. Reaction: the Stalker is put close to her, so she goes silent and freezes.
const gradeAfter = await evaluate(`(() => {
  const n = window.__nightfall;
  const s = n.app.root.findByName("TheStalker");
  s.enabled = true;
  s.setPosition(-1.1, 0.95, -33.4);
  return true;
})()`);
await sleep(900);
await shot("/tmp/shots/desktop-silent.png");
const silentState = await evaluate(`({
  grade: window.__nightfall.companion.silenceGrade,
  panel: document.querySelector("#companion-state")?.textContent,
  fear: window.__nightfall.companion.fearMultiplier
})`);

// 3. Phone layout, following, stalker back on patrol.
await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await evaluate(`(() => {
  const n = window.__nightfall;
  const s = n.app.root.findByName("TheStalker");
  s.setPosition(0, 0.95, -21.2);
  n.player.setPosition(0.15, 0.9, -29.0);
  n.companion.setOrder("follow");
  return true;
})()`);
await sleep(1800);
await shot("/tmp/shots/mobile-following.png");
const mobileState = await evaluate(`({
  grade: window.__nightfall.companion.silenceGrade,
  panel: document.querySelector("#companion-state")?.textContent,
  following: window.__nightfall.companion.isPresent
})`);

const rects = await evaluate(`(() => {
  const ids = ["hud", "settings-action", "companion-panel", "companion-line", "touch-controls", "interaction-prompt"];
  const out = {};
  for (const id of ids) {
    const el = document.getElementById(id);
    if (!el || el.hidden) { out[id] = null; continue; }
    const r = el.getBoundingClientRect();
    out[id] = { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
  }
  return out;
})`);

console.log(JSON.stringify({ meetState, silentState, mobileState, gradeAfter, rects }, null, 2));
ws.close();
