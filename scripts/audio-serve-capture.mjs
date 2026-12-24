/**
 * Run the audio capture against the built dist/ instead of a dev server.
 *
 * audio-check.mjs wants a page on 127.0.0.1:5173. Starting `vite` there is a second process
 * that dies between bash calls, and the dev server also re-transforms on every request, which
 * is one more thing between the measurement and the game. So serve the production build that
 * was just gated from this process, on the port the capture expects, then hand over to it.
 *
 * Usage: node scripts/audio-serve-capture.mjs [group]   (group defaults to rooms)
 */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(process.env.CAPTURE_DIR || "dist-harness");
const types = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".wasm": "application/wasm", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp",
  ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav",
  ".woff2": "font/woff2", ".svg": "image/svg+xml"
};

const server = createServer(async (req, res) => {
  const rel = decodeURIComponent((req.url ?? "/").split("?")[0]);
  const file = path.join(root, rel === "/" ? "index.html" : rel);
  if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    const fallback = await readFile(path.join(root, "index.html"));
    res.writeHead(200, { "content-type": "text/html" });
    res.end(fallback);
  }
});

await new Promise((resolve) => server.listen(5173, "127.0.0.1", resolve));
console.log("[serve] dist on 127.0.0.1:5173");

process.argv[2] = process.argv[2] ?? "rooms";
try {
  await import("./audio-check-rooms.mjs");
} finally {
  server.close();
}
