import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const read = (path) => {
  assert.ok(existsSync(path), `Required file is missing: ${path}`);
  return readFileSync(path, "utf8");
};

const html = read("index.html");
const styles = read("src/styles.css");
const builtHtml = read("dist/index.html");
const game = read("src/game/Game.ts");
const main = read("src/main.ts");
const level = read("src/game/scenes/GrayboxLevel.ts");
const objectives = read("src/game/systems/ObjectiveSystem.ts");
const checkpoint = read("src/game/systems/CheckpointSystem.ts");
const manifest = JSON.parse(read("public/manifest.webmanifest"));
const serviceWorker = read("public/sw.js");
const accessibility = read("src/game/systems/AccessibilitySettingsSystem.ts");
const packageJson = JSON.parse(read("package.json"));
const viteConfig = read("vite.config.ts");
const characterRig = read("src/game/systems/CharacterRigSystem.ts");
const monsterModel = read("src/game/systems/MonsterModelSystem.ts");
const stalkerAi = read("src/game/systems/StalkerAISystem.ts");
const dhikr = read("src/game/systems/DhikrSystem.ts");
const dhikrLines = read("src/game/content/dhikrLines.ts");
const soundscape = read("src/game/systems/SoundscapeSystem.ts");
const monsterRoster = read("src/game/systems/MonsterRoster.ts");
const monsterDirector = read("src/game/systems/MonsterDirector.ts");
const monsterModels = read("src/game/systems/MonsterModelSystem.ts");
const monsterVoices = read("src/game/systems/MonsterVoices.ts");
const playerController = read("src/game/systems/PlayerController.ts");
const touchControls = read("src/game/systems/TouchControls.ts");
const touchStyles = read("src/game/systems/touch-controls.css");

assert.ok(styles.includes("#story-note-body") && styles.includes("white-space: pre-line"), "Found story documents must preserve authored line breaks.");

for (const id of [
  "application-canvas", "story-note", "story-note-title", "story-note-body",
  "story-note-close", "settings-action", "settings-panel",
  "setting-reduced-motion", "setting-high-contrast", "undercroft-status",
  "performance-status", "generator-fuse"
]) {
  assert.ok(html.includes(`id="${id}"`) || level.includes(`"${id}"`), `Missing UI/level element: ${id}`);
}

for (const id of ["fear-track", "fear-fill", "fear-value", "voice-line", "voice-text", "voice-mode", "voice-status"]) {
  assert.ok(html.includes(`id="${id}"`), `Missing voice/fear HUD element: ${id}`);
}

assert.ok(game.includes('case "night-shift-log"') && game.includes("سجل الوردية الليلية"), "The new story pickup must open its authored Arabic document.");

