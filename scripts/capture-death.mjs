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

// Meet her, then let the Stalker run into her.
await evaluate(`(() => {
  const n = window.__nightfall;
  n.player.setPosition(0.15, 0.9, -29.0);
  n.openLinenDoor();
  n.stalkerAI.start();
  n.companion.setOrder("follow");
  return true;
})()`);
await sleep(1200);

// Put the Stalker right on the player so its own state machine enters chase.
await evaluate(`(() => {
  const s = window.__nightfall.app.root.findByName("TheStalker");
  s.enabled = true;
  s.setPosition(0.15, 0.95, -27.6);
  return true;
})()`);
await sleep(700);
const chasing = await evaluate("window.__nightfall.stalkerAI.currentState");

// Then step it into her: she goes down.
await evaluate(`(() => {
  const n = window.__nightfall;
  const s = n.app.root.findByName("TheStalker");
  s.setPosition(-1.0, 0.95, -30.3);
  return true;
})()`);
await sleep(600);
await shot("/tmp/shots/death-downed.png");
const downed = await evaluate(`({
  state: document.querySelector("#companion-state")?.textContent,
  line: document.querySelector("#companion-line-text")?.textContent,
  isDowned: window.__nightfall.companion.isDowned,
  fear: window.__nightfall.companion.fearMultiplier
})`);

// Move the Stalker away, stand next to her, and wait for the revive.
await evaluate(`(() => {
  const n = window.__nightfall;
  n.app.root.findByName("TheStalker").setPosition(0, 0.95, -21.2);
  n.player.setPosition(-1.0, 0.9, -30.1);
  return true;
})()`);
await sleep(45000);
const revived = await evaluate(`({
  state: document.querySelector("#companion-state")?.textContent,
  isDowned: window.__nightfall.companion.isDowned,
  line: document.querySelector("#companion-line-text")?.textContent
})`);
await shot("/tmp/shots/death-revived.png");

// Second down kills her: put the Stalker on the player to start a chase, then on her.
await evaluate(`(() => {
  const n = window.__nightfall;
  const s = n.app.root.findByName("TheStalker");
  n.player.setPosition(0.15, 0.9, -29.0);
  s.setPosition(0.15, 0.95, -27.6);
  return true;
})()`);
await sleep(2500);
await evaluate(`window.__nightfall.app.root.findByName("TheStalker").setPosition(-1.0, 0.95, -30.2)`);
await sleep(3000);
await shot("/tmp/shots/death-lost.png");
const lost = await evaluate(`({
  state: document.querySelector("#companion-state")?.textContent,
  warning: document.querySelector("#threat-warning")?.textContent,
  isDead: window.__nightfall.companion.isDead,
  fear: window.__nightfall.companion.fearMultiplier,
  saved: JSON.parse(localStorage.getItem("nightfall.checkpoint.v1") || "null")
})`);

console.log(JSON.stringify({ chasing, downed, revived, lost: { ...lost, saved: lost.saved && { id: lost.saved.checkpointId, companionDead: lost.saved.companionDead } } }, null, 2));
ws.close();
