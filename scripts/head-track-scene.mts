/**
 * Head tracking and body facing, against the real entity chain.
 *
 * Two questions, because they fail for the same reason:
 *   1. does the creature's BODY face the player (the imported-model facing fix), and
 *   2. does its HEAD end up pointing at the player, and by how many degrees is it off.
 *
 * Everything here is real code: the same pc.Entity hierarchy the model system builds (a creature
 * entity that the director rotates, a model node under it, a head at eye height under the model),
 * the real trackHead() from src/game/systems/HeadTracking.ts, the real HEAD_TRACK table. The imported
 * imported bodies are authored facing +Z and the rig's convention forward is the entity's -Z, so the
 * body's front is the model node's +Z and every facing here is read from that axis.
 *
 * The two trees worth measuring:
 *   landed        entity yaw = facing + 180,  model node local yaw = 180   (6f06c11: 180 at load, face() aims the entity's -Z)
 *   load180only   entity yaw = facing,        model node local yaw = 180   (the 180 without the face() flip)
 */
import * as pc from "playcanvas";
import { HEAD_TRACK, trackHead } from "../src/game/systems/HeadTracking";

const FRAME = 1 / 60;
const FRAMES = 240;
const DISTANCE = 5;
const FRONT = new pc.Vec3(0, 0, 1);
const scratch = new pc.Vec3();

function shortest(from: number, to: number): number {
  let d = (to - from) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

function wrap(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/** World bearing of an entity's front axis. No euler anywhere: that is the trap this probe exists to catch. */
function frontBearing(entity: pc.Entity): number {
  const f = entity.getWorldTransform().transformVector(FRONT, scratch);
  return wrap((Math.atan2(f.x, f.z) * 180) / Math.PI);
}

interface Tree {
  name: string;
  entityYaw: (facing: number) => number;
  nodeYaw: number;
}

const TREES: Tree[] = [
  { name: "landed", entityYaw: (f) => f + 180, nodeYaw: 180 },
  { name: "load180only", entityYaw: (f) => f, nodeYaw: 180 }
];

function build(entityYaw: number, nodeYaw: number) {
  const entity = new pc.Entity("creature");
  entity.setEulerAngles(0, entityYaw, 0);
  const model = new pc.Entity("model");
  model.setLocalEulerAngles(0, nodeYaw, 0);
  entity.addChild(model);
  const head = new pc.Entity("head");
  head.setLocalPosition(0, 1.6, 0);
  model.addChild(head);
  return { entity, model, head };
}

function headError(tree: Tree, facing: number, offset: number, track = HEAD_TRACK.stalker) {
  const { model, head } = build(tree.entityYaw(facing), tree.nodeYaw);
  const headWorld = head.getPosition().clone();
  const targetBearing = facing + offset;
  const rad = (targetBearing * Math.PI) / 180;
  const target = new pc.Vec3(
    headWorld.x + Math.sin(rad) * DISTANCE,
    headWorld.y,
    headWorld.z + Math.cos(rad) * DISTANCE
  );
  for (let i = 0; i < FRAMES; i += 1) {
    trackHead(head, model, headWorld, target, track, FRAME);
  }
  const reachable = Math.abs(offset) <= track.clampDegrees;
  const settled = reachable ? facing + offset : facing + Math.sign(offset) * track.clampDegrees;
  return { error: Math.abs(shortest(frontBearing(head), settled)), reachable };
}

console.log("BODY: world bearing of the model's front (+Z, the axis the bodies are authored facing) minus the creature's facing");
for (const tree of TREES) {
  const row = [0, 45, 90, 135, 180, 225, 270, 315].map((facing) => {
    const { model } = build(tree.entityYaw(facing), tree.nodeYaw);
    return shortest(frontBearing(model), facing).toFixed(0);
  });
  console.log(`  ${tree.name.padEnd(8)} ${row.join("  ")}`);
}

console.log("");
console.log("HEAD: worst error over 8 facings x 6 offsets, only where the neck can reach the target");
let worstAll = 0;
for (const tree of TREES) {
  let worst = 0;
  let worstCase = "";
  for (const facing of [0, 45, 90, 135, 180, 225, 270, 315]) {
    for (const offset of [40, -40, 90, -90, 150, -150]) {
      const { error, reachable } = headError(tree, facing, offset);
      if (!reachable) continue;
      if (error > worst) {
        worst = error;
        worstCase = `facing ${facing}, target ${offset}`;
      }
    }
  }
  if (tree.name === "landed") worstAll = worst;
  console.log(`  ${tree.name.padEnd(8)} worst ${worst.toFixed(1).padStart(6)} deg  ${worstCase}`);
}

console.log("");
if (worstAll > 1.5) {
  console.log("FAIL: in the landed tree, a head that can reach the target is more than 1.5 deg off");
  process.exit(1);
}
console.log("PASS: in the landed tree, every reachable head lands within 1.5 deg of the player");
