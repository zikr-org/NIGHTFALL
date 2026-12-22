#!/usr/bin/env node
/**
 * Read a binary FBX and report what is actually in it, without any converter.
 *
 * Nothing in this environment reads FBX - no Blender, no assimp, no FBX2glTF - and a
 * model cannot be measured by hoping. The format is documented and its arrays are zlib,
 * so it is read directly: geometry, the skeleton's rest transforms, the materials, and
 * the texture files the file expects but does not contain.
 *
 * Usage: node scripts/fbx-inspect.mjs --file MODEL.fbx [--json]
 */

import fs from "node:fs";
import zlib from "node:zlib";

const MAGIC = "Kaydara FBX Binary  \u0000\u001a\u0000";

function readProperty(buffer, offset) {
  const type = String.fromCharCode(buffer[offset]);
  let cursor = offset + 1;
  const scalar = (size, read) => ({ value: read(buffer, cursor), next: cursor + size });
  switch (type) {
    case "Y": return { type, ...scalar(2, (b, o) => b.readInt16LE(o)) };
    case "C": return { type, ...scalar(1, (b, o) => b[o] !== 0) };
    case "I": return { type, ...scalar(4, (b, o) => b.readInt32LE(o)) };
    case "F": return { type, ...scalar(4, (b, o) => b.readFloatLE(o)) };
    case "D": return { type, ...scalar(8, (b, o) => b.readDoubleLE(o)) };
    case "L": return { type, ...scalar(8, (b, o) => Number(b.readBigInt64LE(o))) };
    case "S": case "R": {
      const length = buffer.readUInt32LE(cursor);
      const start = cursor + 4;
      const raw = buffer.subarray(start, start + length);
      return { type, value: type === "S" ? raw.toString("utf8") : raw, next: start + length };
    }
    case "f": case "d": case "l": case "i": case "b": {
      const count = buffer.readUInt32LE(cursor);
      const encoding = buffer.readUInt32LE(cursor + 4);
      const compressed = buffer.readUInt32LE(cursor + 8);
      const start = cursor + 12;
      const bytes = compressed > 0 ? buffer.subarray(start, start + compressed) : buffer.subarray(start, start + count * strideOf(type));
      const data = encoding === 1 ? zlib.inflateSync(bytes) : bytes;
      return { type, value: decodeArray(type, data, count), next: start + (compressed > 0 ? compressed : count * strideOf(type)) };
    }
    default:
      throw new Error(`unknown property type ${JSON.stringify(type)} at ${offset}`);
  }
}

const strideOf = (type) => ({ f: 4, i: 4, d: 8, l: 8, b: 1 }[type]);

function decodeArray(type, data, count) {
  switch (type) {
    case "f": return new Float32Array(data.buffer.slice(data.byteOffset, data.byteOffset + count * 4));
    case "d": return new Float64Array(data.buffer.slice(data.byteOffset, data.byteOffset + count * 8));
    case "i": return new Int32Array(data.buffer.slice(data.byteOffset, data.byteOffset + count * 4));
    case "l": {
      const out = new Float64Array(count);
      for (let i = 0; i < count; i += 1) out[i] = Number(data.readBigInt64LE(i * 8));
      return out;
    }
    case "b": return Array.from({ length: count }, (_, i) => data[i] !== 0);
    default: return new Uint8Array(data);
  }
}

function readNode(buffer, offset, depth) {
  const endOffset = buffer.readUInt32LE(offset);
  const propertyCount = buffer.readUInt32LE(offset + 4);
  const propertyLength = buffer.readUInt32LE(offset + 8);
  const nameLength = buffer[offset + 12];
  if (endOffset === 0) return { node: null, next: offset + 13 };
  const name = buffer.subarray(offset + 13, offset + 13 + nameLength).toString("utf8");
  let cursor = offset + 13 + nameLength;
  const properties = [];
  for (let i = 0; i < propertyCount; i += 1) {
    const property = readProperty(buffer, cursor);
    properties.push(property.value);
    cursor = property.next;
  }
  void propertyLength;
  const children = [];
  let guard = 0;
  while (cursor < endOffset - 13 && guard < 1e6) {
    guard += 1;
    const child = readNode(buffer, cursor, depth + 1);
    cursor = child.next;
    if (!child.node) break;
    children.push(child.node);
  }
  return { node: { name, properties, children }, next: endOffset };
}

function readFbx(file) {
  const buffer = fs.readFileSync(file);
  if (buffer.subarray(0, MAGIC.length).toString("binary") !== MAGIC) throw new Error("not a binary FBX");
  const version = buffer.readUInt32LE(23);
  const nodes = [];
  let cursor = 27;
  for (;;) {
    const { node, next } = readNode(buffer, cursor, 0);
    cursor = next;
    if (!node) break;
    nodes.push(node);
  }
  return { version, nodes, buffer };
}