for (const id of ["generator-fuse", "generator-console", "checkpoint-undercroft", "patient-note", "incident-report", "night-shift-log"]) {
  assert.ok(level.includes(`"${id}"`), `Missing gameplay target: ${id}`);
}
assert.ok(game.includes("hasGeneratorFuse") && game.includes("substationOnline"), "Substation progression is not wired.");
assert.ok(objectives.includes('title: "دوّر على فيوز المحطة"'), "Undercroft objective is missing.");
assert.equal((objectives.match(/title: "/g) ?? []).length, 7, "Expected exactly seven main objectives.");
assert.ok(checkpoint.includes("data.hasGeneratorFuse === undefined"), "Existing version-1 saves must remain valid.");
assert.equal(manifest.display, "standalone", "PWA display mode must remain standalone.");
assert.ok(manifest.icons?.some((icon) => icon.src === "/nightfall-icon.svg"), "PWA icon is missing.");
assert.ok(serviceWorker.includes('CACHE_NAME = CACHE_PREFIX + "v3"'), "Offline cache version was not advanced.");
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
assert.match(characterRig, /const length = isArm \? 0\.53 : 0\.4/, "Character leg geometry must keep boots at floor height.");
assert.match(characterRig, /Player_Left_Leg.*-0\.25/);
assert.match(characterRig, /Stalker_Left_Leg.*-0\.25/);
assert.match(characterRig, /new pc\.Vec3\(x, 0\.115, -0\.292\)/, "Facial details must face local -Z, the PlayCanvas lookAt direction.");
assert.match(monsterModel, /eye\.enabled = motion === "hunt" \|\| motion === "scare" \|\| motion === "attack"/, "Stalker eyes must be enabled for hunt/scare/attack only.");
assert.ok(monsterModel.includes('"stalker_run"') && monsterModel.includes('"stalker_search"') && monsterModel.includes('"stalker_stun"'), "The custom Stalker rig clip aliases are missing.");
assert.ok(monsterModel.includes('findByName("Stalker_Chase_Eyes")'), "The custom rig's authored chase-eye mesh must be reused.");
assert.ok(monsterModel.includes("this.groundModel(model, definition)"), "Monster GLBs must be grounded at load time.");
assert.ok(game.includes("stalkerModel?.update(dt)"), "The separately mounted Stalker model must run animated grounding updates too.");
assert.ok(game.includes('investigate: "search"') && game.includes('stunned: "stun"'), "The primary Stalker AI states must map to the rig's semantic clips.");
assert.ok(game.includes('stalkerActionOverride ?? STALKER_MOTION[stalkerAI.currentState]'), "The Stalker attack wind-up must trigger its authored attack animation.");
assert.ok(monsterRoster.includes("VITE_STALKER_MODEL_URL"), "The Stalker rig must support a deploy-time model URL override.");
assert.ok(monsterRoster.includes("preserveSourceMaterials"), "The external Stalker must preserve its authored PBR materials.");
assert.ok(monsterModel.includes("preserveImportedMaterials(model)"), "The imported Stalker PBR materials must not be replaced by the generated atlas material.");
assert.ok(monsterModel.includes("entry.groundingElapsed < 0.18"), "Animated grounding must run on a throttled cadence.");
assert.ok(monsterModel.includes("const penetration = -minWorldY"), "Animated grounding must measure the current posed geometry.");
assert.ok(monsterModel.includes("penetration <= 0.012 || penetration > 0.25"), "Animated grounding must keep its dead zone and severe-rig guard.");
assert.ok(monsterModel.includes("Math.min(penetration, 0.08)"), "Animated floor corrections must be bounded.");
assert.ok(monsterDirector.includes("blockedFor: number"), "Monster hunt stall tracking is missing.");
assert.ok(monsterDirector.includes("entry.blockedFor >= 1.35"), "Blocked hunts must retreat after the bounded grace period.");
assert.ok(monsterDirector.includes("minimumProgressSpeed"), "Blocked-hunt detection must be based on measured movement progress.");
assert.match(stalkerAi, /this\.stalker\.enabled = true/, "Reduced Motion must not hide an active Stalker.");
assert.match(stalkerAi, /const hasAttackLineOfSight = this\.hasLineOfSight\(\)/, "Stalker attacks must require a clear line of sight.");
assert.match(stalkerAi, /attackDistance <= 1\.6 && hasAttackLineOfSight/, "Stalker wind-up must not begin through cover.");
assert.match(stalkerAi, /attackDistance <= 1\.85 && this\.hasLineOfSight\(\)/, "Stalker impact must re-check line of sight.");
assert.match(stalkerAi, /crouchedPosition\.y = 0\.45/);
assert.match(stalkerAi, /recoveredPosition\.y = 0\.95/);
const bootClearance = (rootY, rootScaleY, pivotY, angleDegrees) => {
  const radians = angleDegrees * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.abs(Math.sin(radians));
  const centerY = -0.4 * cos - 0.09 * sin;
  const halfHeight = 0.08 * cos + 0.21 * sin;
  return rootY + rootScaleY * (pivotY + centerY - halfHeight);
};
assert.ok(bootClearance(0.9, 1, -0.25, 0.62 * 48) > 0, "Player boots must clear the floor throughout a run stride.");
assert.ok(bootClearance(0.95, 1.1, -0.25, 0.76 * 48) > 0, "Stalker boots must clear the floor throughout a chase stride.");
assert.ok(bootClearance(0.45, 0.58, -0.25, 0.05 * 48) > 0, "Stalker boots must remain grounded while stunned.");
assert.equal(packageJson.scripts["verify:content"], "node scripts/verify-content.mjs", "Content verification script is not registered.");

// The survivor's voice is automatic: no key, no button, no input path at all.
assert.ok(!dhikr.includes("addEventListener(\"click\"") && !dhikr.includes("addEventListener(\"pointerdown\""), "The dhikr voice must not have an input control.");
assert.ok(!/pc\.KEY_[A-Z]/.test(dhikr), "The dhikr voice must not be bound to a key.");
assert.ok(!html.includes('id="dhikr-action"'), "The dhikr hold button must stay removed.");
assert.match(dhikr, /fear >= DHIKR_TUNING\.calmThreshold/, "Muttering must be driven by the fear state.");
assert.match(dhikr, /calmPerSecond/, "Muttering must calm the survivor down.");
assert.match(dhikr, /scareSilenceRemaining/, "The voice must stop for a scare instead of playing under it.");
assert.ok(dhikrLines.includes("DHIKR_CYCLE") && (dhikrLines.match(/id: "dhikr-/g) ?? []).length >= 5, "The dhikr cycle is missing or too short.");
assert.match(soundscape, /utterance\.pitch = 1/, "The placeholder voice must never pitch-shift the words.");
assert.ok(soundscape.includes("PLACEHOLDER VOICE"), "The placeholder voice must stay labelled in the code.");
assert.ok(stalkerAi.includes("playerNoise"), "The voice must reach the Stalker's hearing as a subtle noise factor.");
assert.ok(game.includes("new TouchControls()") && game.includes("touch.destroy()"), "Touch controls must be created and destroyed by the game lifecycle.");
assert.ok(viteConfig.includes("manualChunks") && viteConfig.includes('return "playcanvas"'), "PlayCanvas must remain isolated in a cacheable vendor chunk.");
assert.ok(main.includes('await import("./game/Game")'), "The game engine bundle must load after the HTML intro is available.");
assert.ok(main.includes('await import("./game/Game")'), "The game engine bundle must load after the HTML intro is available.");
assert.ok(!main.includes('import { createGame } from "./game/Game"'), "The full game module must not be statically bundled into the entry script.");
assert.ok(game.includes('import("./HospitalDressing")') && game.includes('import("./HospitalLook")') && game.includes("loadHospitalEnhancements"), "Hospital art enhancements must load after the base game starts.");
assert.ok(game.includes("loadCreatureEnhancements") && game.includes("if (destroyed) return"), "Optional systems must respect the game lifecycle and not attach after destroy.");
assert.ok(playerController.includes("this.touch?.moveInput"), "Touch movement must feed the shared player controller.");
assert.equal(game.split("touch.destroy();").length - 1, 1, "Touch controls must be destroyed exactly once.");
assert.ok(game.includes('import("./systems/MonsterDirector")') && game.includes("new directorModule.MonsterDirector") && game.includes("monsters?.update(dt, {"), "Creature systems must be lazy-loaded and receive the current awareness state.");
assert.ok(monsterModels.includes("instantiateRenderEntity") && monsterModels.includes("buildFallback"), "Monster GLBs must keep a visible fallback while loading.");
assert.ok(monsterDirector.includes("hasLineOfSight") && monsterDirector.includes("leash"), "Roaming creatures must retain visibility checks and zone leashes.");
assert.ok(monsterDirector.includes("update(dt: number, awareness: MonsterAwareness") && monsterDirector.includes("!playerHidden && this.hasLineOfSight"), "Roaming creatures must not detect hidden players.");
assert.ok(monsterDirector.includes("nurseStimulus") && monsterDirector.includes("case \"investigate\"") && monsterDirector.includes("lastKnown.copy(playerPosition)"), "The Nurse must investigate the last known source of running/flashlight noise.");
assert.ok(monsterDirector.includes("lastKnown: new pc.Vec3(definition.spawn.x, 0, definition.spawn.z)") && monsterDirector.includes("lastKnown.y = entry.entity.getPosition().y"), "Nurse investigation targets must remain on the creature floor plane.");
assert.ok(monsterDirector.includes("entry.timer -= dt;") && monsterDirector.includes("if (entry.timer <= 0)"), "Nurse investigation must have a hard timeout even when collision prevents reaching the last-known position.");
assert.ok(monsterDirector.includes('case "recoil"') && monsterDirector.includes("crawlerIlluminated") && monsterDirector.includes("this.isInPlayerView(entry, 22, 12.5)"), "Crawler must recoil only when the player flashlight cone actually illuminates it.");
assert.ok(monsterDirector.includes("patientWatched") && monsterDirector.includes("this.isPlayerWatching(entry)") && monsterDirector.includes("patientIsFrozen") && monsterDirector.includes('&& !(definition.id === "patient" && patientWatched)'), "Patient must never enter notice or advance while directly observed.");
assert.ok(monsterDirector.includes("this.hasLineOfSight(origin, target)"), "Player-facing creature perception must respect AABB occlusion.");
assert.ok(monsterDirector.includes('definition.id === "warden"') && monsterDirector.includes('this.enter(entry, "charge")') && monsterDirector.includes('this.enter(entry, "recover")') && monsterDirector.includes("lastKnown, definition.gait.huntSpeed * 1.7"), "Warden must telegraph, charge the last-known point, then expose a recovery window.");
assert.ok(monsterVoices.includes('state.id !== "presence" && now >= channel.nextStep'), "Presence must not emit footstep events.");
assert.ok(game.includes("playerRunning: controller.isRunning") && game.includes("flashlightOn: flashlight.isOn"), "Creature perception must receive current player running and flashlight states.");
assert.ok(game.includes("playerHidden: hiding?.isHidden ?? false") && game.includes("playerRunning: controller.isRunning") && game.includes("flashlightOn: flashlight.isOn"), "The game must pass current hiding, movement and flashlight awareness into the roaming creature director.");
for (const id of ["stalker", "crawler", "presence", "nurse", "patient", "warden"]) {
  assert.ok(monsterRoster.includes(id), `Monster roster is missing ${id}.`);
  assert.ok(existsSync(`public/models/${id}.glb`), `Monster model is missing: public/models/${id}.glb`);
}
for (const asset of [
  "public/textures/concrete-color.jpg", "public/textures/concrete-normal.jpg",
  "public/textures/metal-color.jpg", "public/textures/metal-normal.jpg",
  "public/textures/tiles-color.jpg", "public/textures/tiles-normal.jpg",
  "public/fonts/noto-sans-arabic.woff2"
]) {
  assert.ok(existsSync(asset), `Integrated visual asset is missing: ${asset}`);
}
assert.ok(touchControls.includes("pointerdown") && touchControls.includes("onLook"), "Touch controls must support separate movement and camera pointers.");
assert.match(touchStyles, /#nf-touch\s*\{[^}]*z-index:\s*1;/s, "Touch zones must stay below the interactive HUD layer.");
read("docs/ARABIC-VOICE-SCRIPT.md");

for (let sprint = 8; sprint <= 15; sprint += 1) {
  const path = `docs/SPRINT-${String(sprint).padStart(2, "0")}.md`;
  read(path);
}
for (const path of [
  "docs/SPRINT-16.md", "docs/SPRINT-17.md", "docs/SPRINT-18.md", "docs/SPRINT-19.md", "docs/SPRINT-20.md", "docs/SPRINT-21.md", "docs/SPRINT-22.md", "docs/CHARACTER-BIBLE.md", "docs/ENEMY-CREATURE-DESIGN.md",
  "docs/ANIMATION-SYSTEM.md", "docs/AI-BEHAVIOR.md", "docs/ASSET-LICENSES.md",
  "docs/CHARACTER-DEVELOPMENT-REPORT.md", "docs/STORY-BIBLE.md", "docs/ROADMAP-17-22.md"
]) read(path);
read("docs/RELEASE-CHECKLIST.md");
const notoOfl = read("third_party/licenses/NotoArabic-OFL.txt");
assert.ok(notoOfl.includes("SIL OPEN FONT LICENSE Version 1.1") && notoOfl.includes("Copyright 2022 The Noto Project Authors"), "The bundled Noto Arabic font license notice must be retained alongside the font.");

console.log("NIGHTFALL content verification passed.");
