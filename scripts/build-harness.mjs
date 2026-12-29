/**
 * The harness build, with the room background check attached.
 *
 * `vite build --mode harness` alone proves the bundle compiles. It does not prove the undercroft
 * encloses the player, and the undercroft is where the second half of the game happens. So the
 * check runs here, against a static server over the built output - not against a dev server, whose
 * reloads detach the frame a screenshot is being taken in.
 *
 * Exit code is the check's: a room open to the sky fails the harness build.
 */
import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { sweepStaleChrome } from "./lib/browser-guard.mjs";

const PORT = Number(process.env.ROOM_CHECK_PORT ?? 5174);
const DIR = process.env.ROOM_CHECK_DIR ?? "dist-harness";
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".webp": "image/webp" };

// Its own output directory, never dist/: the harness bundle exposes window.__nightfall, and
// verify-content.mjs asserts that the debug harness never reaches the production bundle. Writing
// the harness build into dist/ made that assertion fail - correctly - the first time this ran.
execFileSync(process.execPath, ["node_modules/vite/bin/vite.js", "build", "--mode", "harness", "--outDir", DIR, "--emptyOutDir"], { stdio: "inherit" });

// THE STAMP. A frame is evidence about one head and no other, and dist-harness is a directory
// anybody can copy: it was untracked, unstamped, and every lane that shot from a copy of it was
// photographing whatever head last ran this script. So the build writes the head it was built from
// into the output, next to the bundle, and probes are expected to read it and print it. A build
// with a dirty tree says so, because a frame of a dirty tree is a frame of a tree that exists
// nowhere else.
{
  let head = "unknown";
  try {
    head = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
    const dirty = execFileSync("git", ["status", "--porcelain", "--untracked-files=no"], { encoding: "utf8" }).trim();
    if (dirty) head += "-dirty";
  } catch {
    head = "unknown";
  }
  const stamped = `${head}\nbuilt ${new Date().toISOString()}\n`;
  writeFileSync(path.join(DIR, "HEAD.txt"), stamped);
  console.log(`[harness] stamped ${path.join(DIR, "HEAD.txt")}: ${head}`);
}

const server = createServer(async (req, res) => {
  const rel = decodeURIComponent(req.url.split("?")[0]);
  const file = path.join(DIR, rel === "/" ? "index.html" : rel);
  try {
    const body = await readFile(file);
    res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end("no");
  }
});
await new Promise((resolve) => server.listen(PORT, "127.0.0.1", resolve));
let code = 0;
try {
  // The pose list comes from the check, so adding a seventh room is one edit there and none here.
  const all = execFileSync(process.execPath, ["scripts/room-bg-check.mjs", "--list"], { encoding: "utf8" })
    .split("\n").map((line) => line.trim()).filter(Boolean);
  if (all.length === 0) throw new Error("room-bg-check --list printed no poses");
  // One pose per build, chosen from the commit itself rather than from a counter or a stored index:
  // six Chrome boots do not fit this machine (1992 MB), and a counter would need state that a fresh
  // clone does not have. A hash of HEAD needs nothing, is the same answer for the same commit, and
  // rotates by construction, so every room is checked within six commits. ROOM_BG_ALL=1 runs the lot
  // on a runner with the headroom, which is the same check, not a different one.
  let poses = all;
  if (process.env.ROOM_BG_ALL !== "1") {
    const head = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
    let hash = 0;
    for (const char of head) hash = (hash * 31 + char.charCodeAt(0)) % 1000003;
    const chosen = all[hash % all.length];
    poses = [chosen];
    console.log(`[harness] room background: checking "${chosen}" of ${all.length} poses this build (ROOM_BG_ALL=1 for all)`);
  }
  // One pose per process, ORed: under SwiftShader this game will not boot twice in one browser, so
  // six poses in one process is not available and never was.
  // The check runs ASYNCHRONOUSLY, and that is not a style choice: execFileSync blocks this
  // process's event loop, and this process is also the HTTP server the check fetches the build from.
  // Synchronous here deadlocks - the child waits sixty seconds for a page that can never be served.
  // Each pose child gets its own process group, so killing this process kills the
  // browser too instead of leaving it orphaned. That is the leak: a harness killed by a
  // timeout used to leave its Chrome behind, and the next run booted behind 88 of them.
  const run = (args) => new Promise((resolve) => {
    const child = spawn(process.execPath, args, { stdio: "inherit", detached: true });
    const killGroup = () => {
      try { process.kill(-child.pid, "SIGKILL"); } catch { /* already gone */ }
    };
    process.on("exit", killGroup);
    process.on("SIGINT", killGroup);
    process.on("SIGTERM", killGroup);
    child.on("close", (status) => resolve(status ?? 1));
    child.on("error", () => resolve(1));
  });
  // Anything an earlier killed run left behind is swept before the first pose boots,
  // because the run that leaks it can never clean up after itself.
  sweepStaleChrome({ minAgeSeconds: 60 });
  let reported = 0;
  for (const pose of poses) {
    // Chrome from the previous pose is still exiting, and a launch that overlaps it loses the
    // navigation ("Navigating frame was detached"). This is a gap for a process to die, not a retry:
    // nothing is being re-attempted and nothing is being hidden.
    await new Promise((resolve) => setTimeout(resolve, 2500));
    const status = await run(["scripts/room-bg-check.mjs", "--pose", pose, "--port", String(PORT), "--dir", "/tmp/room-bg"]);
    reported += 1;
    if (status !== 0) code = status;
  }
  if (reported < poses.length) {
    console.error(`[harness] only ${reported} of ${poses.length} room poses reported`);
    code = 1;
  }
  if (poses.length === 1 && code === 0) console.log(`[harness] room background: "${poses[0]}" encloses the player`);
} catch (error) {
  code = 1;
  console.error(`[harness] room background check failed: ${error && error.message}`);
} finally {
  server.close();
}
if (code !== 0) console.error(`[harness] room background check failed with exit ${code}`);
process.exit(code);