// ---------------------------------------------------------------------------
// 4x4 maths, row-major, so a skeleton's rest pose can be composed the way FBX means it
// ---------------------------------------------------------------------------

const identity = () => { const m = new Float64Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; };

function multiply(a, b) {
  const out = new Float64Array(16);
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      let sum = 0;
      for (let k = 0; k < 4; k += 1) sum += a[r * 4 + k] * b[k * 4 + c];
      out[r * 4 + c] = sum;
    }
  }
  return out;
}

const applyPoint = (m, v) => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2] + m[3],
  m[4] * v[0] + m[5] * v[1] + m[6] * v[2] + m[7],
  m[8] * v[0] + m[9] * v[1] + m[10] * v[2] + m[11]
];

function rotationMatrix(degrees, order) {
  const [x, y, z] = degrees.map((d) => (d * Math.PI) / 180);
  const cx = Math.cos(x), sx = Math.sin(x);
  const cy = Math.cos(y), sy = Math.sin(y);
  const cz = Math.cos(z), sz = Math.sin(z);
  const rx = identity(); rx[5] = cx; rx[6] = -sx; rx[9] = sx; rx[10] = cx;
  const ry = identity(); ry[0] = cy; ry[2] = sy; ry[8] = -sy; ry[10] = cy;
  const rz = identity(); rz[0] = cz; rz[1] = -sz; rz[4] = sz; rz[5] = cz;
  // eEulerXYZ applies X first, then Y, then Z; the other orders are rare in exports.
  const map = { 0: () => multiply(rz, multiply(ry, rx)), 1: () => multiply(rz, multiply(rx, ry)), 2: () => multiply(ry, multiply(rx, rz)) };
  return (map[order] ?? map[0])();
}

const translationMatrix = (t) => { const m = identity(); m[3] = t[0]; m[7] = t[1]; m[11] = t[2]; return m; };
const scaleMatrix = (s) => { const m = identity(); m[0] = s[0]; m[5] = s[1]; m[10] = s[2]; return m; };

/** The full local transform FBX describes: pivot, offset, pre-rotation, rotation, scale. */
function localMatrix(node) {
  const t = prop70(node, "Lcl Translation") ?? [0, 0, 0];
  const r = prop70(node, "Lcl Rotation") ?? [0, 0, 0];
  const s = prop70(node, "Lcl Scaling") ?? [1, 1, 1];
  const order = prop70(node, "RotationOrder")?.[0] ?? 0;
  const pre = prop70(node, "PreRotation") ?? [0, 0, 0];
  const post = prop70(node, "PostRotation") ?? [0, 0, 0];
  const rotationOffset = prop70(node, "RotationOffset") ?? [0, 0, 0];
  const pivot = prop70(node, "RotationPivot") ?? [0, 0, 0];
  let m = translationMatrix(t);
  m = multiply(m, translationMatrix(rotationOffset));
  m = multiply(m, translationMatrix(pivot));
  m = multiply(m, rotationMatrix(pre, 0));
  m = multiply(m, rotationMatrix(r, order));
  m = multiply(m, rotationMatrix(post.map((v) => -v), 0));
  m = multiply(m, translationMatrix(pivot.map((v) => -v)));
  m = multiply(m, scaleMatrix(s));
  return m;
}

/** FBX 7.4 appends a class marker to every name: "pelvis\x00\x01Model". */
const clean = (raw) => String(raw ?? "").split("\u0000")[0];

const child = (node, name) => node?.children?.find((c) => c.name === name) ?? null;
const children = (node, name) => node?.children?.filter((c) => c.name === name) ?? [];
const prop70 = (node, name) => {
  const properties = child(node, "Properties70");
  if (!properties) return null;
  const found = properties.children.find((p) => p.name === "P" && p.properties[0] === name);
  return found ? found.properties.slice(4) : null;
};

