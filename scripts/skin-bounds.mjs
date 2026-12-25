#!/usr/bin/env node
/**
 * Bounds of a skinned mesh with the skin actually applied, in every axis, under every clip.
 *
 * getBounds() transforms vertices by node matrices, which glTF says to ignore on a skinned
 * mesh - the joints place the vertices, not the node. So a quantised, skinned character
 * reports a nonsense height from any tool that does not skin it, and the only way to know
 * whether the geometry survived is to compute the skin.
 *
 * This used to compare one number, the top of the model. That is how the Arberry survival body
 * shipped a head drawn 1.8 m in front of the character with this check passing: the highest
 * vertex was the hair, the hair was in the right place, and the top of the model agreed with
 * the top of the authored geometry to the millimetre while 9,181 vertices sat in the wrong
 * place. A check that reads one axis of one box reports on one axis of one box.
 *
 * So it now reports, per file:
 *   - the skinned rest bounds and the authored bounds, on all three axes, which must agree;
 *   - the furthest any vertex sits from the joint that dominates it, over every clip, which is
 *     the number that catches a mesh part bound to the wrong joint or drawn in the wrong space;
 *   - the largest bounding-box extent any clip reaches.
 *
 * A vertex is placed by its joints. If a joint's own vertices are a metre from it, the model
 * is wrong, and no other number in the file will say so.
 *
 * Usage: node scripts/skin-bounds.mjs FILE.glb [FILE.glb ...]
 */

import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";

const io = new NodeIO()
  .registerExtensions([...ALL_EXTENSIONS, EXTMeshoptCompression])
  .registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function mul(a, b) {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c += 1) for (let r = 0; r < 4; r += 1) {
    let s = 0; for (let k = 0; k < 4; k += 1) s += a[k * 4 + r] * b[c * 4 + k];
    out[c * 4 + r] = s;
  }
  return out;
}
const apply = (m, v) => [
  m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12],
  m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13],
  m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]
];
const round = (value, places = 3) => Math.round(value * 10 ** places) / 10 ** places;

/** World matrix of every node, from the local transforms, with per-node overrides. */
function worldMatrices(root, override = new Map()) {
  const world = new Map();
  const walk = (node, parent) => {
    const local = override.get(node) ?? node.getMatrix();
    world.set(node, parent ? mul(parent, local) : local);
    for (const child of node.listChildren()) walk(child, world.get(node));
  };
  for (const scene of root.listScenes()) for (const node of scene.listChildren()) walk(node, null);
  return world;
}

function boundsOf(points) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const point of points) {
    for (let axis = 0; axis < 3; axis += 1) {
      if (point[axis] < min[axis]) min[axis] = point[axis];
      if (point[axis] > max[axis]) max[axis] = point[axis];
    }
  }
  return { min, max };
}

/**
 * Skin every vertex of every skinned mesh.
 *
 * Returns the positions, and for each the joint that dominates it, so a caller can ask how far
 * a vertex sits from the joint that is supposed to be holding it.
 */
function skinAll(root, world) {
  const points = [];
  const joints = [];
  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    const skin = node.getSkin();
    if (!mesh || !skin) continue;
    const jointNodes = skin.listJoints();
    const ibm = skin.getInverseBindMatrices().getArray();
    const jointMatrix = jointNodes.map((joint, index) =>
      mul(world.get(joint) ?? IDENTITY, Array.from(ibm.slice(index * 16, index * 16 + 16)))
    );
    const jointOrigin = jointNodes.map((joint) => {
      const m = world.get(joint) ?? IDENTITY;
      return [m[12], m[13], m[14]];
    });
    for (const prim of mesh.listPrimitives()) {
      const position = prim.getAttribute("POSITION");
      const jointAttribute = prim.getAttribute("JOINTS_0");
      const weightAttribute = prim.getAttribute("WEIGHTS_0");
      if (!position || !jointAttribute || !weightAttribute) continue;
      const factor = position.getNormalized() ? 1 / 32767 : 1;
      const p = position.getArray();
      const j = jointAttribute.getArray();
      const w = weightAttribute.getArray();
      for (let v = 0; v < p.length; v += 3) {
        const index = v / 3;
        let point = [0, 0, 0];
        let best = 0;
        for (let k = 0; k < 4; k += 1) {
          if (w[index * 4 + k] > w[index * 4 + best]) best = k;
          const influence = w[index * 4 + k];
          if (!influence) continue;
          const moved = apply(jointMatrix[j[index * 4 + k]], [p[v] * factor, p[v + 1] * factor, p[v + 2] * factor]);
          point = [point[0] + moved[0] * influence, point[1] + moved[1] * influence, point[2] + moved[2] * influence];
        }
        points.push(point);
        const jointIndex = j[index * 4 + best];
        joints.push({ joint: jointNodes[jointIndex].getName(), origin: jointOrigin[jointIndex], mesh: mesh.getName() });
      }
    }
  }
  return { points, joints };
}

