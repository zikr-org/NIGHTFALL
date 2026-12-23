/**
 * Clip guard: a model can carry the right number of clips, with the right names, and have no
 * animation in it at all.
 *
 * On 23 Dec a crawler export arrived with four clips named Attack, Drag, Idle and Shamble, the
 * right joint count, the right mesh count, correct textures and passing skinned bounds - and
 * every sampler in every clip carried two keyframes, with all four clips identical to each other
 * across all 156 channels. Loaded, it would have stood in one pose and called it a walk. Counts
 * said four clips. Names said the right four. Only the shape of the data said frozen.
 *
 * The same day a presence export arrived that way too, and the first version of this guard missed
 * the point in the other direction: it measured motion as first-to-last delta, which is 0.0000 on
 * every correctly looping clip by construction, because a loop returns to where it started. It
 * would have rejected every good loop in the project and passed a straight-line drift that never
 * returns. The metric that separates a moving clip from a frozen one is RANGE, max minus min over
 * the whole clip, so that is what this reads.
 *
 * Hard failures, all cheap and all unambiguous:
 *
 *   1. a clip whose every sampler has two keys - one interpolation between two poses, which is
 *      what a re-serialiser produces when it drops the baked frames. A deliberate static hold
 *      would look the same, so a file that really wants one lists it in STATIC_HOLD below with
 *      the reason rather than the rule being loosened for everybody.
 *   2. a clip in which no channel moves - range under a millimetre or a milliradian on every
 *      channel. The clip exists, its name is right, and the rig does not move in it.
 *   3. a clip whose widest channel varies by less than AMPLITUDE_BAR over its whole duration. The
 *      test used to be a count of moving channels, at least ten, which was calibrated on standing
 *      creatures whose walk moves a dozen bones. Yassin's seated idle moves eight and his look-up
 *      four, and both are right: a man breathing on a bed moves spine, chest, neck and head, and a
 *      head turn moves neck and head. Counting channels measures how many bones a rig has, not
 *      whether the clip does anything. Amplitude measures the thing the guard exists for: a clip
 *      that does nothing has zero amplitude, and a held pose with a twitch below the bar is the
 *      case worth catching.
 *   4. two clips identical across every channel they share - two names on one animation.
 *
 * A warning, not a failure: a locomotion clip (Idle, Shamble, Drag) that moves the legs. The
 * presence is meant to close on the player without walking, so its legs must stay still; the six
 * mannequin creatures ship with legs moving in those same clip names today, so this cannot be a
 * hard failure without failing eight shipped models on the day it lands.
 *
 * Reads through gltf-transform rather than by hand so meshopt-compressed files (the survivor)
 * decode: reading their raw bufferViews gives garbage that reads as enormous motion, which is a
 * guard that would pass anything.
 *
 * Prints one line per file: check <file> clips <n> twoKey [names] frozen [names] flat [names]
 * identical [pairs] legsInLocomotion [names]
 */
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";

/** Files and clip names allowed to be a single two-pose hold, and why. */
const STATIC_HOLD = new Map([
  // ["example.glb", new Set(["T_Pose"])]
]);

/** Clips whose legs are meant to stay still. */
const LOCOMOTION = new Set(["Idle", "Shamble", "Drag"]);

const IDENTICAL_EPSILON = 1e-4;
const MOVING_EPSILON = 1e-3;
/**
 * How far the widest channel in a clip has to travel to count as animation: 2 cm, or 1.15 degrees
 * of rotation. Below this a viewer cannot see the motion at the distances this game is played, so
 * a clip that only reaches it is a held pose with a jitter in it. Measured against the shipped
 * files: the six creatures' smallest widest-channel range is well above 0.2, Yassin's seated idle
 * reaches 0.03 on its breathing and 0.09 on his look-up.
 */
const AMPLITUDE_BAR = 0.02;
const LEG_PATTERN = /leg|thigh|shin|calf|foot|toe|ankle/i;

const path = process.argv[2];
if (!path) {
  console.error("usage: node scripts/clip-guard.mjs <file.glb>");
  process.exit(2);
}

// The survivor ships meshopt-compressed, and its bufferViews are not readable without the
// decoder: reading them raw produces numbers around 1e38, which is a guard that passes everything.
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
const doc = await io.read(path);
const root = doc.getRoot();
const base = path.split("/").pop();