function main() {
  const argv = process.argv.slice(2);
  const file = argv[argv.indexOf("--file") + 1];
  if (!file) throw new Error("--file is required");
  const { version, nodes } = readFbx(file);
  const objects = child({ children: nodes }, "Objects");

  const geometries = children(objects, "Geometry");
  const models = children(objects, "Model");
  const materials = children(objects, "Material");
  const textures = children(objects, "Texture");
  const videos = children(objects, "Video");
  const deformers = children(objects, "Deformer");
  const globalSettings = nodes.find((n) => n.name === "GlobalSettings");
  const unitScale = globalSettings ? prop70(globalSettings, "UnitScaleFactor")?.[0] ?? 1 : 1;
  const upAxis = globalSettings ? prop70(globalSettings, "UpAxis")?.[0] ?? null : null;

  const connections = child({ children: nodes }, "Connections")?.children ?? [];
  const links = connections.filter((c) => c.name === "C").map((c) => ({
    type: c.properties[0], child: c.properties[1], parent: c.properties[2]
  }));
  const parentOf = new Map();
  for (const link of links) if (link.type === "OO") parentOf.set(link.child, link.parent);
  const childrenOf = (id) => links.filter((l) => l.type === "OO" && l.parent === id).map((l) => l.child);

  const bones = models.filter((m) => ["LimbNode", "Limb"].includes(m.properties[2]));
  const meshes3d = models.filter((m) => m.properties[2] === "Mesh");

  const local = new Map();
  // Every model, not just the bones: a mesh can hang off a plain transform node, and a
  // chain that stops there measures the character in the wrong space.
  for (const model of models) {
    local.set(model.properties[0], { matrix: localMatrix(model), name: clean(model.properties[1]) });
  }

  const world = new Map();
  const resolve = (id, depth = 0) => {
    if (world.has(id)) return world.get(id);
    if (depth > 300) return identity();
    const self = local.get(id);
    if (!self) return identity();
    const parent = parentOf.get(id);
    const base = parent !== undefined && local.has(parent) ? resolve(parent, depth + 1) : identity();
    const matrix = multiply(base, self.matrix);
    world.set(id, matrix);
    return matrix;
  };
  for (const model of models) resolve(model.properties[0]);

  const byName = new Map();
  for (const bone of bones) {
    const id = bone.properties[0];
    const name = clean(bone.properties[1]);
    byName.set(name, { id, name, type: bone.properties[2], matrix: world.get(id), position: applyPoint(world.get(id), [0, 0, 0]) });
  }

  // --- geometry ------------------------------------------------------------
  // World bounds of every mesh, so the character's real height is measured rather than
  // assumed from a listing.
  const meshNodeForGeometry = new Map();
  for (const link of links) {
    if (link.type !== "OO") continue;
    const parent = models.find((m) => m.properties[0] === link.parent);
    if (parent && parent.properties[2] === "Mesh") meshNodeForGeometry.set(link.child, link.parent);
  }

  let triangles = 0;
  let vertices = 0;
  const meshes = [];
  const boundsMin = [Infinity, Infinity, Infinity];
  const boundsMax = [-Infinity, -Infinity, -Infinity];
  for (const geometry of geometries) {
    const verts = child(geometry, "Vertices")?.properties?.[0];
    const index = child(geometry, "PolygonVertexIndex")?.properties?.[0];
    const name = clean(geometry.properties[1]);
    if (!verts || !index) continue;
    let faces = 0;
    let corners = 0;
    for (let i = 0; i < index.length; i += 1) {
      corners += 1;
      if (index[i] < 0) { faces += 1; }
    }
    // Sum of (n-2) over each polygon; a negative index marks the last corner.
    let tris = 0;
    let run = 0;
    for (let i = 0; i < index.length; i += 1) {
      run += 1;
      if (index[i] < 0) { tris += Math.max(0, run - 2); run = 0; }
    }
    triangles += tris;
    vertices += verts.length / 3;

    const meshNode = meshNodeForGeometry.get(geometry.properties[0]);
    const meshWorld = meshNode ? (() => {
      const self = local.get(meshNode);
      const parent = parentOf.get(meshNode);
      const base = parent !== undefined && local.has(parent) ? resolve(parent) : identity();
      return self ? multiply(base, self.matrix) : base;
    })() : identity();
    for (let i = 0; i < verts.length; i += 3) {
      const p = applyPoint(meshWorld, [verts[i], verts[i + 1], verts[i + 2]]);
      for (let c = 0; c < 3; c += 1) {
        if (p[c] < boundsMin[c]) boundsMin[c] = p[c];
        if (p[c] > boundsMax[c]) boundsMax[c] = p[c];
      }
    }

    meshes.push({ name, triangles: tris, vertices: verts.length / 3, faces, corners });
  }

  // --- skeleton ------------------------------------------------------------
  const boneNames = [...byName.keys()];
  const toeLike = boneNames.filter((n) => /toe|ball|foot_?ball/i.test(n));
  const fingerLike = boneNames.filter((n) => /(thumb|index|middle|ring|pinky|finger)/i.test(n));

  // Hip height: the pelvis is the parent of the two thigh bones.
  const find = (pattern) => boneNames.find((n) => pattern.test(n)) ?? null;
  const thighL = find(/^(thigh_l|thigh_L|L_Thigh|upperarm_l$)|thigh_l$/i) ?? find(/thigh.*_l$|_l.*thigh/i);
  const hip = find(/^(pelvis|hips)$/i) ?? find(/pelvis|hips/i);

  // The up axis is taken from the skeleton's own extent, not from GlobalSettings: this
  // file declares Y-up and stores a character standing along Z, and believing the header
  // would report the pelvis at -2 cm.
  const positions = [...byName.values()].map((b) => b.position);
  const extent = [0, 1, 2].map((axis) => {
    const values = positions.map((p) => p[axis]);
    return Math.max(...values) - Math.min(...values);
  });
  const upIndex = extent.indexOf(Math.max(...extent));
  const hipPosition = hip ? byName.get(hip).position : null;

  // Rest pose: the angle the upper arm drops below horizontal, in the rig's own up axis.
  const upper = find(/^(upperarm_l|upper_arm_l|L_UpperArm|arm_l|LeftArm|LeftArm|clavicle_l)$/i) ?? find(/upper_?arm.*_l|_l.*upper_?arm/i);
  const lower = find(/^(lowerarm_l|forearm_l|L_Forearm|forearm_l|LeftForeArm)$/i) ?? find(/lower_?arm.*_l|fore_?arm.*_l/i);
  let armDrop = null;
  if (upper && lower) {
    const a = byName.get(upper).position;
    const b = byName.get(lower).position;
    const vertical = b[upIndex] - a[upIndex];
    const lateral = [0, 1, 2].filter((axis) => axis !== upIndex)
      .reduce((sum, axis) => sum + Math.abs(b[axis] - a[axis]), 0);
    armDrop = Math.round((Math.atan2(-vertical, lateral || 1e-9) * 180 / Math.PI) * 10) / 10;
  }

  // --- textures ------------------------------------------------------------
  const textureFiles = textures.map((t) => {
    const relative = child(t, "RelativeFilename")?.properties?.[0] ?? null;
    const absolute = child(t, "FileName")?.properties?.[0] ?? null;
    return relative ?? absolute ?? clean(t.properties[1]);
  }).filter(Boolean);
  const uniqueFiles = [...new Set(textureFiles.map((f) => String(f).split(/[\\/]/).pop()))].sort();
  const embedded = videos.filter((v) => child(v, "Content")?.properties?.[0]).length;

  const scale = unitScale === 1 ? 0.01 : 1 / unitScale; // FBX centimetres by default
  // The mesh's own up axis, which need not be the skeleton's: this file stores a Y-up
  // mesh under a Z-up armature, and taking the taller axis is what makes the height right.
  const meshExtent = [0, 1, 2].map((axis) => boundsMax[axis] - boundsMin[axis]);
  const upIndexFinal = meshExtent.indexOf(Math.max(...meshExtent));
  const report = {
    file,
    heightRaw: Math.round((boundsMax[upIndexFinal] - boundsMin[upIndexFinal]) * 10) / 10,
    heightM: Math.round((boundsMax[upIndexFinal] - boundsMin[upIndexFinal]) * scale * 1000) / 1000,
    boundsMin: boundsMin.map((v) => Math.round(v * 10) / 10),
    boundsMax: boundsMax.map((v) => Math.round(v * 10) / 10),
    fbxVersion: version,
    unitScaleFactor: unitScale,
    upAxisDeclared: upAxis === 2 ? "Z" : upAxis === 1 ? "Y" : `axis ${upAxis}`,
    upAxisMeasured: ["X", "Y", "Z"][upIndex],
    geometry: { meshes: meshes.length, triangles, vertices, perMesh: meshes },
    skeleton: {
      models: models.length,
      bones: bones.length,
      meshNodes: meshes3d.length,
      bonesWithToe: toeLike,
      bonesWithFingers: fingerLike.length,
      fingerBones: fingerLike,
      hip,
      hipHeightRaw: hipPosition ? Math.round(hipPosition[upIndex] * 1000) / 1000 : null,
      hipHeightM: hipPosition ? Math.round(hipPosition[upIndex] * scale * 1000) / 1000 : null,
      hipPosition: hipPosition ? hipPosition.map((v) => Math.round(v * 1000) / 1000) : null,
      armDropDeg: armDrop,
      shoulderToHandDropM: (() => {
        const shoulder = upper ? byName.get(upper).position : null;
        const hand = byName.get("hand_l")?.position ?? null;
        if (!shoulder || !hand) return null;
        return Math.round((hand[upIndex] - shoulder[upIndex]) * scale * 1000) / 1000;
      })(),
      restPose: armDrop === null ? "unknown" : armDrop < 12 ? "T-pose" : armDrop > 30 ? "A-pose" : "half A-pose",
      names: boneNames
    },
    materials: materials.map((m) => clean(m.properties[1])),
    textures: {
      referenced: uniqueFiles.length,
      files: uniqueFiles,
      embeddedVideoCount: embedded,
      embedded: embedded > 0
    }
  };

  if (argv.includes("--json")) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return;
  }
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

main();
