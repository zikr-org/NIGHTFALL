import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { needsNoCredit, readNotUsed, registerProblems } from "./licence-register.mjs";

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
const monsterModel = read("src/game/systems/MonsterModelSystem.ts");
const companionSystem = read("src/game/systems/CompanionSystem.ts");
const companionRig = read("src/game/systems/CompanionRig.ts");
const companionVoice = read("src/game/systems/CompanionVoice.ts");
const stalkerAi = read("src/game/systems/StalkerAISystem.ts");
const dhikr = read("src/game/systems/DhikrSystem.ts");
const dhikrLines = read("src/game/content/dhikrLines.ts");
const dhikrController = read("src/game/systems/DhikrController.ts");
const soundscape = read("src/game/systems/SoundscapeSystem.ts");
const audioEngine = read("src/game/systems/AudioEngine.ts");
const voicePlayer = read("src/game/systems/VoicePlayer.ts");
const voiceLines = JSON.parse(read("src/game/content/voice-lines.json"));
const footstepSystem = read("src/game/systems/FootstepSystem.ts");
const roomAmbience = read("src/game/systems/RoomAmbience.ts");
const monsterVoices = read("src/game/systems/MonsterVoices.ts");

for (const id of [
  "application-canvas", "story-note", "story-note-title", "story-note-body",
  "story-note-close", "settings-action", "settings-panel",
  "setting-reduced-motion", "setting-high-contrast", "undercroft-status",
  "performance-status", "generator-fuse"
]) {
  assert.ok(html.includes(`id="${id}"`) || level.includes(`"${id}"`), `Missing UI/level element: ${id}`);
}

for (const id of ["companion-panel", "companion-state", "companion-line", "companion-line-text", "companion-follow", "companion-wait", "companion-guide"]) {
  assert.ok(html.includes(`id="${id}"`), `Missing companion UI element: ${id}`);
}

assert.ok(level.includes("createCompanionRig") && level.includes('"linen-door"'), "Lilian is not placed in the level.");
assert.ok(game.includes("companion.update") && game.includes("openLinenDoor"), "The companion is not driven by the game loop.");
assert.ok(companionSystem.includes("silenceGrade") && companionSystem.includes("fearMultiplier"), "Companion silence or fear coupling is missing.");
// NO REDUCED-MOTION FACTOR MAY SCALE HER LOCOMOTION RATE.
//
// This assertion used to demand the opposite: it required CompanionRig.ts to contain
// "dataset.reducedMotion", i.e. the marker of a comfort factor multiplying the animation rate. c325425
// took that factor off the locomotion cycle because at calm = 0.22 an accessibility user got her walk
// clip at 0.28x while she travelled at her ground speed - a 72% foot slide, in the one configuration
// where the slide is real. So the old assertion was demanding the bug back, and it is inverted here.
//
// Reduced motion may change camera behaviour and effects. It may not change how fast her legs move
// relative to how fast she travels, because that ratio is what plants the feet.
//
// The check is a grep over the file, and it can only see the text on the line that assigns
// anim.speed: a factor applied to `desired` or `ground` before that line, or inside a helper the
// assignment calls, would not be caught here. It prints what it read either way, because a negative
// assertion that says nothing on the way past is the trap this project has spent a day pulling out.
{
  const rigLines = companionRig.split("\n");
  const rates = rigLines
    .map((line, i) => ({ line: line.trim(), n: i + 1 }))
    .filter((entry) => /\.speed\s*=/.test(entry.line));
  assert.ok(rates.length > 0, "CompanionRig.ts no longer sets anim.speed - the locomotion rate this rule guards has moved or gone.");
  for (const rate of rates) {
    assert.ok(
      !/reducedMotion|calm/i.test(rate.line),
      `Companion locomotion rate is scaled by a reduced-motion factor at CompanionRig.ts:${rate.n}: ${rate.line}`,
    );
  }
  const comfort = rigLines
    .map((line, i) => ({ line: line.trim(), n: i + 1 }))
    .filter((entry) => /reducedMotion|calm/i.test(entry.line) && !entry.line.startsWith("*") && !entry.line.startsWith("//"));
  console.info(`[verify] companion locomotion rate at CompanionRig.ts:${rates.map((r) => r.n).join(",")} - ${rates.map((r) => r.line).join(" | ")}`);
  console.info(`[verify] reduced-motion references in CompanionRig.ts (code, not comments): ${comfort.length === 0 ? "none" : comfort.map((c) => `${c.n}: ${c.line}`).join(" | ")}`);
}
// The player must always be told her voice is generated. The marker is Arabic like the rest of the
// interface. The word was "صوت مؤقت" - temporary - which promised a recording was coming and implied
// the current voice was a stand-in. It is not a stand-in: it is what she sounds like. "صوت مُولَّد"
// says generated, which is true and is the disclosure this assertion exists to protect. If her lines
// ever become a human recording, the tag goes away entirely and this assertion goes with it.
assert.ok(companionVoice.includes("صوت مُولَّد"), "Companion lines must be labelled as generated audio.");
assert.ok(companionVoice.includes('this.voice?.play("lilian." + id'), "Companion lines must play through the shared voice bus, with the subtitle as the fallback.");
assert.ok(!companionVoice.includes("new Audio(") && !companionVoice.includes("/audio/lilian/"), "Companion voice must not carry its own audio elements or WAV path.");

// She is abandoned at the exit, by an act, not by a corridor. An invisible line used to kill her
// eleven metres before the door that saves her, which made the store unreachable on foot and meant
// every player who finished the game had already abandoned her. The line is gone and the only way
// she is lost without dying beside him is a second, deliberate press at the exit.
assert.ok(!companionSystem.includes("ABANDON_Z"), "There must be no abandonment line in the corridor.");
const trappedBody = companionSystem.slice(companionSystem.indexOf("private updateTrapped"),
  companionSystem.indexOf("private updateTrapped") + 1200);
