import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const read = (path) => {
  assert.ok(existsSync(path), `Required file is missing: ${path}`);
  return readFileSync(path, "utf8");
};

const html = read("index.html");
const builtHtml = read("dist/index.html");
const game = read("src/game/Game.ts");
const level = read("src/game/scenes/GrayboxLevel.ts");
const objectives = read("src/game/systems/ObjectiveSystem.ts");
const checkpoint = read("src/game/systems/CheckpointSystem.ts");
const manifest = JSON.parse(read("public/manifest.webmanifest"));
const serviceWorker = read("public/sw.js");
const accessibility = read("src/game/systems/AccessibilitySettingsSystem.ts");
const packageJson = JSON.parse(read("package.json"));
const characterRig = read("src/game/systems/CharacterRigSystem.ts");

for (const id of [
  "application-canvas", "story-note", "story-note-title", "story-note-body",
  "story-note-close", "settings-action", "settings-panel",
  "setting-reduced-motion", "setting-high-contrast", "undercroft-status",
  "performance-status", "generator-fuse"
]) {
  assert.ok(html.includes(`id="${id}"`) || level.includes(`"${id}"`), `Missing UI/level element: ${id}`);
}

for (const id of ["generator-fuse", "generator-console", "checkpoint-undercroft", "patient-note", "incident-report"]) {
  assert.ok(level.includes(`"${id}"`), `Missing gameplay target: ${id}`);
}
assert.ok(game.includes("hasGeneratorFuse") && game.includes("substationOnline"), "Substation progression is not wired.");
assert.ok(objectives.includes('title: "Find the substation fuse"'), "Undercroft objective is missing.");
assert.equal((objectives.match(/title: "/g) ?? []).length, 7, "Expected exactly seven main objectives.");
assert.ok(checkpoint.includes("data.hasGeneratorFuse === undefined"), "Existing version-1 saves must remain valid.");
assert.equal(manifest.display, "standalone", "PWA display mode must remain standalone.");
assert.ok(manifest.icons?.some((icon) => icon.src === "/nightfall-icon.svg"), "PWA icon is missing.");
assert.ok(serviceWorker.includes('CACHE_NAME = CACHE_PREFIX + "v2"'), "Offline cache version was not advanced.");
assert.ok(serviceWorker.includes("async function precacheAppShell") && serviceWorker.includes("html.matchAll"), "Built JS/CSS entrypoints must be pre-cached during install.");
assert.ok(serviceWorker.includes("skipWaiting") && serviceWorker.includes("clients.claim"), "Service worker lifecycle is incomplete.");

const builtAssets = [...builtHtml.matchAll(/(?:src|href)\s*=\s*["'](\/assets\/[^"']+\.(?:m?js|css))["']/gi)]
  .map((match) => match[1]);
assert.ok(builtAssets.some((asset) => /\.m?js$/i.test(asset)), "Production JS entrypoint is missing from dist/index.html.");
assert.ok(builtAssets.some((asset) => /\.css$/i.test(asset)), "Production CSS entrypoint is missing from dist/index.html.");
for (const asset of builtAssets) {
  assert.ok(existsSync(`dist${asset}`), `Production asset referenced by index.html is missing: ${asset}`);
}

assert.ok(accessibility.includes("prefers-reduced-motion") && accessibility.includes("highContrast"), "Accessibility preferences are incomplete.");
assert.ok(level.includes("createProceduralCharacter") && game.includes("characterRigs.update"), "Procedural characters are not integrated into the game loop.");
assert.ok(characterRig.includes('"player" | "stalker"') && characterRig.includes("dataset.reducedMotion"), "Character rig archetypes or reduced-motion handling are missing.");
assert.equal(packageJson.scripts["verify:content"], "node scripts/verify-content.mjs", "Content verification script is not registered.");

for (let sprint = 8; sprint <= 15; sprint += 1) {
  const path = `docs/SPRINT-${String(sprint).padStart(2, "0")}.md`;
  read(path);
}
for (const path of [
  "docs/SPRINT-16.md", "docs/CHARACTER-BIBLE.md", "docs/ENEMY-CREATURE-DESIGN.md",
  "docs/ANIMATION-SYSTEM.md", "docs/AI-BEHAVIOR.md", "docs/ASSET-LICENSES.md",
  "docs/CHARACTER-DEVELOPMENT-REPORT.md"
]) read(path);
read("docs/RELEASE-CHECKLIST.md");

console.log("NIGHTFALL content verification passed.");
