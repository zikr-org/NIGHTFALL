import { writeFileSync } from "node:fs";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const base = "http://127.0.0.1:9222";
async function target() {
  for (let i = 0; i < 80; i += 1) {
    try {
      const r = await fetch(base + "/json/list");
      const l = await r.json();
      const p = l.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
      if (p) return p.webSocketDebuggerUrl;
    } catch {}
    await sleep(500);
  }
  throw new Error("no page");
}
const ws = new WebSocket(await target());
let n = 0; const pending = new Map();
ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
await new Promise((r) => ws.addEventListener("open", r));
const send = (method, params = {}) => new Promise((res) => { const id = ++n; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expression) => {
  const reply = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  // A snippet that throws comes back as exceptionDetails rather than as a rejection, so a probe that
  // does not check it reports empty numbers instead of the failure. Fail loudly instead.
  const details = reply.result?.exceptionDetails;
  if (details) throw new Error(`evaluate failed: ${details.exception?.description ?? details.text ?? "unknown error"}`);
  return reply.result?.result?.value;
};
await send("Runtime.enable"); await send("Page.enable");
for (let i = 0; i < 100; i += 1) { if (await ev("Boolean(window.__nightfall && window.__nightfall.companion)").catch(() => false)) break; await sleep(500); }
await ev("window.__nightfall.player.setPosition(0, 0.9, -35.5)");
await sleep(1500);
const out = await ev(`({
  state: document.querySelector("#companion-state")?.textContent,
  isDead: window.__nightfall.companion.isDead,
  saved: JSON.parse(localStorage.getItem("nightfall.checkpoint.v1") || "null")
})`);
const shot = await send("Page.captureScreenshot", { format: "png" });
writeFileSync("/tmp/shots/abandoned.png", Buffer.from(shot.result.data, "base64"));
console.log(JSON.stringify({ ...out, saved: out.saved && { id: out.saved.checkpointId, companionDead: out.saved.companionDead } }, null, 2));
ws.close();