const clips = root.listAnimations().map((animation) => {
  const samplers = animation.listSamplers();
  const everySamplerTwoKeys = samplers.length > 0
    && samplers.every((sampler) => sampler.getInput()?.getCount() === 2);
  const keys = Math.max(0, ...samplers.map((sampler) => sampler.getInput()?.getCount() ?? 0));
  const channels = [];
  for (const channel of animation.listChannels()) {
    const output = channel.getSampler()?.getOutput();
    if (!output) continue;
    const array = output.getArray();
    if (!array) continue;
    const size = output.getElementSize();
    const count = output.getCount();
    let range = 0;
    for (let c = 0; c < size; c += 1) {
      let low = Infinity;
      let high = -Infinity;
      for (let i = 0; i < count; i += 1) {
        const value = array[i * size + c];
        if (value < low) low = value;
        if (value > high) high = value;
      }
      if (high - low > range) range = high - low;
    }
    channels.push({
      key: `${channel.getTargetNode()?.getName() ?? "?"}:${channel.getTargetPath()}`,
      node: channel.getTargetNode()?.getName() ?? "",
      range,
      values: array
    });
  }
  const moving = channels.filter((channel) => channel.range > MOVING_EPSILON);
  return {
    name: animation.getName() || "(unnamed)",
    keys,
    everySamplerTwoKeys,
    channels,
    moving: moving.length,
    amplitude: channels.reduce((worst, channel) => Math.max(worst, channel.range), 0),
    legMoving: moving.filter((channel) => LEG_PATTERN.test(channel.node)).length
  };
});

const allowedHolds = STATIC_HOLD.get(base) ?? new Set();
const twoKey = clips.filter((clip) => clip.everySamplerTwoKeys && !allowedHolds.has(clip.name)).map((clip) => clip.name);
const frozen = clips.filter((clip) => clip.moving === 0 && !allowedHolds.has(clip.name)).map((clip) => clip.name);
const flat = clips
  .filter((clip) => clip.moving > 0 && clip.amplitude < AMPLITUDE_BAR && !allowedHolds.has(clip.name))
  .map((clip) => `${clip.name}(${clip.amplitude.toFixed(3)})`);
const legsInLocomotion = clips
  .filter((clip) => LOCOMOTION.has(clip.name) && clip.legMoving > 0)
  .map((clip) => `${clip.name}(${clip.legMoving})`);

const identical = [];
for (let i = 0; i < clips.length; i += 1) {
  for (let j = i + 1; j < clips.length; j += 1) {
    const a = new Map(clips[i].channels.map((channel) => [channel.key, channel]));
    const b = new Map(clips[j].channels.map((channel) => [channel.key, channel]));
    const shared = [...a.keys()].filter((key) => b.has(key));
    if (!shared.length) continue;
    let worst = 0;
    for (const key of shared) {
      const va = a.get(key).values;
      const vb = b.get(key).values;
      const rows = Math.min(va.length, vb.length);
      for (let n = 0; n < rows; n += 1) {
        const delta = Math.abs(va[n] - vb[n]);
        if (delta > worst) worst = delta;
      }
    }
    if (worst < IDENTICAL_EPSILON) identical.push(`${clips[i].name}=${clips[j].name}`);
  }
}

console.log(`check ${base} clips ${clips.length} twoKey [${twoKey.join(" ")}] frozen [${frozen.join(" ")}] `
  + `flat [${flat.join(" ")}] identical [${identical.join(" ") || "-"}] legsInLocomotion [${legsInLocomotion.join(" ")}]`);

if (twoKey.length) {
  console.error(`${base}: clip(s) ${twoKey.join(", ")} carry two keyframes on every sampler, which is one `
    + "interpolation between two poses and no animation. This is what a re-serialise produces when the baked "
    + "frames are dropped: the clip keeps its name and its channel count, so nothing else notices. Re-export "
    + "from the animated source. If a single two-pose hold is genuinely wanted, list it in STATIC_HOLD in "
    + "scripts/clip-guard.mjs with the reason.");
}
if (frozen.length) {
  console.error(`${base}: clip(s) ${frozen.join(", ")} do not move a single channel - range under ${MOVING_EPSILON} `
    + "on every one. The clip is there, the name is right, and the rig is frozen in it. A creature that does not "
    + "move is a frozen rig, not a style.");
}
if (flat.length) {
  console.error(`${base}: clip(s) ${flat.join(", ")} never move further than ${AMPLITUDE_BAR} - the number in brackets `
    + "is the widest range any channel in that clip reaches. A clip that does nothing has zero amplitude; one that "
    + "reaches only a couple of centimetres is a held pose with a jitter in it, which is the same thing to a player. "
    + "If a clip is deliberately a still hold, list it in STATIC_HOLD with the reason.");
}
if (identical.length) {
  console.error(`${base}: clip pair(s) ${identical.join(", ")} are identical across every channel they share - `
    + "two names on one animation, so one clip was written over another and the creature will move the same way "
    + "whatever the code asks for. This is not a naming fault; the curves themselves are the same.");
}
if (legsInLocomotion.length) {
  console.warn(`[clips] ${base}: locomotion clip(s) ${legsInLocomotion.join(", ")} move leg channels. Fine for the `
    + "six shambling creatures; wrong for a figure that is meant to close on the player without walking.");
}
if (twoKey.length || frozen.length || flat.length || identical.length) process.exit(1);
