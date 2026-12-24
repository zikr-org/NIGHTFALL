/**
 * Browser lifetime guard.
 *
 * Every harness script in this directory launches headless Chrome, and every one of
 * them closes it on the paths that reach the end of the script. What they do not
 * cover is the path where the *script itself* is killed - a timeout in the shell, a
 * CI step cancelled, a SIGTERM - because a SIGKILL cannot be caught and the browser
 * is left orphaned. That is how 88 dead Chrome processes accumulated on the build
 * box and starved the next run of memory: the harness that timed out left its
 * children behind, and the next harness booted behind them.
 *
 * Two things here, and they solve different halves of the problem:
 *
 *   launchGuarded(opts)  launches the browser and registers a handler for the
 *                        signals a script CAN catch (SIGINT, SIGTERM, SIGHUP,
 *                        uncaughtException, unhandledRejection) so the browser is
 *                        closed on the way out. This is the polite half.
 *
 *   sweepStaleChrome()   kills headless Chrome processes that are older than
 *                        --min-age-seconds and whose command line marks them as
 *                        ours. This is the half that survives a SIGKILL, because it
 *                        runs at the start of the NEXT run rather than at the end
 *                        of the dead one. Call it before a harness that needs the
 *                        box to itself.
 *
 * The sweep is deliberately narrow: it matches only processes whose args contain
 * both "google-chrome" (or "chromium") and "--headless", and only when they are
 * older than the minimum age, so a browser that another script started a moment
 * ago is never taken out from under it.
 */
import { execFileSync } from "node:child_process";
import puppeteer from "puppeteer-core";

const OUR_BROWSER = ["google-chrome", "chromium", "chrome-headless-shell"];

function psLines() {
  try {
    return execFileSync("ps", ["-eo", "pid=,etimes=,args="], { encoding: "utf8" })
      .split("\n")
      .filter(Boolean);
  } catch {
    return [];
  }
}

export function listStaleChrome(minAgeSeconds = 60) {
  const out = [];
  for (const line of psLines()) {
    const m = line.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/);
    if (!m) continue;
    const pid = Number(m[1]);
    const age = Number(m[2]);
    const args = m[3];
    if (!OUR_BROWSER.some((b) => args.includes(b))) continue;
    if (!args.includes("--headless")) continue;
    if (age < minAgeSeconds) continue;
    out.push({ pid, age, args });
  }
  return out;
}

export function sweepStaleChrome({ minAgeSeconds = 60, quiet = false } = {}) {
  const stale = listStaleChrome(minAgeSeconds);
  for (const p of stale) {
    try {
      process.kill(p.pid, "SIGKILL");
    } catch {
      /* already gone */
    }
  }
  if (!quiet) {
    console.log(`[chrome-guard] swept ${stale.length} stale headless browser process(es) older than ${minAgeSeconds}s`);
  }
  return stale.length;
}

export async function launchGuarded(options, { onSignal } = {}) {
  const browser = await puppeteer.launch(options);
  let closed = false;

  const close = async () => {
    if (closed) return;
    closed = true;
    try {
      await browser.close();
    } catch {
      /* the browser may already be gone */
    }
  };

  const onExit = () => {
    // Synchronous last resort: the browser process is a child of this one, so killing
    // the group takes any renderer with it.
    try {
      const pid = browser.process()?.pid;
      if (pid) process.kill(-pid, "SIGKILL");
    } catch {
      /* not a group leader, or already gone */
    }
  };

  const onCaught = async (signal) => {
    try {
      await close();
    } finally {
      if (onSignal) onSignal(signal);
      process.exit(1);
    }
  };

  process.on("exit", onExit);
  process.on("SIGINT", () => void onCaught("SIGINT"));
  process.on("SIGTERM", () => void onCaught("SIGTERM"));
  process.on("SIGHUP", () => void onCaught("SIGHUP"));
  process.on("uncaughtException", (e) => {
    console.error(e);
    void onCaught("uncaughtException");
  });
  process.on("unhandledRejection", (e) => {
    console.error(e);
    void onCaught("unhandledRejection");
  });

  const originalClose = browser.close.bind(browser);
  browser.close = async () => {
    closed = true;
    return originalClose();
  };
  return browser;
}
