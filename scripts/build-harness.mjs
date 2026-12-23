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
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";

const PORT = Number(process.env.ROOM_CHECK_PORT ?? 5174);
const DIR = process.env.ROOM_CHECK_DIR ?? "dist-harness";
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".webp": "image/webp" };

// Its own output directory, never dist/: the harness bundle exposes window.__nightfall, and
// verify-content.mjs asserts that the debug harness never reaches the production bundle. Writing
// the harness build into dist/ made that assertion fail - correctly - the first time this ran.
execFileSync(process.execPath, ["node_modules/vite/bin/vite.js", "build", "--mode", "harness", "--outDir", DIR, "--emptyOutDir"], { stdio: "inherit" });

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
  const poses = execFileSync(process.execPath, ["scripts/room-bg-check.mjs", "--list"], { encoding: "utf8" })
    .split("\n").map((line) => line.trim()).filter(Boolean);
  if (poses.length === 0) throw new Error("room-bg-check --list printed no poses");
  // One pose per process, ORed: under SwiftShader this game will not boot twice in one browser, so
  // six poses in one process is not available and never was.
  let reported = 0;
  for (const pose of poses) {
    // Chrome from the previous pose is still exiting, and a launch that overlaps it loses the
    // navigation ("Navigating frame was detached"). This is a gap for a process to die, not a retry:
    // nothing is being re-attempted and nothing is being hidden.
    await new Promise((resolve) => setTimeout(resolve, 2500));
    try {
      execFileSync(process.execPath, ["scripts/room-bg-check.mjs", "--pose", pose, "--port", String(PORT), "--dir", "/tmp/room-bg"], { stdio: "inherit" });
      reported += 1;
    } catch (error) {
      reported += 1;
      code = typeof error.status === "number" && error.status !== 0 ? error.status : 1;
    }
  }
  if (reported < poses.length) {
    console.error(`[harness] only ${reported} of ${poses.length} room poses reported`);
    code = 1;
  }
} catch (error) {
  code = 1;
  console.error(`[harness] room background check failed: ${error && error.message}`);
} finally {
  server.close();
}
if (code !== 0) console.error(`[harness] room background check failed with exit ${code}`);
process.exit(code);