/** The authored bounds: the same vertices under their node matrices, which is what every tool
 *  that does not skin a model reports. */
function authoredBounds(root, world) {
  const points = [];
  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const m = world.get(node) ?? IDENTITY;
    for (const prim of mesh.listPrimitives()) {
      const position = prim.getAttribute("POSITION");
      if (!position) continue;
      const factor = position.getNormalized() ? 1 / 32767 : 1;
      const p = position.getArray();
      for (let v = 0; v < p.length; v += 3) points.push(apply(m, [p[v] * factor, p[v + 1] * factor, p[v + 2] * factor]));
    }
  }
  return points;
}

/** Local transforms at a point in a clip, as node -> matrix overrides. */
function poseAt(animation, time) {
  const override = new Map();
  for (const channel of animation.listChannels()) {
    const target = channel.getTargetNode();
    const path = channel.getTargetPath();
    if (!target) continue;
    const sampler = channel.getSampler();
    const input = sampler.getInput().getArray();
    const output = sampler.getOutput().getArray();
    const components = path === "rotation" ? 4 : 3;
    const count = input.length;
    if (!count) continue;

    // One interpolation path for every case. Clamping to the last key by taking its value
    // directly is how a rotation channel silently fell back to the rest rotation here, and the
    // last sample of every clip came out as the bind pose - a sampler bug that would have read
    // as "every clip ends in the right place" on any guard built on it.
    let a;
    let f;
    if (count === 1) { a = 0; f = 0; }
    else if (time >= input[count - 1]) { a = count - 2; f = 1; }
    else if (time <= input[0]) { a = 0; f = 0; }
    else {
      a = 0;
      while (a < count - 2 && input[a + 1] < time) a += 1;
      const span = input[a + 1] - input[a] || 1;
      f = Math.max(0, Math.min(1, (time - input[a]) / span));
    }
    const read = (index, offset) => output[index * components + offset];
    if (path === "rotation") {
      const q0 = [read(a, 0), read(a, 1), read(a, 2), read(a, 3)];
      const q1 = [read(a + 1, 0), read(a + 1, 1), read(a + 1, 2), read(a + 1, 3)];
      let dot = q0[0] * q1[0] + q0[1] * q1[1] + q0[2] * q1[2] + q0[3] * q1[3];
      const sign = dot < 0 ? -1 : 1;
      dot = Math.abs(dot);
      let q;
      if (dot > 0.9995) q = q0.map((value, i) => value + f * (sign * q1[i] - value));
      else {
        const theta = Math.acos(Math.min(1, dot));
        const sin = Math.sin(theta);
        const s0 = Math.sin((1 - f) * theta) / sin;
        const s1 = (sign * Math.sin(f * theta)) / sin;
        q = q0.map((value, i) => value * s0 + q1[i] * s1);
      }
      const length = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
      override.set(target, compose(target.getTranslation(), q.map((value) => value / length), target.getScale()));
    } else {
      const value = [0, 1, 2].map((offset) => read(a, offset) + f * (read(a + 1, offset) - read(a, offset)));
      const translation = path === "translation" ? value : target.getTranslation();
      const scale = path === "scale" ? value : target.getScale();
      override.set(target, compose(translation, target.getRotation(), scale));
    }
  }
  return override;
}