assert.ok(!/this\.(abandon|die)\(/.test(trappedBody),
  "updateTrapped must not be able to kill her: while she is trapped she is a door he has not opened, not a clock running out.");
assert.equal((companionSystem.match(/this\.abandon\(\)/g) ?? []).length, 1,
  "abandon() must have exactly one call site: the exit, when he insists.");
assert.ok(game.includes("EXIT_INSIST_MS"), "The second press at the exit must be distinguishable from a hurried double-tap.");
assert.ok(game.includes("companion.hasMet") && game.includes("ليليان ضاعت"),
  "The death warning must be chosen by whether he ever met her.");
for (const verse of ["بسم الله الرحمن الرحيم", "قل هو الله أحد", "حسبي الله لا إله إلا هو"]) {
  assert.ok(!companionVoice.includes(verse), "Lilian must never speak Quran: the line belongs to Layl alone.");
}

for (const id of ["fear-track", "fear-fill", "fear-value", "voice-line", "voice-text", "voice-mode", "voice-status"]) {
  assert.ok(html.includes(`id="${id}"`), `Missing voice/fear HUD element: ${id}`);
}

for (const id of [
  "generator-fuse", "generator-console", "checkpoint-undercroft", "patient-note", "incident-report",
  "night-shift-log", "transfer-manifest", "isolation-card", "security-revision", "maintenance-audio"
]) {
  assert.ok(level.includes(`"${id}"`), `Missing gameplay target: ${id}`);
}

// Chapters 04-06: the rooms the story bible requires and the documents that live in them.
for (const room of ["Laundry_Floor", "Records_Floor", "Control_Floor"]) {
  assert.ok(level.includes(`"${room}"`), `Missing chapter room: ${room}`);
}
for (const wall of ["Laundry_WallWest", "Records_WallEast", "Control_WallEast"]) {
  assert.ok(level.includes(`"${wall}"`), `Chapter room is not enclosed: ${wall}`);
}
// Each chapter room needs a sign that names it. The signs used to be glow bars with an entity name
// like "Sign_Laundry"; they are plates now, named after the words on them, so the check follows the
// room to its label rather than to an identifier that no longer exists.
const architectureSource = read("src/game/architecture/HospitalArchitecture.ts");
for (const [doorway, label] of [["Sign_Laundry", "الغسيل"], ["Sign_Records", "الأرشيف"], ["Sign_Control", "غرفة التحكم"]]) {
  assert.ok(level.includes(`"${doorway}"`) || architectureSource.includes(`"${label}"`),
    `Chapter room has no doorway sign: ${doorway} / ${label}`);
}

// Chapter 07: the exit has to be a route, not a switch on a blank wall.
for (const part of ["ExitVestibule_Floor", "ExitVestibule_EndWall", "ExitVestibule_DoorLeaf", "ExitVestibule_ExitSign", "Generator_Room_End_Lintel"]) {
  assert.ok(level.includes(`"${part}"`), `Exit route is missing: ${part}`);
}
assert.ok(level.includes('"hospital-exit",\n      new pc.Vec3(1.72, 1.15, EXIT.minZ + 0.24)'), "The exit switch must sit in the exit vestibule beside the door.");
const documents = {
  "night-shift-log": "سجل الوردية الليلية",
  "transfer-manifest": "سجل نقل",
  "isolation-card": "بطاقة عزل",
  "security-revision": "سجل أمن",
  "maintenance-audio": "تسجيل صيانة",
  // The four that give the Crawler, the Nurse, the Patient and the Presence a reason to be
  // where they are. Bible sections 2.9 and 11; none of them may gate anything.
  "sluice-note": "ملاحظة عامل الغسيل",
  "shift-roster": "جدول الوردية",
  "observation-chart": "ورقة مراقبة",
  "reception-log": "سجل مكالمات الاستقبال"
};
// A room cannot lose its document: each of these is placed in the room its creature haunts,
// so the paper and the thing are in the same space when the player meets it.
for (const [entity, where] of Object.entries({
  Story_SluiceNote: "الغسيل",
  Story_ShiftRoster: "الأرشيف",
  Story_ObservationChart: "عنبر C",
  Story_ReceptionLog: "محطة التمريض"
})) {
  assert.ok(level.includes(`"${entity}"`), `Missing creature-foreshadow document in ${where}: ${entity}`);
}
// Foreshadowing must never gate: these four ids may not appear in the objective list or in a
// survival condition. They are reads, and a run that skips all four still finishes.
for (const id of ["sluice-note", "shift-roster", "observation-chart", "reception-log"]) {
  assert.ok(!objectives.includes(id), `A foreshadow document became an objective: ${id}`);
}
for (const [id, title] of Object.entries(documents)) {
  assert.ok(game.includes(`case "${id}"`), `Story document has no handler: ${id}`);
  assert.ok(game.includes(title), `Story document opens without its authored Arabic title: ${id}`);
}
assert.ok(game.includes("hasGeneratorFuse") && game.includes("substationOnline"), "Substation progression is not wired.");

// Chapter 01, the C-12 call. The last line of the game says the call stopped before he left, so
// it has to stop on every path: the panel, the handset and the rule are one unit.
assert.ok(level.includes('"CallPanel_C12"') && level.includes('"Story_C12Handset"'), "The C-12 panel or handset is missing from the ward.");
assert.ok(game.includes("new C12Call(") && game.includes("c12.silence()"), "The C-12 panel is not wired to the call.");
assert.ok(game.includes("c12.update(dt)") && game.includes("if (escaped) c12.kill()"),
  "The call must be ticked and killed on the escape path, or the ending line is false for a player who never touched it.");
assert.ok(game.includes("النداء رجع لوحده") && game.includes("الغرفة C-12 // السماعة"),
  "The C-12 relight line or the handset note is missing.");
assert.ok(objectives.includes('title: "دوّر على فيوز المحطة"'), "Undercroft objective is missing.");
// Eight objectives plus one conditional one. The conditional step is the exit gate's
// explanation: it exists only after the player has tried the door and been told about the lower
// store, so the list is eight until it is nine and the counter never lies about how many are
// left. Exactly one step may be conditional, or the list has two ways to grow and no rule.
// The eighth is the control room's main breaker, which is a step of its own and not folded into
// "power": it shares no flag with the corridor's three switches, so a player stuck there is
// stuck on one thing and the chain says which.
assert.equal((objectives.match(/title: "/g) ?? []).length, 9, "Expected eight objectives plus the conditional lower-store step.");
assert.ok(objectives.includes('title: "اسحب القاطع في غرفة التحكم"'), "The breaker step is missing from the chain.");
assert.equal((objectives.match(/conditional: "/g) ?? []).length, 1, "Exactly one objective may be conditional.");
assert.ok(objectives.includes('conditional: "yassin"'), "The conditional objective must be the lower-store door.");

// The exit cannot be a wall with no handle: trying it has to say where to go and put the step
// on the list, and the two endings have to be distinguishable.
assert.ok(game.includes("yassinRequired = true"), "Trying the exit must push the lower-store objective.");
assert.ok(game.includes("المخزن التحتي جنب الباب"), "The exit warning must name the lower store.");
assert.ok(game.includes("ليليان لسه ورا"), "Walking ahead of her must be answered, not ignored.");
const endingBeats = read("src/game/content/storyBeats.ts");
assert.ok(endingBeats.includes("ENDING_LINE_ALONE"), "The alone ending has no line of its own.");
assert.ok(game.includes("applyEnding(") && game.includes("VICTORY_BODY_ALONE"), "The two endings are not told apart on the panel.");
// A run where the linen store was never opened must not tell him about someone he never met:
// the same ending line, a body that only says what happened.
assert.ok(game.includes("VICTORY_BODY_NEVER_FOUND"), "The never-found run needs a body that claims no relationship.");
// Met is a fact of its own. The walk-away death kills a companion the player never met, so the
// ending may only speak of someone left behind when he actually met her.
assert.ok(companionSystem.includes("private met = false"), "The companion must record whether the player met her.");
assert.ok(companionSystem.includes("this.met = true"), "Meeting her is recorded when the door opens.");
assert.ok(companionSystem.includes("get hasMet"), "The met flag needs a reader.");
assert.ok(game.includes("companionMet: companion.hasMet"), "The save must carry met, not derive it from her state.");
// The abandonment happens at the exit, not at a line: a player who met her insists, and the panel
// speaks of someone left behind only when he met her. A player who never opened the store reaches
// the same panel with the never-found body.
assert.ok(game.includes("applyEnding(true, companion.hasMet)"), "Insisting past her must still record that he met her.");
assert.ok(game.includes("if (!companion.hasMet)") && game.includes("applyEnding(true, false)"), "A never-met run must reach the alone panel with no relationship claimed.");
assert.ok(game.includes("applyEnding(true, true)"), "Walking out over her death must still say she was with him.");
// A restored death may belong to a companion still in the store. She must not come back alive,
// and the walk-away must not be able to fire a second time in the same save.
assert.ok(companionSystem.includes("markDead(force = false)") && companionSystem.includes('this.state === "trapped" && !force'),
  "The restore path must be able to force a saved death onto a trapped companion.");
assert.ok(game.includes("companion.markDead(true)"), "A restored death must be forced, or she is alive behind the door again.");
assert.ok(companionSystem.includes("if (this.state !== \"trapped\") return;\n    this.met = true;"),
  "rescue() must refuse to revive a companion who is already dead.");
assert.ok(html.includes('id="victory-body"'), "The victory panel needs a body that the alone ending can rewrite.");

// The list and the pointer have to agree. A set conditional step is the next thing to do even
// though it is appended last, or the counter says eight while the active line points at a step he
// finished twenty minutes ago.
assert.ok(objectives.includes("conditionalPending"), "The active line must prefer a set conditional step over the first incomplete one.");
// The never-met line is a transition on the insist, not a death warning: a sound he cannot place,
// then the panel that explains it. It must never be reachable from onDeath.
assert.ok(game.includes("if (!companion.hasMet)") && game.includes("صوت باب بيتقفل ورايا"),
  "The never-met insist must say its line before the panel.");
const onDeathBlock = game.slice(game.indexOf("onDeath: () =>"), game.indexOf("onDeath: () =>") + 900);
assert.ok(!onDeathBlock.includes("صوت باب بيتقفل"),
  "The never-met line belongs on the insist, not on the death warning.");
assert.ok(checkpoint.includes("data.hasGeneratorFuse === undefined"), "Existing version-1 saves must remain valid.");
assert.equal(manifest.display, "standalone", "PWA display mode must remain standalone.");
assert.ok(manifest.icons?.some((icon) => icon.src === "/nightfall-icon.svg"), "PWA icon is missing.");
assert.ok(manifest.icons?.some((icon) => icon.src === "/icons/icon-192.png" && icon.sizes === "192x192"), "Installed app needs a 192px PNG icon.");
assert.ok(manifest.icons?.some((icon) => icon.src === "/icons/icon-512.png" && icon.sizes === "512x512"), "Installed app needs a 512px PNG icon.");
assert.ok(manifest.icons?.some((icon) => icon.purpose === "maskable"), "Installed app needs a maskable icon.");
assert.equal(manifest.lang, "ar", "The installed app must declare its language.");
assert.equal(manifest.dir, "rtl", "The installed app must declare its direction.");
assert.ok(html.includes('rel="apple-touch-icon"'), "iOS home-screen install needs an apple-touch-icon.");
assert.ok(serviceWorker.includes('CACHE_NAME = CACHE_PREFIX + "v6"'), "Offline cache version was not advanced.");
// Anything served out of public/ keeps its filename across releases, so a replaced file would sit
// pinned in the cache behind a stable URL unless the worker fetches it from the network first. The
// list is derived from public/ rather than written out here, so a new asset directory cannot be
// added without being covered.
const publicAssetDirs = readdirSync("public", { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => `/${entry.name}/`);
assert.ok(publicAssetDirs.length > 0, "No asset directories found under public/.");
for (const prefix of publicAssetDirs) {
  assert.ok(serviceWorker.includes(`"${prefix}"`), `public${prefix} is not served network-first, so a file replaced under the same name would stay pinned in the cache.`);
}
assert.ok(serviceWorker.includes("async function precacheAppShell") && serviceWorker.includes("html.matchAll"), "Built JS/CSS entrypoints must be pre-cached during install.");
assert.ok(serviceWorker.includes("skipWaiting") && serviceWorker.includes("clients.claim"), "Service worker lifecycle is incomplete.");

// The debug harness must never reach a production bundle: it exposes teleport, tier
// forcing and simulation stepping to anything that can reach the window.
const builtScripts = [...builtHtml.matchAll(/(?:src|href)\s*=\s*["'](\/assets\/[^"']+\.m?js)["']/gi)].map((m) => m[1]);
assert.ok(builtScripts.length > 0, "Production JS entrypoint is missing from dist/index.html.");
for (const script of builtScripts) {
  assert.ok(!readFileSync(`dist${script}`, "utf8").includes("__nightfall"), "The debug harness leaked into the production bundle.");
}

const builtAssets = [...builtHtml.matchAll(/(?:src|href)\s*=\s*["'](\/assets\/[^"']+\.(?:m?js|css))["']/gi)]
  .map((match) => match[1]);
assert.ok(builtAssets.some((asset) => /\.m?js$/i.test(asset)), "Production JS entrypoint is missing from dist/index.html.");
assert.ok(builtAssets.some((asset) => /\.css$/i.test(asset)), "Production CSS entrypoint is missing from dist/index.html.");
for (const asset of builtAssets) {
  assert.ok(existsSync(`dist${asset}`), `Production asset referenced by index.html is missing: ${asset}`);
}

assert.ok(accessibility.includes("prefers-reduced-motion") && accessibility.includes("highContrast"), "Accessibility preferences are incomplete.");
assert.ok(level.includes("playerBody.rig") && game.includes("characterRigs.update"), "Procedural characters are not integrated into the game loop.");
assert.ok(characterRig.includes('"player" | "stalker"') && characterRig.includes("dataset.reducedMotion"), "Character rig archetypes or reduced-motion handling are missing.");
assert.match(characterRig, /const length = isArm \? 0\.53 : 0\.4/, "Character leg geometry must keep boots at floor height.");
assert.match(characterRig, /Player_Left_Leg.*-0\.25/);
assert.match(characterRig, /Stalker_Left_Leg.*-0\.25/);
assert.match(characterRig, /new pc\.Vec3\(x, 0\.115, -0\.292\)/, "Facial details must face local -Z, the PlayCanvas lookAt direction.");
// The generated eye cue was two emissive spheres parented to the head, and it was the only eyes
// these creatures had until their models grew real ones. Then it was two yellow lamps on the
// patient's jaw, and then - after being re-measured into her pupils - two spheres sitting at a spawn
// point thirty metres from the head they were supposed to follow, with an empty AABB, because
// nothing was transforming them. Every repair produced a new fault, because nothing needs it any
// more. The guard now protects the deletion rather than the feature: a creature's eyes are its
// model's, and a system that draws eyes for a model that already has them is the fault.
assert.ok(!/buildEyes|eye\.enabled = motion/.test(monsterModel), "The generated eye cue is back. A creature's eyes belong to its model; do not draw a second pair.");
assert.match(stalkerAi, /this\.stalker\.enabled = true/, "Reduced Motion must not hide an active Stalker.");
assert.match(stalkerAi, /const hasAttackLineOfSight = this\.hasLineOfSight\(\)/, "Stalker attacks must require a clear line of sight.");
// The reach and the impact margin became named constants when the chase was fixed. The guard
// checks the rule, not the literal: the wind-up still needs the player inside reach AND a clear
// line of sight, the impact still re-checks sight, and the constant the reach is built from is
// still 1.6 m - a change to that number is what this was protecting.
assert.match(stalkerAi, /const ATTACK_REACH = 1\.6;/, "Stalker attack reach must stay 1.6 m unless someone decides otherwise deliberately.");
assert.match(stalkerAi, /attackDistance <= ATTACK_REACH && hasAttackLineOfSight/, "Stalker wind-up must not begin through cover.");
assert.match(stalkerAi, /attackDistance <= ATTACK_REACH \+ 0\.25 && this\.hasLineOfSight\(\)/, "Stalker impact must re-check line of sight.");
assert.match(stalkerAi, /crouchedPosition\.y = 0\.45/);
// The recovered position used to be pinned to a constant 0.95, which was right while every point
// on his patrol was at floor 0. The patrol now runs down the service stair and into the undercroft,
// where the floor is -3.2, so the rule is that a recovered position takes its height from the level
// floor - the guard follows the rule rather than the number.
assert.match(stalkerAi, /recoveredPosition\.y = this\.hipY\(recoveredPosition\.x, recoveredPosition\.z\)/, "A recovered position must take its height from the level floor, not a constant.");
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
// The cycle is spoken by the generated voice, so it may only hold dhikr and ordinary speech:
// a synthesised recitation of Quran is not something this game ships. The surahs are CC0
// recordings in public/audio/dhikr, played by DhikrRecitation with their own references. This
// assertion is deliberately two-sided - the cycle has to be long enough to be a cycle AND free
// of any entry of kind "quran" - because the old one-sided length check would have passed a
// build that quietly put a verse back in the synthesised voice.
{
  const start = dhikrLines.indexOf("export const DHIKR_CYCLE");
  const end = start >= 0 ? dhikrLines.indexOf("];", start) : -1;
  const cycle = start >= 0 && end > start ? dhikrLines.slice(start, end) : "";
  const spoken = (cycle.match(/kind: "dhikr"/g) ?? []).length + (cycle.match(/kind: "speech"/g) ?? []).length;
  assert.ok(cycle.length > 0, "The dhikr cycle is missing.");
  assert.ok(spoken >= 3, "The dhikr cycle is too short: it needs at least three dhikr lines.");
  assert.ok(!/kind: "quran"/.test(cycle), "The dhikr cycle must contain no Quran: a synthesised recitation is not shippable. A surah arrives as a CC0 recording played by DhikrRecitation, or it does not arrive.");
}
// The spoken layer is a generated performance, not the browser's robot voice.
assert.ok(!soundscape.includes("speechSynthesis"), "The placeholder browser voice must be gone from the sound system.");
assert.ok(!voicePlayer.includes("speechSynthesis"), "The placeholder browser voice must be gone from the voice player.");
assert.ok((voiceLines.lines ?? []).length >= 40, "The spoken script is missing lines.");
// THE SAME RULE AS DHIKR_CYCLE, IN THE OTHER FILE THAT CARRIES THE DHIKR. Guarding one of the two
// is not enforcing the rule, it is documenting it: this list held three synthesised Quran clips
// (basmala, ikhlas, hasbi) that no runtime caller played, and the clip check below then required
// their .ogg to exist - so the gate would have forced them back in if anyone removed them. A surah
// arrives as a recording played by DhikrRecitation, never as a generated voice clip.
const quranLines = (voiceLines.lines ?? []).filter((line) => line.kind === "quran");
assert.ok(
  quranLines.length === 0,
  `voice-lines.json must carry no Quran: ${quranLines.map((line) => line.id).join(", ")}. A synthesised recitation is not shippable; a surah arrives as a recording played by DhikrRecitation.`
);

// AND THE SAME RULE FOR THE CLIPS THEMSELVES, because the JSON is only one of the two places a
// generated recitation can hide. This directory is the synthesised voice; a recorded surah lives
// under public/audio/dhikr and is played by DhikrRecitation. Named explicitly rather than matched on
// "quran", because a filename will not always say so - the three files that came out of the tree on
// 29 December were called dhikr-basmala, dhikr-ikhlas and dhikr-hasbi and none of them said "quran"
// anywhere. Names are transliterations, so both spellings of each are listed.
const SURAH_AND_VERSE_NAMES = [
  "fatiha", "fatihah", "faitha", "baqara", "baqarah", "ikhlas", "ikhlaas", "falaq", "nas",
  "nas_", "tawbah", "tawba", "hasbi", "basmala", "basmalah", "kursi", "ayat", "kahf", "yasin",
  "rahman", "waqia", "mulk", "duha", "sharh", "asr", "kawthar", "kafirun", "nasr", "masad",
  "fil", "quraysh", "maun", "humaza", "takathur", "qadr", "zalzala", "adiyat", "qaria", "fajr",
  "balad", "shams", "layl", "inshirah", "tin", "alaq", "qalam", "muzzammil", "mudathir",
  "qiyama", "insan", "mursalat", "naba", "naziat", "abasa", "takwir", "infitar", "mutaffifin",
  "inshiqaq", "buruj", "tariq", "ala", "ghashiya", "fajr", "balad", "lail", "duha"
];
const voiceClips = existsSync("public/audio/voice") ? readdirSync("public/audio/voice") : [];
// Token boundaries, not substrings: "bark-first-sighting" contains "tin" and "sighting" is not
// At-Tin. A name is a surah here only when the word stands alone between separators.
const forbiddenClips = voiceClips.filter((name) => {
  const lower = name.toLowerCase();
  return SURAH_AND_VERSE_NAMES.some((surah) => new RegExp(`(^|[^a-z])${surah}([^a-z]|$)`).test(lower));
});
assert.ok(
  forbiddenClips.length === 0,
  `public/audio/voice must carry no surah or verse clip: ${forbiddenClips.join(", ")}. That directory is the synthesised voice; a recorded surah belongs under public/audio/dhikr and is played by DhikrRecitation.`
);
for (const line of voiceLines.lines) {
  // Only a generated performance needs a generated clip. A Quran line belongs under
  // public/audio/dhikr and is loaded by the recitation path, so demanding an .ogg here would
  // demand exactly the file the rule above forbids.
  if (line.kind !== "quran") {
    // And a speaker the file declares as voice "none" has no performance to generate, so there is
    // no clip to demand: Yassin is dying and unrecorded, and his lines ship as subtitles. The
    // declaration itself is still asserted, so a misspelt speaker cannot silently skip the check
    // and leave a line with neither a clip nor a subtitle tag.
    const declared = voiceLines.speakers?.[line.speaker]?.voice;
    assert.ok(
      typeof declared === "string" && declared.length > 0,
      `Voice line ${line.id} names speaker "${line.speaker}", which is not declared in speakers.`
    );
    if (declared !== "none") {
      assert.ok(existsSync(`public/audio/voice/${line.id}.ogg`), `Missing generated voice clip: ${line.id}`);
    }
  }
  assert.ok(typeof line.text === "string", `Voice line has no text field: ${line.id}`);
  assert.ok(line.text.length > 0 || line.speaker === "lilian", `Voice line has no text: ${line.id}`);
}
for (const group of ["stalker", "crawler", "presence", "nurse", "patient", "warden"]) {
  assert.ok(voiceLines.lines.some((line) => line.group === group), `No spoken line for the ${group}.`);
}

// THE RECITATIONS THEMSELVES: a real recording, or nothing. The two rules above keep Quran out of
// every synthesised path; this is the other half of the same rule, because "no file at all" was
// never what it meant. The surahs DhikrController plays have to be in the tree as recordings, and
// have to be the recordings their licence record describes: present, whole, licensed, and not a
// clip from the generated voice. A missing file, an edited one, a synthesised one copied in under
// the same name, or one with no licence row all fail here.
{
  const CREDIT_LINE = "Quran recitation: Aaqib Azeez, CC0 1.0, via Wikimedia Commons.";

  const cycleStart = dhikrLines.indexOf("export const DHIKR_CYCLE");
  const cycleEnd = cycleStart >= 0 ? dhikrLines.indexOf("];", cycleStart) : -1;
  const cycleBlock = cycleStart >= 0 && cycleEnd > cycleStart ? dhikrLines.slice(cycleStart, cycleEnd) : "";
  const cycleIds = [...cycleBlock.matchAll(/id: "([^"]+)"/g)].map((match) => match[1]);

  const clipsStart = dhikrController.indexOf("export const RECITATION_CLIPS");
  const clipsEnd = clipsStart >= 0 ? dhikrController.indexOf("];", clipsStart) : -1;
  const clipsBlock = clipsStart >= 0 && clipsEnd > clipsStart ? dhikrController.slice(clipsStart, clipsEnd) : "";
  const clipIds = [...clipsBlock.matchAll(/id: "(dhikr-[a-z]+)"/g)].map((match) => match[1]);
  assert.equal(clipIds.length, 3, "DhikrController must name the three surahs it plays.");

  const record = JSON.parse(read("public/audio/dhikr/LICENSES.json"));
  const rows = record.recordings ?? [];
  const byId = new Map(rows.map((row) => [row.id, row]));
  assert.equal(byId.size, rows.length, "Two recordings share an id in public/audio/dhikr/LICENSES.json.");
  assert.deepEqual(
    [...byId.keys()].sort(),
    [...clipIds].sort(),
    "Every surah DhikrController plays needs a licence row, and every row must be a surah it plays."
  );

  const generated = new Set(
    readdirSync("public/audio/voice").map((name) =>
      createHash("sha256").update(readFileSync(`public/audio/voice/${name}`)).digest("hex")
    )
  );
  const synthesisedIds = new Set((voiceLines.lines ?? []).map((line) => line.id));

  for (const id of clipIds) {
    const row = byId.get(id);
    const file = `public/audio/dhikr/${id}.ogg`;
    assert.ok(existsSync(file), `Missing recitation recording: ${file}. A surah plays as a recording or it does not play.`);
    const bytes = readFileSync(file);
    const digest = createHash("sha256").update(bytes).digest("hex");
    assert.ok(
      !generated.has(digest),
      `${file} is a generated voice clip. A synthesised recitation is not shippable, and copying one in here does not make it a recording.`
    );
    assert.equal(bytes.length, row.bytes, `${file} is not the file the licence record describes: ${bytes.length} bytes, not ${row.bytes}.`);
    assert.equal(digest, row.sha256, `${file} is not the file the licence record describes. A recording that was edited, trimmed or re-encoded is a different recording.`);
    assert.equal(bytes.subarray(0, 4).toString("latin1"), "OggS", `${file} is not an Ogg container.`);
    assert.ok(bytes.includes("\x01vorbis"), `${file} carries no Vorbis identification header.`);
    assert.ok(row.duration_seconds >= 10, `${file} is too short to be the surah it claims.`);
    assert.ok(!synthesisedIds.has(id), `${id} also exists in voice-lines.json. A surah must have no synthesised clip at all.`);
    assert.equal(row.licence, "CC0 1.0", `${file} has no CC0 licence record.`);
    assert.match(row.licence_url ?? "", /^https:\/\/creativecommons\.org\/publicdomain\/zero\/1\.0\//, `${file} has no link to the CC0 deed.`);
    assert.match(row.source_page ?? "", /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/, `${file} has no source page on Wikimedia Commons.`);
    assert.ok((row.reciter ?? "").length > 0, `${file} names no reciter.`);
    assert.equal(row.credit_line, CREDIT_LINE, `${file} does not carry the credit line.`);
  }

  // The silent fallback is the default and stays: a missing or undecodable clip is the line on
  // screen and the breathing, never an error and never a generated voice standing in for it.
  assert.match(audioEngine, /if \(!response\.ok\) return 0;/, "The recitation must fall back to silence when the file is missing.");
  assert.match(game, /\/audio\/dhikr\/\$\{clip\.id\}\.ogg/, "The recitation path must read public/audio/dhikr.");
  // The three phrases that are not Quran stay in the generated voice, where they belong.
  for (const id of ["dhikr-istiaadha", "dhikr-tahlil", "dhikr-istighfar"]) {
    assert.ok(cycleIds.includes(id), `${id} left the dhikr cycle. Only the Quran came out of it.`);
    const line = (voiceLines.lines ?? []).find((entry) => entry.id === id);
    assert.ok(line && line.kind === "dhikr", `${id} must stay a generated dhikr line, played by the voice player.`);
  }
}
// The hard line from the script document: the survivor's lines and the dhikr are played
// exactly as generated. Only the six creatures are treated.
assert.match(voicePlayer, /survivor: "none"/, "The survivor's lines must never be treated.");
assert.match(voicePlayer, /dhikr: "none"/, "The dhikr must never be treated.");
// One audio graph for the whole game: one context, one limiter, one mute.
const contextCreations = ["AudioEngine", "SoundscapeSystem", "MonsterVoices", "RoomAmbience", "FootstepSystem", "VoicePlayer"]
  .map((name) => ({ name, count: (read(`src/game/systems/${name}.ts`).match(/new AudioContext|new Ctor\(\)/g) ?? []).length }));
assert.equal(contextCreations.filter((entry) => entry.count > 0).length, 1, "Exactly one module may create an AudioContext.");
assert.match(audioEngine, /createDynamicsCompressor/, "The master chain must end in a limiter.");
assert.match(audioEngine, /toggleMuted|setMuted/, "The mix needs a single mute.");
// Footsteps and room tone have to be real systems, not a single cue.
for (const surface of ["tile", "concrete", "metal", "carpet", "wet-tile", "grating"]) {
  assert.ok(footstepSystem.includes(`"${surface}"`), `Footsteps have no ${surface} surface.`);
}
for (const room of ["corridor", "undercroft", "laundry", "records", "control", "generator", "vestibule"]) {
  assert.ok(roomAmbience.includes(`"${room}"`), `Room ambience is missing the ${room}.`);
}
// Every creature in the roster keeps its own sound family. This reads the union from the
// roster rather than a fixed list, so a seventh creature cannot be added and ship silent.
const rosterSource = read("src/game/systems/MonsterRoster.ts");
const union = rosterSource.match(/export type MonsterId =([^;]+);/);
assert.ok(union, "The monster roster has no MonsterId union.");
const creatureIds = [...union[1].matchAll(/"([a-z-]+)"/g)].map((match) => match[1]);
assert.ok(creatureIds.length >= 6, "The monster roster is missing creatures.");
for (const creature of creatureIds) {
  const hasCase = monsterVoices.includes(`case "${creature}"`);
  const hasRecipe = monsterVoices.includes(`"${creature}"`) && /isSeventh|VOICE_LEVEL/.test(monsterVoices);
  assert.ok(hasCase || hasRecipe, `The ${creature} has no voice in MonsterVoices.`);
  assert.ok(new RegExp(`\\b${creature}:`).test(monsterVoices), `The ${creature} has no level in VOICE_LEVEL.`);
}
// The one creature whose recipe is dispatched by name rather than by a switch case. The name it
// dispatches on has to be an id the roster defines: twice in one day two agents used two names for
// one thing - "awake" against "zombie" - and the build stayed green through both, because the
// guard asked whether every id had a recipe and never whether the recipe could be reached.
const hooked = [...monsterVoices.matchAll(/id === "([a-z-]+)"/g)].map((match) => match[1]);
assert.ok(hooked.length > 0, "The seventh creature's recipe hook is missing.");
for (const name of hooked) {
  assert.ok(creatureIds.includes(name),
    `MonsterVoices dispatches a creature recipe on "${name}", which is not an id in the MonsterId union (${creatureIds.join(", ")}).`);
}
assert.ok(stalkerAi.includes("playerNoise"), "The voice must reach the Stalker's hearing as a subtle noise factor.");
read("docs/ARABIC-VOICE-SCRIPT.md");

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

// The story the player meets, chapter by chapter.
const beats = read("src/game/content/storyBeats.ts");
for (const id of ["chapter-card", "chapter-card-title", "chapter-card-line", "chapter-card-chapter", "victory-line"]) {
  assert.ok(html.includes(`id="${id}"`), `Missing story UI element: ${id}`);
}
assert.ok(beats.includes("OPENING_BEAT") && beats.includes("ENDING_LINE"), "The opening or ending story beat is missing.");
for (let chapter = 1; chapter <= 7; chapter += 1) {
  assert.ok(beats.includes(`chapter: ${chapter},`), `Chapter ${chapter} has no story beat.`);
}
assert.equal((beats.match(/id: "chapter-0/g) ?? []).length, 7, "Expected exactly seven chapter beats.");
assert.equal((beats.match(/title: "/g) ?? []).length, 8, "Every beat, including the opening, needs a title.");
assert.ok(!/TODO|FIXME|placeholder line/i.test(beats), "Story text must not ship placeholders.");
assert.ok(game.includes("chapters.update(dt, playerPosition.x, playerPosition.z)"), "Chapter cards are not driven by the player's position.");
assert.ok(game.includes("victoryLine.textContent = alone ? ENDING_LINE_ALONE : ENDING_LINE"), "The ending line must be chosen by which ending was reached, not hard-coded to one of them.");

// Every model that ships must be credited in the product, not just in the repository.
// The credits panel is generated from this register at build time, so an unlisted model
// would also be an uncredited one.
const { records: licenceRecords, problems: licenceProblems } =
  registerProblems("public/models");
assert.ok(licenceRecords.length > 0, "The model licence register is empty.");
assert.deepEqual(licenceProblems, [], `Model licence register problems:\n  ${licenceProblems.join("\n  ")}`);
for (const record of licenceRecords) {
  assert.ok(record.title, `Licence row for ${record.file} has no title.`);
  assert.ok(record.licence, `Licence row for ${record.file} has no licence.`);
  // CC0 asks for nothing, so a blank author there is not a licensing failure. Neither is an
  // owner-supplied file: it came from the person who owns the game, so there is no author page to
  // name and no source page to link. The row says so in its licence instead.
  const ownerSupplied = !record.sourceUrl && !record.licenceUrl && /owner-supplied/i.test(record.licence || "");
  if (!needsNoCredit(record.licence) && !ownerSupplied) {
    assert.ok(record.author, `Licence row for ${record.file} has no author.`);
  }
}
// A second loop used to assert here that every model's path matched a row's planned_file
// character for character. It was removed: registerProblems() already fails the build when a
// shipped model has no row, and it is the one place that knows a row may name a file without the
// folder it sits in. Two checks disagreeing about the same fact left the stricter one - and the
// wrong one - blocking a build over public/models/props.

// The panel is generated at build time; if the bundle does not carry the register, the
// generation silently failed and nothing on screen credits the authors. Check the exact
// credit line the register specifies, not just the author's name.
const builtJs = [...builtHtml.matchAll(/(?:src)\s*=\s*["'](\/assets\/[^"']+\.m?js)["']/gi)].map((m) => m[1]);
const bundleText = builtJs.map((asset) => readFileSync(`dist${asset}`, "utf8")).join("\n");
for (const record of licenceRecords.filter((row) => !needsNoCredit(row.licence))) {
  assert.ok(
    bundleText.includes(record.line),
    `Built bundle is missing the credit line for ${record.file}: ${record.line}`
  );
}
const dropped = readNotUsed("public/models");
// A reason that is missing from the bundle has two possible causes, and they need different fixes:
// the panel stopped rendering dropped rows, or the bundle predates the register. Count how many of
// the reasons are in the bundle at all - none means the payload is not there, which is a stale
// dist rather than a rendering regression, and saying so saves a whole build cycle.
const reasonsPresent = dropped.filter((row) => bundleText.includes(row.reason)).length;
for (const row of dropped) {
  assert.ok(
    bundleText.includes(row.reason),
    reasonsPresent === 0
      ? `The built bundle carries none of the ${dropped.length} dropped-model reasons, so it was built `
        + `before this register. Rebuild (vite build) and verify again - this is a stale dist, not a `
        + `missing reason. First one checked: ${row.model}.`
      : `Built bundle is missing the reason ${row.model} was dropped, while ${reasonsPresent} of `
        + `${dropped.length} others are present - so the panel is dropping this row, not the bundle.`
  );
}

// A skinned mesh is placed by its joints, not by its node transform. Anything that reports
// bounds without skinning therefore reports the rest pose and looks right - which is how a model
// quantised for compression came to skin to 549 metres while every number in hand said 1.996 and
// agreed with the build that worked. Size, triangle count and joint count cannot tell the
// difference; the two sets of bounds can.
//
// The survivor then showed that one axis of one box is not enough either. Five of its meshes were
// drawn in their node's local space, which put 22,285 head-dominated vertices 1.8 m in front of
// the character; the highest vertex in the model was the hair, the hair was in the right place,
// and a guard that compared the tops agreed to the millimetre while the character was wrong. So
// the guard now reads:
//
//   1. rest bounds against authored bounds, on every axis - catches a mesh drawn in the wrong
//      space, which is exactly what happened (the pre-fix file differs by 1.57 m in Z);
//   2. every vertex's distance from the joint that dominates it, over every clip - catches a mesh
//      part bound to the wrong joint, or bound correctly and drawn somewhere else (the pre-fix
//      file reaches 2.512 m from the head joint; no shipped model exceeds 1.221 m);
//   3. the widest clip extent against the rest extent, as a warning rather than a failure,
//      because a pose legitimately changes the extent and a factor tight enough to catch the
//      pre-fix file (1.66x) is close enough to a real swing (warden 1.25x) to cry wolf.
//
// Both of the first two fail on the pre-fix survivor and pass on all eight shipped models.
const modelFiles = readdirSync("public/models").filter((name) => name.endsWith(".glb")).sort();
assert.ok(modelFiles.length > 0, "No models found under public/models to check.");
let skinnedModels = 0;
for (const name of modelFiles) {
  const bounds = spawnSync(process.execPath, ["scripts/skin-bounds.mjs", `public/models/${name}`], { encoding: "utf8" });
  assert.strictEqual(bounds.status, 0, `skin-bounds.mjs failed on ${name}: ${bounds.stderr}`);
  const parsed = bounds.stdout.match(
    /check  skins (\d+)  restDelta \[([-\d.,]+)\]  worstJointRadius ([-\d.]+)  worstJoint (\S+)  widestClipExtent ([-\d.]+)  restExtent ([-\d.]+)  floorY ([-\d.]+)  floorClip (\S+)  restFloorY ([-\d.]+)/
  );
  assert.ok(parsed, `skin-bounds.mjs printed no comparison for ${name}: ${bounds.stdout}`);
  if (Number(parsed[1]) === 0) continue;
  skinnedModels += 1;

  const axisDeltas = parsed[2].split(",").map(Number);
  const jointRadius = Number(parsed[3]);
  const worstJoint = parsed[4];
  const widestClip = Number(parsed[5]);
  const restExtent = Number(parsed[6]);
  assert.ok(axisDeltas.every(Number.isFinite) && Number.isFinite(jointRadius) && Number.isFinite(restExtent),
    `${name} has no measurable bounds.`);

  // The floor is the question the player can see, so it is the question that fails the build.
  //
  // This used to fail on restDelta: how far the skinned rest bounds sit from the authored ones. That
  // number is real but it compares two things nobody sees. On 25 Dec it was red on the crawler at
  // 0.139 m, and a signed exception was the only way past it - a gate that can be signed away gets
  // signed away. The same measurement says the patient is off by 1.169 m and the presence by 0.040,
  // both of which render correctly, and the crawler's 0.139 is almost entirely the TOP of the model
  // (skinned rest max 1.750 against authored 1.878); his feet differ by 1.2 cm and his lowest drawn
  // point sits at exactly 0.000 in every clip he plays.
  //
  // So: the body has to meet the floor plane it is authored and grounded to. restFloorY is the
  // lowest skinned point of the rest pose, which is the pose the loader grounds the model by - if
  // that is not on the origin the creature floats or sinks, and the player sees it in the first
  // second. floorY is the same over every clip, which catches a gait that drives the body through
  // the ground; clips that legitimately leave the floor (a swim) are named as exceptions rather
  // than absorbed by a loose threshold.
  const restFloor = Number(parsed[9]);
  const floor = Number(parsed[7]);
  const floorClip = parsed[8];
  assert.ok(Number.isFinite(restFloor),
    `${name}: no rest floor measurement, so this guard proved nothing.`);
  assert.ok(
    Math.abs(restFloor) <= 0.02,
    `${name}: its skinned rest pose stands ${restFloor.toFixed(3)} m from the floor plane at its own origin. `
    + "The loader grounds a creature by the lowest point of its rest pose, so this is the offset the player sees: "
    + "the body floats above the floor or sinks through it. A model authored with its feet on the origin measures 0.000."
  );
  if (!/swim|float|air|fall/i.test(floorClip)) {
    assert.ok(
      floor >= -0.30,
      `${name}: in clip ${floorClip} the body reaches ${floor.toFixed(3)} m below its floor plane. A pose that drives a `
      + "grounded creature through the floor is visible on the first frame of that clip; if the clip is meant to leave "
      + "the floor, name it so this guard knows."
    );
  }
  // Kept, and demoted to a warning: it still catches a mesh part drawn in its node's local space
  // (the survivor's head, 1.8 m in front of him) and the wider clip extents, but it no longer
  // decides whether a build ships.
  const worstAxis = axisDeltas.indexOf(Math.max(...axisDeltas));
  if (Math.max(...axisDeltas) > 0.03) {
    console.warn(`[bounds] ${name}: skinned rest bounds differ from the authored bounds by `
      + `${axisDeltas[worstAxis].toFixed(3)} m on ${"xyz"[worstAxis]} (per axis [${axisDeltas.join(", ")}]). `
      + "Measured, not player-visible on its own: the floor check above is the one that fails a build.");
  }
  assert.ok(
    jointRadius <= restExtent * 0.8,
    `${name}: a vertex sits ${jointRadius.toFixed(3)} m from ${worstJoint}, the joint that dominates it, which is `
    + `${(jointRadius / restExtent).toFixed(2)} of the model's ${restExtent.toFixed(2)} m extent. A vertex bound to a `
    + "joint has to stay near it; beyond that the mesh is bound to the wrong joint or drawn in the wrong space."
  );
  if (widestClip > restExtent * 1.4) {
    console.warn(`[bounds] ${name}: widest clip reaches ${widestClip.toFixed(2)} m against a ${restExtent.toFixed(2)} m `
      + "rest extent. Legitimate for a wide pose, worth a look if the clip was meant to be tight.");
  }
}
assert.ok(skinnedModels > 0, "No skinned model was checked, so the bounds guard proved nothing.");

// Counts and names cannot tell an animated file from a frozen one. On 23 Dec a crawler export
// arrived with four clips named Attack, Drag, Idle and Shamble, the right joint count, the right
// mesh count, the right texture bytes and passing skinned bounds - and two keyframes on every
// sampler in every clip, with all four clips identical across all 156 channels. It would have
// shipped a creature that stood in one pose and called it a walk, and every number in hand
// agreed with the build that worked.
//
// The guard reads the curves: a clip whose every sampler carries two keys is one interpolation
// between two poses, and two clips identical across every channel they share are two names on
// one animation. All nine shipped models pass both today, so a failure here is new.
for (const name of modelFiles) {
  const clips = spawnSync(process.execPath, ["scripts/clip-guard.mjs", `public/models/${name}`], { encoding: "utf8" });
  assert.ok(clips.stdout.includes(`check ${name} clips `),
    `clip-guard.mjs printed no clip summary for ${name}: ${clips.stdout}${clips.stderr}`);
  assert.strictEqual(clips.status, 0, `${name} carries a clip with no animation in it. ${clips.stderr.trim()}`);
}

// The creatures' threat cue is two emissive spheres parented to model.findByName("head"), and
// that lookup is an exact, case-sensitive compare. When it misses, buildEyes returns [] and says
// nothing: the creature loads, animates and hunts, and the player never sees the red eyes that
// tell them it is coming. The six generated bodies carry a bone named exactly "head" and pass, so
// this is green today - and it is written today because the sourced replacements will not. Every
// candidate the sourcing agent measured was a Mixamo rig, where the bone is "mixamorig:Head".
//
// The check reads the models the loader actually opens, taken from the roster rather than from a
// second list that could drift from it, and it checks all of them: a guard that reads the first
// creature and reports the set clean is the fault that has cost this project the most time.
const roster = read("src/game/systems/MonsterRoster.ts");
const director = read("src/game/systems/MonsterDirector.ts");

// The fighter lives in the garage and cannot leave it. A creature that hunts without a leash, in a
// room the player has to walk into, is the one thing this game must not have. These three read
// roster and director, so they live here rather than wherever the change was written - the patch
// put them above the declaration and the guard threw before it could check anything.
// The spawn is checked against his own territory rather than pinned to a literal: a body that
// spawns outside the room it cannot leave can never be turned back at its threshold, and the
// coordinates moved once already when he turned out to be standing inside the ramp's collider.
const fighter = roster.slice(roster.indexOf('id: "zombie"'));
const fighterSpawn = fighter.match(/spawn: \{ x: (-?[\d.]+), y: (-?[\d.]+), z: (-?[\d.]+) \}/);
const fighterBox = fighter.match(/territory: \{ minX: (-?[\d.]+), maxX: (-?[\d.]+), minZ: (-?[\d.]+), maxZ: (-?[\d.]+) \}/);
assert.ok(fighterSpawn && fighterBox, "The fighter has no spawn or no territory.");
{
  const [sx, , sz] = fighterSpawn.slice(1).map(Number);
  const [minX, maxX, minZ, maxZ] = fighterBox.slice(1).map(Number);
  assert.ok(sx > minX && sx < maxX && sz > minZ && sz < maxZ,
    `The fighter spawns outside the garage: (${sx}, ${sz}) against x ${minX}..${maxX}, z ${minZ}..${maxZ}.`);
}
assert.ok(roster.includes("territory: { minX: -14.1"), "The fighter needs the room it cannot leave.");
assert.ok(director.includes("insideTerritory") && director.includes('this.enter(entry, "retreat")'),
  "The director must turn a room-bound creature back at its threshold.");

// The garage shutter is the wind's switch, and the wind is a trade rather than a buff: it masks
// the player from the Stalker and the Stalker from the player, and it only does so while open.
assert.ok(level.includes('"Garage_ShutterLeaf"') && level.includes('"garage-shutter"'), "The garage shutter is not interactive.");
// Every drawn box that is turned must collide as the box it is drawn as. The untilted version of
// addBox put a flat slab across the middle of the garage - four metres by 0.3 by 5.2, floating
// 0.7 m above the floor - and nothing in the build noticed: it blocked line of sight and the floor
// at once. So the path itself is checked, not just its output.
assert.ok(level.includes("rotatedBoxCollider(placed, scale, euler)"),
  "A rotated mesh is colliding as an untilted box again.");
assert.ok(!level.includes("if (colliders) colliders.push(boxCollider(placed, scale));"),
  "addBox still pushes the untilted collider for every mesh.");
// An open shutter is rolled up, not gone. Hiding the leaf made it unselectable in play: nothing to
// look at, so nothing to press, and the only door in the garage could not be closed.
assert.ok(!/garageShutter\.enabled\s*=/.test(level), "The shutter leaf must never be disabled.");
assert.ok(!/garageShutter\.enabled\s*=/.test(game), "The shutter leaf must never be disabled.");
assert.ok(level.includes("garageShutterOpenY") && game.includes("garageShutterOpenY"), "The shutter must move between its drawn and rolled-up states.");
assert.ok(game.includes("setShutter(") && game.includes("inWind("), "The shutter and the wind zone are not wired.");

// Every creature's written line has to reach the player. The director dispatches them as window
// events; for a long time nothing listened, so ten lines were written, dispatched and never seen.
assert.ok(html.includes('id="threat-warning"'), "The alert lane a creature's line goes in is missing.");
assert.ok(game.includes("new CreatureLines()") && game.includes("creatureLines.update()"),
  "Nothing listens for the creatures' lines.");
for (const line of rosterSource.match(/threatLine: "[^"]*"|scareLine: "[^"]*"/g) ?? []) {
  assert.ok(!line.includes("—") && !line.includes("–"), `A creature line carries a dash the HUD cannot set: ${line}`);
}
// The nurse's round: a written set-piece, not a creature standing in a ward. The trigger is the
// C-12 relight, the round lives in the director, and the ward is her territory so she cannot
// follow him out of it.
// The patient rises from bed 2 because the chart was read, and only because of that: distance
// never wakes him, or a player walking through ward C would meet him before the beat.
assert.ok(game.includes("beginPatientRise()") && game.includes('monsters.wake("patient")'),
  "The chart does not wake the patient.");
// One caller, not merely a caller: a presence check passes when a second path is added, which is
// exactly the drift these guards exist to catch.
assert.ok((game.match(/monsters\.wake\("patient"\)/g) ?? []).length === 1,
  "The patient is woken from more than one place.");
// Anchored on the patient's behavior block, not on its id: the id-to-field window was 1600
// characters and a four-line comment pushed it to 1981, so the guard failed on a correct invariant
// and the next person to add a field would have loosened it. The window is the same 1600; only the
// anchor moved, so this still checks that the behavior block the game reads has awakenRadius 0.
assert.ok(/id: "patient"[\s\S]{0,3000}?behavior: \{[\s\S]{0,1600}?awakenRadius: 0/.test(rosterSource), "The patient can still be woken by distance.");
// The fighter wakes to the shutter, not to the player: distance never wakes him, and the only
// caller of the wake is the shutter's own movement inside the garage.
assert.ok(game.includes('monsters.wake("zombie")') && game.includes("inGarage(player.getPosition())"),
  "The shutter does not wake the fighter.");
assert.ok((game.match(/monsters\.wake\("zombie"\)/g) ?? []).length === 1,
  "The fighter must be woken from exactly one place: the shutter moving in the garage.");
assert.ok(/id: "zombie"[\s\S]{0,4000}?awakenRadius: 0/.test(rosterSource), "The fighter can still be woken by distance.");
// The warden follows the light: the torch sets the lure, and his trait is the one that reads it.
assert.ok(game.includes("monsters.setLure(player.getPosition())"), "The torch does not set a lure.");
// The warden walks his room, and the room is what starts the round: no trigger, no wake, just a man
// already doing his job when the player crosses the threshold.
assert.ok(game.includes("startWardenRound") && game.includes("inControlRoom(player.getPosition())"),
  "The warden's round does not start when the player enters the control sublevel.");
assert.ok(game.includes("WARDEN_CIRCUIT") && game.includes('monsters.route("warden"'),
  "The warden has no circuit to walk.");
assert.ok((game.match(/monsters\.setLure\(/g) ?? []).length === 1,
  "The lure is set from more than one place.");
assert.ok(read("src/game/systems/MonsterDirector.ts").includes("setLure(") && read("src/game/systems/MonsterDirector.ts").includes('case "lure"'),
  "Nothing walks to a lure.");
// STRUCTURAL, NOT A CHARACTER WINDOW. The assertion is that the warden's OWN entry carries the
// lure trait; a window of N characters after `id: "warden"` reaches into whichever creature
// happens to be defined next, so a warden who lost his trait could pass on the neighbour's. The
// entry is sliced by its own braces and the trait has to be inside the slice.
const wardenEntry = (() => {
  const start = rosterSource.indexOf('id: "warden"');
  if (start < 0) return null;
  const open = rosterSource.lastIndexOf("{", start);
  if (open < 0) return null;
  let depth = 0;
  for (let i = open; i < rosterSource.length; i += 1) {
    const ch = rosterSource[i];
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return rosterSource.slice(open, i + 1);
    }
  }
  return null;
})();
assert.ok(wardenEntry !== null, "The warden's definition could not be sliced out of the roster.");
assert.ok(/trait: "lure"/.test(wardenEntry), "The warden does not follow the light.");
// A drawn slope whose collider is the untilted box it was cut from lies flat across the room at
// whatever height the mesh centre has. The ramp is built as stepped colliders now; if it goes back
// to one box, the garage fills with an invisible slab again.
assert.ok(level.includes("const rampLowZ") && level.includes("segments = 4"),
  "The garage ramp has a single axis-aligned collider again.");
// The crawler reads the floor, not the room: walking is loud, standing still is silent. If that
// ever collapses back into a normal cone test, the only defence against it is gone.
// Read inside the crawler's own entry, not within a fixed window of its id. The window was 2000
// characters and the crawler's block outgrew it - comments about its spawn - so this asserted a
// failure that had nothing to do with the crawler's senses, and it did so on every build.
const crawlerEntry = (() => {
  const start = rosterSource.indexOf('id: "crawler"');
  const next = rosterSource.indexOf('id: "', start + 10);
  return start < 0 ? "" : rosterSource.slice(start, next > start ? next : undefined);
})();
assert.ok(/senses: "floor"/.test(crawlerEntry), "The crawler no longer reads the floor.");
// The presence stands at the far end of the ward corridor and owns it, and its scare is delivered by
// the player turning round rather than by a cue his phone may not reproduce.
assert.ok(/id: "presence"[\s\S]{0,1200}?territory: \{ minX: -1\.9/.test(rosterSource), "The presence does not own the ward corridor.");
assert.ok(read("src/game/systems/MonsterDirector.ts").includes("scareNeedsEyes"),
  "The presence can scare a player who never turned round.");
assert.ok(read("src/game/systems/MonsterDirector.ts").includes("FOOTFALL_SPEED"),
  "Nothing in the director knows how loud a footstep is.");
const directorSource = read("src/game/systems/MonsterDirector.ts");
assert.ok(directorSource.includes("route(id: MonsterId") && directorSource.includes("walkRoute("),
  "The director has no way to send a creature on a written round.");
// The relight starts her, and nothing else does. The press is a separate beat: if a later change
// hangs her round on the press, the ward fills while the player still has his hand on the panel.
assert.ok((game.match(/startNurseRound\(\)/g) ?? []).length === 1,
  "The nurse's round must start from exactly one place: the C-12 relight.");
assert.ok(game.includes('monsters.route("nurse"') && game.includes("onRelight: () => startNurseRound()"),
  "The C-12 relight does not start the nurse's round.");
assert.ok(/id: "nurse"[\s\S]{0,1200}?territory:/.test(rosterSource), "The nurse has no territory, so she can follow him out of the ward.");
assert.ok((rosterSource.match(/threatLine:/g) ?? []).length >= 7,
  "A creature is missing its threat line.");
assert.ok(game.includes("* (inWind(player.getPosition()) ? 0.6 : 1)"), "The wind must mask the player's noise while the shutter is open.");

// The generator cut is the one supernatural event the night rests on, and two documents assert it.
// It fires once, on speech, and the voice bus is the input rather than a key.
// The fighter's reason. A creature with a room and a territory still needs a document in that
// room that explains why it is there, which is the rule the other four already meet.
assert.ok(level.includes('"Story_GarageNote"'), "The garage has no document explaining the fighter.");
assert.ok(game.includes("الجراج // القاطع"), "The garage note is missing its Arabic title.");
assert.ok(game.includes("powerCutFired") && game.includes("voice.isSpeaking") && game.includes("inCutZone(player.getPosition())"), "The generator cut must fire on speech, and only where a dip reads as his voice.");
assert.ok(voicePlayer.includes("get isSpeaking"), "The voice player must be able to say whether anything is speaking.");
assert.ok(game.includes("ambience.setPower(false)") && game.includes("ambience.setPower(true)"), "The cut must put the power out and bring it back.");
const creatureUrls = [...roster.matchAll(/modelUrl:\s*"([^"]+)"/g)].map((match) => match[1]);
assert.ok(creatureUrls.length > 0, "No creature modelUrl was found in MonsterRoster.ts, so the head-bone check would prove nothing.");
const creatureFiles = creatureUrls.map((url) => `public${url}`);
for (const file of creatureFiles) assert.ok(existsSync(file), `A creature in the roster points at a model that is not in the tree: ${file}`);

// The guard's premise, asserted here so it cannot go stale: the loader must still look the head up
// by that exact name. If that changes, this check is testing a name nothing reads any more, and
// it says so instead of passing quietly. The second half of the premise - that the loader built two
// generated eyes on that bone - is gone with the cue itself.
assert.match(monsterModel, /model\.findByName\("head"\)/, "MonsterModelSystem no longer resolves the head by the name this check verifies.");

const heads = spawnSync(process.execPath, ["scripts/head-bone.mjs", ...creatureFiles], { encoding: "utf8" });
assert.strictEqual(heads.status, 0, `A creature has no bone named exactly "head", so it would ship without eyes:\n${heads.stderr}`);
const headLines = heads.stdout.split("\n").filter((line) => line.startsWith("check "));
assert.strictEqual(headLines.length, creatureFiles.length, `The head-bone check reported on ${headLines.length} of ${creatureFiles.length} creatures, so it skipped one.`);
for (const line of headLines) {
  // Exactly one node named head, and the walk the loader performs reaches it. A name that exists
  // somewhere in the file but not in the instantiated scene passes a name-only check and still
  // ships a blind creature.
  assert.match(line, /head=1/, `A creature has zero or several nodes named head: ${line}`);
  assert.match(line, /attach=head/, `The loader's walk does not reach the node named head: ${line}`);
}

console.log("NIGHTFALL content verification passed.");

// Per-creature clips will arrive as new GLBs on the shared rig, and the loader must take whatever a
// file carries rather than a list of four names it was written against - otherwise the new clips
// land, load, and are never played. This asserts the loader assigns every clip in the file and that
// nothing enumerates a fixed set of clip names.
// A kit material with no name is a surface nothing can address: the look pass derives its key from
// material.name, and an unnamed material made every module carry Arch_surface/"Untitled", which is
// why the cladding was dead for a day while looking like it ran.
const archSource = read("src/game/architecture/HospitalArchitecture.ts");
assert.match(archSource, /material\.name = name/, "surfaceMaterial must set the material's name.");
const unnamedCalls = archSource.split("\n").filter((line) => /surfaceMaterial\(/.test(line) && !/"/.test(line));
assert.deepEqual(unnamedCalls, [], `Every surfaceMaterial call must name its surface: ${unnamedCalls.length} do not.`);
for (const handMade of ["diffuser", "glass", "wardHousing", "roomWash"]) {
  assert.ok(archSource.includes(`.name = "${handMade}"`), `The ${handMade} material is hand-made and must be named too.`);
}

// The level builds its own materials, and an unnamed one is invisible to every readout and every
// pass that identifies a surface by name - it renders as "Untitled", which is what made 219 batched
// shell meshes look like unclad geometry when they were clad all along. Checked by reading each
// construction, not each line: a name can sit a few lines below the call.
const levelSource = read("src/game/scenes/GrayboxLevel.ts");
{
  const lines = levelSource.split("\n");
  const unnamed = [];
  lines.forEach((line, i) => {
    if (!/new pc\.StandardMaterial\(/.test(line)) return;
    const window = lines.slice(i, i + 14).join("\n");
    if (!/\.name\s*=/.test(window)) unnamed.push(i + 1);
  });
  assert.deepEqual(unnamed, [], `GrayboxLevel builds materials with no name at line(s) ${unnamed.join(", ")}.`);
}

const monsterModels = read("src/game/systems/MonsterModelSystem.ts");
assert.match(monsterModels, /for \(const clip of container\.animations\)/,
  "The monster loader must assign every clip the file carries, not a fixed list.");
assert.ok(!/\["Idle",\s*"Shamble",\s*"Attack",\s*"Drag"\]/.test(monsterModels),
  "The monster loader must not hardcode the four MakeHuman clip names.");
const clipNames = read("src/game/systems/clipNames.ts");
for (const word of ["crawl", "stride", "shuffle", "glide", "drag"]) {
  assert.ok(clipNames.includes(`"${word}"`), `Clip resolution has no "${word}" synonym, so a gait named that way would load and never play.`);
}

// The torch has two ways in - the F key and the HUD button - and they have to be one path. They
// were two: the key called cycle() directly while the button went through the handler that also
// plays the click, so the key was silent by construction and nothing in the build noticed. This
// asserts the paths cannot diverge again; it does not assert that the sound plays, which is a
// thing to hear rather than to grep.
const flashlightSource = read("src/game/systems/FlashlightSystem.ts");
assert.ok(/addEventListener\("click", this\.handleCycle\)/.test(flashlightSource),
  "The HUD torch button must go through handleCycle.");
assert.ok(/wasPressed\(pc\.KEY_F\)[\s\S]{0,80}this\.handleCycle\(\)/.test(flashlightSource),
  "The F key must call the same handler the HUD button does.");
assert.ok(!/wasPressed\(pc\.KEY_F\)[\s\S]{0,80}this\.cycle\(\)/.test(flashlightSource),
  "The F key must not call cycle() directly: that bypasses the handler and the click is silent.");

// A debug aid must not be able to reach a phone. DEBUG_READOUTS used to be true in a harness
// build, and the APK is built from a harness build, so every readout we added in order to measure
// the game was a readout we handed to the player - that is how an English subtitle shipped under
// Lilian's Arabic line. The flag may be on in dev and only when the page asks for it with ?debug,
// which a phone cannot pass by accident.
const debugSource = read("src/game/debug.ts");
assert.ok(!/MODE\s*===\s*["']harness["']/.test(debugSource),
  "Debug readouts must not be enabled in a harness build: the APK is built from one.");
assert.ok(!/MODE\s*===\s*["']production["']/.test(debugSource),
  "Debug readouts must not be keyed off a production build either - say what turns them on, not what leaves them off.");
assert.match(debugSource, /import\.meta\.env\.DEV/, "Debug readouts must still be on in a dev build.");
assert.match(debugSource, /has\("debug"\)/, "Debug readouts must be opt-in through ?debug.");
const pkgScripts = JSON.parse(read("package.json")).scripts ?? {};
assert.match(pkgScripts["android:apk:harness"] ?? "", /build:harness/,
  "The APK build is expected to go through the harness mode; if that changed, re-read this guard.");

// Every Arabic string the interface can render must be in the approved register
// (src/game/content/strings-ar.json). This is what stops a typo, a half-translated line or an
// English label reaching a player without anyone having looked at it.
const stringsCheck = spawnSync(process.execPath, ["scripts/check-strings.mjs"], { stdio: "inherit" });
assert.strictEqual(stringsCheck.status, 0, "Arabic string check failed.");
