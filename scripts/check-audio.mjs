const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function target() {
  for (let i = 0; i < 80; i += 1) {
    try { const r = await fetch("http://127.0.0.1:9222/json/list"); const l = await r.json();
      const p = l.find((t) => t.type === "page" && t.webSocketDebuggerUrl); if (p) return p.webSocketDebuggerUrl; } catch {}
    await sleep(500);
  }
  throw new Error("no page");
}
const ws = new WebSocket(await target());
let n = 0; const pending = new Map();
ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
await new Promise((r) => ws.addEventListener("open", r));
const send = (m, p = {}) => new Promise((res) => { const id = ++n; pending.set(id, res); ws.send(JSON.stringify({ id, method: m, params: p })); });
const ev = async (x) => {
  const reply = await send("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true });
  // A setup snippet that throws comes back as exceptionDetails, not as a rejection. Ignoring it is
  // how a probe reports empty numbers and no error, which is worse than failing: it looks like a
  // measurement of nothing rather than a bug in the probe.
  const details = reply.result?.exceptionDetails;
  if (details) throw new Error(`evaluate failed: ${details.exception?.description ?? details.text ?? "unknown error"}`);
  return reply.result?.result?.value;
};
await send("Runtime.enable");
for (let i = 0; i < 100; i += 1) { if (await ev("Boolean(window.__nightfall && window.__nightfall.companion)").catch(() => false)) break; await sleep(500); }
await ev(`(() => { const n = window.__nightfall; n.player.setPosition(0.15, 0.9, -29.0); n.openLinenDoor(); return true; })()`);
await sleep(2500);
const out = await ev(`(() => {
  const clips = performance.getEntriesByType("resource").filter((e) => e.name.includes("/audio/lilian/")).map((e) => ({ file: e.name.split("/").pop(), bytes: e.transferSize }));
  return { clips, line: document.querySelector("#companion-line-text")?.textContent, tag: document.querySelector("#companion-line-tag")?.textContent };
})()`);
console.log(JSON.stringify(out, null, 2));
ws.close();