function compose(t, r, s) {
  const [x, y, z, w] = r;
  return [
    (1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0,
    2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
    2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0,
    t[0], t[1], t[2], 1
  ];
}

/** Furthest any vertex sits from the joint that dominates it, and which joint that is. */
function worstRadius({ points, joints }) {
  let worst = { radius: 0, joint: null, mesh: null, point: null };
  for (let i = 0; i < points.length; i += 1) {
    const entry = joints[i];
    const radius = Math.hypot(
      points[i][0] - entry.origin[0],
      points[i][1] - entry.origin[1],
      points[i][2] - entry.origin[2]
    );
    if (radius > worst.radius) worst = { radius, joint: entry.joint, mesh: entry.mesh, point: points[i] };
  }
  return worst;
}

for (const file of process.argv.slice(2)) {
  const root = (await io.read(file)).getRoot();
  const name = file.split("/").pop();
  const skins = root.listSkins().length;
  if (skins === 0) {
    console.log(`${name}  skins 0  no skinned mesh to check`);
    continue;
  }

  const restWorld = worldMatrices(root);
  const rest = skinAll(root, restWorld);
  const restBounds = boundsOf(rest.points);
  const authored = boundsOf(authoredBounds(root, restWorld));

  // Every clip, sampled: the point is to catch a pose that throws a vertex somewhere the rest
  // pose never goes, so the sampling has to cover the clip rather than sit on its first frame.
  const perClip = [];
  let clipWorst = { radius: 0, joint: null, mesh: null };
  let clipBounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  let worstClip = null;
  let sampled = 0;
  for (const animation of root.listAnimations()) {
    const input = animation.listSamplers()[0]?.getInput().getArray() ?? [0];
    const duration = input[input.length - 1] || 0;
    for (let step = 0; step <= 4; step += 1) {
      const time = (duration * step) / 4;
      const posed = skinAll(root, worldMatrices(root, poseAt(animation, time)));
      const radius = worstRadius(posed);
      if (radius.radius > clipWorst.radius) clipWorst = { ...radius, clip: animation.getName(), time: round(time, 2) };
      const b = boundsOf(posed.points);
      for (let axis = 0; axis < 3; axis += 1) {
        clipBounds.min[axis] = Math.min(clipBounds.min[axis], b.min[axis]);
        clipBounds.max[axis] = Math.max(clipBounds.max[axis], b.max[axis]);
      }
      perClip.push({
        clip: animation.getName(),
        time: round(time, 2),
        extent: b.max.map((value, axis) => round(value - b.min[axis], 2)),
        yMin: round(b.min[1], 2),
        yMax: round(b.max[1], 2),
        radius: round(radius.radius, 3),
        joint: radius.joint
      });
      sampled += 1;
    }
  }
  // Per clip, not the union of every clip: a crouch and a swim legitimately reach further than
  // the rest pose in different directions, and a union of the two invents an extent no single
  // frame ever has.
  const widest = perClip.reduce((best, entry) => (Math.max(...entry.extent) > best.extent
    ? { extent: Math.max(...entry.extent), clip: entry.clip, time: entry.time, axes: entry.extent }
    : best), { extent: 0, clip: null, time: null, axes: null });
  void clipBounds;

  // Where the body meets the floor, over every clip, in the model's own space. The player-visible
  // question is not how far the skinned rest bounds sit from the authored ones - that compares two
  // things nobody sees - but whether the creature's lowest drawn point is on the ground plane the
  // game grounds him to, in every pose he actually plays. A creature authored with its feet on the
  // origin reports 0.000 here; one whose body hangs below it reports negative and will be pushed up
  // through the floor by the loader's own grounding, and one that floats reports positive.
  const floorPose = perClip.reduce((worst, entry) => (entry.yMin < worst.yMin ? entry : worst),
    { yMin: Infinity, clip: null, time: null });
  const restExtent = restBounds.max.map((value, axis) => value - restBounds.min[axis]);
  const authoredExtent = authored.max.map((value, axis) => value - authored.min[axis]);
  const restWorst = worstRadius(rest);

  console.log(
    `${name}  skins ${skins}  vertices ${rest.points.length}  clips ${root.listAnimations().length}`
  );
  console.log(
    `  rest   skinned min [${restBounds.min.map((v) => round(v))}] max [${restBounds.max.map((v) => round(v))}]`
    + ` extent [${restExtent.map((v) => round(v))}]`
  );
  console.log(
    `  rest   authored min [${authored.min.map((v) => round(v))}] max [${authored.max.map((v) => round(v))}]`
    + ` extent [${authoredExtent.map((v) => round(v))}]`
  );
  console.log(
    `  rest   delta per axis [${[0, 1, 2].map((axis) => round(Math.abs(restBounds.min[axis] - authored.min[axis])
      + Math.abs(restBounds.max[axis] - authored.max[axis])))}]`
  );
  console.log(
    `  clips  ${sampled} poses  worst vertex ${round(clipWorst.radius)} m from joint ${clipWorst.joint}`
    + ` (mesh ${clipWorst.mesh}, clip ${clipWorst.clip} at ${clipWorst.time}s)`
    + `  widest clip ${widest.clip} at ${widest.time}s extent ${round(widest.extent)} m [${widest.axes}]`
  );
  console.log(
    `  rest   worst vertex ${round(restWorst.radius)} m from joint ${restWorst.joint} (mesh ${restWorst.mesh})`
  );
  if (process.argv.includes("--per-clip")) {
    for (const entry of perClip) {
      console.log(`    ${entry.clip.padEnd(24)} t=${String(entry.time).padEnd(5)} extent [${entry.extent}]`
        + ` y [${entry.yMin},${entry.yMax}]  worst ${entry.radius} m from ${entry.joint}`);
    }
  }
  // The line the build guard parses. Every axis, both ends, so a head drawn a metre in front of
  // the character cannot pass as "bounds ok".
  console.log(
    `  check  skins ${skins}  restDelta [${[0, 1, 2].map((axis) => round(Math.abs(restBounds.min[axis] - authored.min[axis])
      + Math.abs(restBounds.max[axis] - authored.max[axis])))}]`
    + `  worstJointRadius ${round(clipWorst.radius)}  worstJoint ${clipWorst.joint}  widestClipExtent ${round(widest.extent)}  restExtent ${round(Math.max(...restExtent))}`
    + `  floorY ${round(floorPose.yMin, 3)}  floorClip ${floorPose.clip ?? "none"}@${floorPose.time ?? 0}`
    + `  restFloorY ${round(restBounds.min[1], 3)}`
  );
}
