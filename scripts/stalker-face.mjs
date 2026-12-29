/**
 * Give the stalker's face its two sockets and its mouth line, without touching geometry.
 *
 *   node scripts/stalker-face.mjs --in public/models/stalker.glb --out /tmp/stalker-face.glb
 *
 * The file already carries the face as separate primitives: NF_Stalker_Eyes (200 triangles, both
 * eyeballs) and Human.lips.001 (170 triangles). Both were dressed as body parts - the eyes amber,
 * the lips on the body's texture atlas - which at three metres is a pale oval with nothing in it.
 * This replaces those two materials with flat, dark, unlit-ish ones and changes nothing else: the
 * triangle count, the geometry and every other material stay exactly as they were.
 *
 * Two dark points and a short dark line is the whole budget: at 873x393 a head is about ten pixels
 * across, so the sockets are what carries the face at knife range, and at fifteen metres they
 * dissolve back into a smudge. That is the read this creature wants.
 */
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const IN = arg("--in", "public/models/stalker.glb");
const OUT = arg("--out", "/tmp/stalker-face.glb");
const SOCKET = [0.035, 0.032, 0.030, 1];
const MOUTH = [0.055, 0.030, 0.028, 1];

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(IN);
const root = doc.getRoot();
const mesh = root.listMeshes().find((m) => m.getName() === "base.001");
if (!mesh) throw new Error("no base.001 mesh");

const named = (...names) => mesh.listPrimitives().find((p) => names.includes(p.getMaterial()?.getName()));
const eyes = named("NF_Stalker_Eyes", "NF_Stalker_EyePit");
const lips = named("Human.lips.001", "NF_Stalker_MouthLine");
if (!eyes) throw new Error("no eyes primitive");
if (!lips) throw new Error("no lips primitive");

const socketMat = doc.createMaterial("NF_Stalker_EyePit")
  .setBaseColorFactor(SOCKET).setRoughnessFactor(0.95).setMetallicFactor(0);
const mouthMat = doc.createMaterial("NF_Stalker_MouthLine")
  .setBaseColorFactor(MOUTH).setRoughnessFactor(0.95).setMetallicFactor(0);

const before = { eyes: eyes.getMaterial()?.getName(), lips: lips.getMaterial()?.getName() };
eyes.setMaterial(socketMat);
lips.setMaterial(mouthMat);

// The eyeballs are sunk behind the skin - their front is at z 0.155 and the face at that height is
// further forward - so a dark eyeball changes nothing on screen: it is a dark thing behind a pale
// lid. The sockets have to be the surface itself. Each eye's own vertices give its centre, and the
// skin triangles within SOCKET_RADIUS of a centre, facing forward, become the socket: two dark
// patches on the face, still no geometry added.
const SOCKET_RADIUS = Number(arg("--socket-radius", "0.015"));
const eyePos = eyes.getAttribute("POSITION").getArray();
const eyeIdx = eyes.getIndices();
const seen = new Set();
for (let i = 0; i < eyeIdx.getCount(); i += 1) seen.add(eyeIdx.getScalar(i));
const xs = [...seen].map((v) => eyePos[v * 3]).sort((a, b) => a - b);
let gapAt = 1, gap = -1;
for (let i = 1; i < xs.length; i += 1) { const g = xs[i] - xs[i - 1]; if (g > gap) { gap = g; gapAt = i; } }
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const centres = [xs.slice(0, gapAt), xs.slice(gapAt)].map((a) => mean(a));
let ys = 0;
for (const v of seen) ys += eyePos[v * 3 + 1];
const eyeY = ys / seen.size;

const headPrim = mesh.listPrimitives().find((p) => p.getMaterial()?.getName() === "NF_Stalker_HeadSkin");
if (!headPrim) throw new Error("no head primitive to carve sockets from");
const hp = headPrim.getAttribute("POSITION").getArray();
const hn = headPrim.getAttribute("NORMAL").getArray();
const hi = headPrim.getIndices();
const keep = [], carve = [];
let carved = 0;
for (let t = 0; t < hi.getCount() / 3; t += 1) {
  const a = hi.getScalar(t * 3), b = hi.getScalar(t * 3 + 1), c = hi.getScalar(t * 3 + 2);
  const cx = (hp[a * 3] + hp[b * 3] + hp[c * 3]) / 3;
  const cy = (hp[a * 3 + 1] + hp[b * 3 + 1] + hp[c * 3 + 1]) / 3;
  const cz = (hp[a * 3 + 2] + hp[b * 3 + 2] + hp[c * 3 + 2]) / 3;
  const nz = (hn[a * 3 + 2] + hn[b * 3 + 2] + hn[c * 3 + 2]) / 3;
  const inSocket = nz >= 0.25 && cz > 0.10 &&
    centres.some((ex) => Math.hypot(cx - ex, cy - eyeY) < SOCKET_RADIUS);
  if (inSocket) { carve.push(a, b, c); carved += 1; } else keep.push(a, b, c);
}
if (carved === 0) throw new Error("no head triangles fell inside the sockets");
const buf = root.listBuffers()[0];
const socketPrim = doc.createPrimitive();
for (const semantic of headPrim.listSemantics()) socketPrim.setAttribute(semantic, headPrim.getAttribute(semantic));
socketPrim.setIndices(doc.createAccessor().setType("SCALAR").setArray(new Uint32Array(carve)).setBuffer(buf));
socketPrim.setMaterial(socketMat);
mesh.addPrimitive(socketPrim);
headPrim.setIndices(doc.createAccessor().setType("SCALAR").setArray(new Uint32Array(keep)).setBuffer(buf));

await io.write(OUT, doc);
console.log(JSON.stringify({
  in: IN, out: OUT, replaced: before,
  eyes: { triangles: eyes.getIndices().getCount() / 3, colour: SOCKET },
  mouth: { triangles: lips.getIndices().getCount() / 3, colour: MOUTH },
  sockets: { triangles: carved, radius: SOCKET_RADIUS, centresX: centres, eyeY }
}, null, 1));
