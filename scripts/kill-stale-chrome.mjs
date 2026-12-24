/**
 * Sweep headless browsers left behind by a run that was killed before it could close them.
 *
 * Usage: node scripts/kill-stale-chrome.mjs [--min-age 60] [--quiet]
 *
 * A SIGKILLed harness cannot clean up after itself, so the cleanup has to happen at the
 * start of the next run. Only processes whose command line contains a Chrome binary name
 * AND --headless are touched, and only when they are older than --min-age seconds, so a
 * browser another script started a moment ago is never killed out from under it.
 */
import { sweepStaleChrome } from "./lib/browser-guard.mjs";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};

const minAge = Number(arg("min-age", "60"));
const quiet = process.argv.includes("--quiet");
const killed = sweepStaleChrome({ minAgeSeconds: minAge, quiet });
process.exit(killed > 0 ? 0 : 0);
