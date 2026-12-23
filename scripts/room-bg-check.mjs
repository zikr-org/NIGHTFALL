/**
 * Room background check: does every room in the undercroft storey actually enclose the player?
 *
 * Usage: node scripts/room-bg-check.mjs [--port 5173] [--max 2] [--dir /downloads/shots]
 *
 * Needs a dev server already running on --port (`npx vite --port 5173 --strictPort`), because this
 * script only drives frames, it does not serve them.
 *
 * Each pose is shot with the camera's clear colour forced to magenta and the torch switched ON, at
 * eye height, from inside the room. The share of magenta pixels is the share of the frame where the
 * player would be looking at nothing. A mean luma cannot tell you this: the undercroft corridor once
 * measured 24.0 mean with 28.6% of the frame being open air, from a camera standing at grade outside
 * the room. Magenta cannot be confused with a dark wall, which is why it is the clear colour.
 *
 * Exit code 1 if any room is over the threshold, so it can gate a build.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const PORT = arg("port", "5173");
const MAX = Number(arg("max", "2"));
const DIR = arg("dir", "/downloads/shots");
// --only corridor,garage runs a subset. The full six poses take longer than some shells allow in
// one command, and a check that cannot finish is a check nobody runs.
const ONLY = (arg("only", "") || "").split(",").map((s) => s.trim()).filter(Boolean);

// Inside the storey the floor is UNDERCROFT_DROP = -3.2 and the ceiling sits at +0.3, so eye
// height is -1.5: 1.7 m above the floor, which is where a player's head is. yaw 0 looks toward -Z,
// yaw 90 toward -X, yaw -90 toward +X.
const ROOMS = [
  { name: "undercroft-corridor", pose: "0,-1.5,-24,0,0" },
  { name: "laundry", pose: "-6.0,-1.5,-30,90,0" },
  { name: "records", pose: "3.0,-1.5,-35,-90,0" },
  { name: "control", pose: "6.0,-1.5,-46,-90,0" },
  { name: "generator", pose: "0,-1.5,-39,0,0" },
  { name: "garage", pose: "-8.1,-1.5,-22.5,0,0" }
];

const SETUP =
  "(() => { const H=__nightfall; const fl=H.flashlight; fl.acquire(); fl.setSuppressed(false); " +
  "if(!fl.isOn) fl.cycle(); H.camera.camera.clearColor=new H.pc.Color(1,0,1); " +
  "const c=H.camera.getPosition(); " +
  "console.log('PROBE cam='+c.x.toFixed(2)+','+c.y.toFixed(2)+','+c.z.toFixed(2)+' torch='+fl.isOn); })();";

fs.mkdirSync(DIR, { recursive: true });
const rows = [];
for (const room of ROOMS.filter((r) => ONLY.length === 0 || ONLY.includes(r.name))) {
  const file = path.join(DIR, `bg-${room.name}.png`);
  // One retry, and only for the failure we understand: shot-arch can lose its frame to a Chrome
  // that is still starting up behind the last one, which throws "Attempted to use detached Frame".
  // It is not the game reloading - measured separately, the game stays on one navigation through the
  // garage pose and loses no WebGL context - so a second attempt on a fresh browser is the right fix
  // and a third would be hiding something. If the shot fails twice, the room fails.
  let attempt = 0;
  for (;;) {
    attempt += 1;
    try {
      execFileSync(process.execPath, ["scripts/shot-arch.mjs", `bg-${room.name}`, SETUP, room.pose, "160x90"], {
        stdio: "inherit",
        env: { ...process.env, SHOT_PORT: PORT, SHOT_OUT: DIR }
      });
      break;
    } catch (error) {
      if (attempt >= 2) throw error;
      console.log(`[rooms] ${room.name}: shot failed (${String(error.message).slice(0, 60)}), retrying once`);
      // Chrome from the failed attempt is still exiting. Launching the next one on top of it is what
      // produces the detached frame in the first place, so wait for it rather than racing it.
      execFileSync(process.execPath, ["-e", "setTimeout(() => {}, 2500)"]);
    }
  }
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let magenta = 0;
  for (let i = 0; i < data.length; i += info.channels) {
    if (data[i] > 200 && data[i + 1] < 60 && data[i + 2] > 200) magenta += 1;
  }
  const share = (100 * magenta) / (info.width * info.height);
  rows.push({ room: room.name, share, fail: share > MAX });
  // Printed as it is measured, not after the loop: a run that dies on the fifth pose still leaves
  // the four it got through in the log, which is the difference between evidence and nothing.
  console.log(`${share > MAX ? "FAIL" : "ok  "} ${room.name.padEnd(22)} background ${share.toFixed(1)}%`);
}

let failed = 0;
for (const row of rows) {
  if (row.fail) failed += 1;
  console.log(`${row.fail ? "FAIL" : "ok  "} ${row.room.padEnd(22)} background ${row.share.toFixed(1)}%`);
}
console.log(failed === 0 ? "every room encloses the player" : `${failed} room(s) open to the sky or a missing wall`);
process.exit(failed === 0 ? 0 : 1);
