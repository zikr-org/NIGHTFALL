/**
 * Build the TTS manifest for the spoken lines from src/game/content/voice-lines.json.
 *
 * The runtime never reads this file: it reads voice-lines.json directly. This exists so the
 * voice generation pass can be reproduced, and so the lines live in exactly one place.
 *
 *   node scripts/voice-manifest.mjs > /downloads/nf-voice-manifest.json
 */
import fs from "node:fs";
import path from "node:path";

const source = path.join(process.cwd(), "src/game/content/voice-lines.json");
const data = JSON.parse(fs.readFileSync(source, "utf8"));

const lines = data.lines.map((line) => {
  const speaker = data.speakers[line.speaker];
  if (!speaker) throw new Error(`unknown speaker ${line.speaker} on ${line.id}`);
  return { id: line.id, text: line.text, voice: speaker.voice, instructions: speaker.instructions };
});

process.stdout.write(JSON.stringify({ version: data.version, count: lines.length, lines }, null, 2) + "\n");
