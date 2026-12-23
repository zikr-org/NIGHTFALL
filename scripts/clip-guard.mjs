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
 * Two failures, both cheap and both unambiguous:
 *
 *   1. a clip whose every sampler has two keys - a single interpolation between two poses, which
 *      is what a re-serialiser produces when it drops the baked frames. A deliberate static hold
 *      would look the same, so a file that really wants one marks it in STATIC_HOLD below rather
 *      than the guard being loosened for everybody.
 *   2. two clips in one file that are identical across every channel they share - two names on
 *      one animation. Nothing legitimate produces this: it means one clip was written over
 *      another, and the creature will move the same way whatever the code asks for.
 *
 * Prints one line: check <file> clips <n> twoKey [names] identical [pairs]
 * Exits 1 with the reason on stderr if either failure is present.
 */
import { readFileSync } from "node:fs";

/** Files and clip names that are allowed to be a single two-pose hold, and why. */
const STATIC_HOLD = new Map([
  // ["example.glb", new Set(["T_Pose"])]
]);

/** Two clips closer than this on every channel are the same animation. */
const IDENTICAL_EPSILON = 1e-4;

function readGlb(path) {
  const buf = readFileSync(path);
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error(`${path} is not a GLB (bad magic).`);
  const jsonLength = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLength).toString("utf8"));
  let offset = 20 + jsonLength;
  let bin = null;
  while (offset + 8 <= buf.length) {
    const chunkLength = buf.readUInt32LE(offset);
    const chunkType = buf.readUInt32LE(offset + 4);
    if (chunkType === 0x004e4942) bin = buf.subarray(offset + 8, offset + 8 + chunkLength);
    offset += 8 + chunkLength;
  }
  if (!bin) throw new Error(`${path} has no BIN chunk.`);
  return { json, bin };
}

// Quantised exports store animation output as normalised shorts, so the reader has to decode every
// component type rather than assuming float. The survivor is the file that proved it: it threw on
// accessor 1 before the guard had checked anything, which is a guard that reports nothing and
// looks like a pass to anything reading only the exit code.
const COMPONENT = {
  5120: { bytes: 1, read: (buf, at) => buf.readInt8(at), norm: 127 },
  5121: { bytes: 1, read: (buf, at) => buf.readUInt8(at), norm: 255 },
  5122: { bytes: 2, read: (buf, at) => buf.readInt16LE(at), norm: 32767 },
  5123: { bytes: 2, read: (buf, at) => buf.readUInt16LE(at), norm: 65535 },
  5126: { bytes: 4, read: (buf, at) => buf.readFloatLE(at), norm: 1 }
};

function readAccessor(json, bin, index) {
  const accessor = json.accessors[index];
  const component = COMPONENT[accessor.componentType];
  if (!component) throw new Error(`accessor ${index} has unreadable componentType ${accessor.componentType}.`);
  const view = json.bufferViews[accessor.bufferView];
  const components = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[accessor.type];
  if (!components) throw new Error(`accessor ${index} has unreadable type ${accessor.type}.`);
  const start = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const stride = view.byteStride ?? components * component.bytes;
  const scale = accessor.normalized ? component.norm : 1;
  const out = [];
  for (let i = 0; i < accessor.count; i += 1) {
    const row = [];
    for (let c = 0; c < components; c += 1) {
      row.push(component.read(bin, start + i * stride + c * component.bytes) / scale);
    }
    out.push(row);
  }
  return out;
}

function worstDelta(a, b) {
  const shared = Object.keys(a).filter((key) => key in b);
  if (!shared.length) return { delta: Infinity, shared: 0 };
  let worst = 0;
  for (const key of shared) {
    const va = a[key];
    const vb = b[key];
    const rows = Math.min(va.length, vb.length);
    for (let i = 0; i < rows; i += 1) {
      const cols = Math.min(va[i].length, vb[i].length);
      for (let c = 0; c < cols; c += 1) worst = Math.max(worst, Math.abs(va[i][c] - vb[i][c]));
    }
  }
  return { delta: worst, shared: shared.length };
}

const path = process.argv[2];
if (!path) {
  console.error("usage: node scripts/clip-guard.mjs <file.glb>");
  process.exit(2);
}

const { json, bin } = readGlb(path);
const clips = (json.animations ?? []).map((animation) => {
  const keys = Math.max(0, ...animation.samplers.map((sampler) => json.accessors[sampler.input].count));
  const everySamplerTwoKeys = animation.samplers.length > 0
    && animation.samplers.every((sampler) => json.accessors[sampler.input].count === 2);
  const channels = {};
  for (const channel of animation.channels) {
    const target = channel.target;
    channels[`${target.node}:${target.path}`] = readAccessor(json, bin, animation.samplers[channel.sampler].output);
  }
  return { name: animation.name ?? "(unnamed)", keys, everySamplerTwoKeys, channels };
});

const base = path.split("/").pop();
const allowedHolds = STATIC_HOLD.get(base) ?? new Set();
const twoKey = clips.filter((clip) => clip.everySamplerTwoKeys && !allowedHolds.has(clip.name)).map((clip) => clip.name);
const identical = [];
for (let i = 0; i < clips.length; i += 1) {
  for (let j = i + 1; j < clips.length; j += 1) {
    const { delta, shared } = worstDelta(clips[i].channels, clips[j].channels);
    if (shared > 0 && delta < IDENTICAL_EPSILON) identical.push(`${clips[i].name}=${clips[j].name}`);
  }
}

console.log(`check ${base} clips ${clips.length} twoKey [${twoKey.join(" ")}] identical [${identical.join(" ") || "-"}]`);

if (twoKey.length) {
  console.error(`${base}: clip(s) ${twoKey.join(", ")} carry two keyframes on every sampler, which is one `
    + "interpolation between two poses and no animation. This is what a re-serialise produces when the baked "
    + "frames are dropped: the clip keeps its name and its channel count, so nothing else notices. Re-export "
    + "from the animated source. If a single two-pose hold is genuinely wanted, list it in STATIC_HOLD in "
    + "scripts/clip-guard.mjs with the reason.");
}
if (identical.length) {
  console.error(`${base}: clip pair(s) ${identical.join(", ")} are identical across every channel they share - `
    + "two names on one animation, so one clip was written over another and the creature will move the same way "
    + "whatever the code asks for. This is not a naming fault; the curves themselves are the same.");
}
if (twoKey.length || identical.length) process.exit(1);
