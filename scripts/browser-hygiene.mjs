/** Kill browser processes left behind by runs that were killed before they could close themselves.
 *  A timed-out render leaves an orphan chrome whose parent is init; they accumulate, and then every
 *  later harness boot is slow enough to time out in turn. 88 of them were sitting on this box. */
import { execSync } from "node:child_process";

export function killStaleBrowsers({ minAgeSeconds = 60, quiet = false } = {}) {
  let killed = 0;
  try {
    const out = execSync("ps -eo pid,ppid,etimes,comm", { encoding: "utf8" }).split("\n");
    for (const line of out) {
      const parts = line.trim().split(/\s+/);
      if (parts.length < 4) continue;
      const [pid, ppid, etimes, comm] = parts;
      if (!/chrome/i.test(comm)) continue;
      if (Number(etimes) < minAgeSeconds) continue;
      if (Number(ppid) !== 1) continue; // only orphans: never a browser a live run is using
      try { process.kill(Number(pid), "SIGKILL"); killed += 1; } catch { /* already gone */ }
    }
  } catch { /* ps unavailable: nothing to do */ }
  if (!quiet) console.log(`[hygiene] cleared ${killed} orphaned browser process(es)`);
  return killed;
}

if (process.argv[1]?.endsWith("browser-hygiene.mjs")) killStaleBrowsers({ minAgeSeconds: 0 });
