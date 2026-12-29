import { execFileSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * The stamp a frame can be checked against.
 *
 * A frame was produced today from a module five days stale, and nothing in the picture said so: it
 * looked current because it was a picture of the game. The build now carries a stamp - the head, the
 * number of dirty files, and a hash of every source file's size and mtime - so a harness can ask the
 * page what it is running and compare it with the tree it thinks it is shooting.
 */
const walk = (dir, out = []) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|mts|json)$/.test(entry.name)) {
      const st = statSync(full);
      out.push(`${full}:${st.size}:${Math.round(st.mtimeMs)}`);
    }
  }
  return out;
};

export function buildStamp(root = process.cwd()) {
  let head = "no-git";
  let dirty = 0;
  try { head = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: root, encoding: "utf8" }).trim(); } catch (e) { /* not a repo */ }
  try { dirty = execFileSync("git", ["status", "--porcelain"], { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean).length; } catch (e) { /* not a repo */ }
  const files = walk(join(root, "src")).sort().join("|");
  let h = 0;
  for (let i = 0; i < files.length; i += 1) h = (Math.imul(31, h) + files.charCodeAt(i)) | 0;
  return `${head}.${dirty}.${(h >>> 0).toString(16)}`;
}
