/**
 * The six NIGHTFALL monsters, as data.
 *
 * One generator script (scripts/generate-monsters-glb.py) builds all six GLBs from
 * parameters; this table is the other half of that contract. Each entry carries the
 * silhouette budget, the locomotion signature, the voice and the minimal behaviour
 * loop that makes the creature present in the level.
 */

/**
 * Clip names for a replacement body, written down because it is the thing that gets lost between
 * runs. The MakeHuman bodies name their clips Idle, Shamble, Attack and Drag with no suffixes, and
 * they are matched by name through resolveClipName() in ./clipNames.ts, which compares case-
 * insensitively and by synonym family. So a roster entry asking for "Idle" finds "Idle", and one
 * asking for "Shamble" finds it in the move family.
 *
 * Per creature, when those bodies land: idleClip "Idle", moveClip "Shamble", huntClip "Shamble",
 * scareClip "Attack". Drag is unused - the game has no drag state.
 *
 * huntClip is the one that bites if it is missed. That set has no chase and no hunt clip, so a hunt
 * state still asking for "chase" resolves to nothing and falls back to idle, and a creature hunting
 * at 3.6 m/s slides along standing still. Point it at Shamble and let the state machine scale the
 * rate by speed, which is what clipSpeedReference is for.
 */

import { atSpeedScale } from "./MovementModel";
import { CRAWLER_CHUTE_SPAWN } from "../content/creaturePlacements";

/*
 * Every gait speed below is written as `atSpeedScale(<the value it was measured at>)`, and the
 * measured value is the speed the creature was tuned at when the survivor walked at 3.2 m/s.
 *
 * That is deliberate, not a leftover: the fairness numbers for all seven creatures - the seconds
 * between a cue and a catch, the margin on an escape, the distance a chase closes in - were
 * measured at 3.2, so the number that a measurement refers to has to stay visible in the table.
 * WALK_SPEED in MovementModel moves all of them together, and a change to it invalidates the
 * seconds in those measurements without touching the ratios: the creature lane has to re-measure
 * on the new scale rather than re-tune by hand.
 *
 * clipSpeedReference scales with patrolSpeed, so a creature's clip still plays at the same multiple
 * of its authored rate whatever the walk speed is, and footfallInterval - a time - does not scale.
 */
/**
 * The rate the clip for this motion was authored at: the clip's own measured number where the
 * roster carries one, and the creature's single reference otherwise.
 */
export const clipReferenceFor = (
  gait: MonsterGait,
  motion: "idle" | "move" | "hunt" | "scare",
): number => {
  const clip = motion === "hunt" ? gait.huntClip
    : motion === "move" ? gait.moveClip
      : motion === "scare" ? gait.scareClip
        : gait.idleClip;
  return gait.clipSpeeds?.[clip] ?? gait.clipSpeedReference;
};

export type MonsterId = "stalker" | "crawler" | "presence" | "nurse" | "patient" | "warden" | "zombie";

/**
 * How a creature closes on the player. The state machine is shared; this is what makes
 * the approach itself different, so a player can name the creature by the way it moves
 * before they ever see it.
 */
export type MonsterTrait = "skitter" | "gaze" | "patrol" | "relentless" | "interceptor" | "lure";

/**
 * Where a creature's feet actually touch, measured from the clip file rather than assumed from the
 * loop length: seconds from clip start where a foot is down, and the cycle those times were
 * measured over.
 */
export interface FootContacts {
  at: number[];
  cycle: number;
}

export interface MonsterGait {
  /** Metres per second while unaware / while hunting. */
  patrolSpeed: number;
  huntSpeed: number;
  /** Animation clip names, resolved by name and never by index. */
  idleClip: string;
  moveClip: string;
  huntClip: string;
  scareClip: string;
  /** Seconds per full cycle at the authored clip speed, used to sync stride to speed. */
  clipSpeedReference: number;
  /**
   * Metres of ground the clip itself covers per second, keyed by clip name - the rate the
   * animation was drawn at, measured from its own contact bones (feet for a walker, hands for
   * the crawler). ABSOLUTE, deliberately not wrapped in atSpeedScale: a clip's stride is a
   * property of the animation and does not change when the survivor's walk speed does.
   *
   * Playback is speed / reference, so a clip whose reference equals its authored speed plays at
   * exactly the rate that plants its contacts. A clip missing here falls back to
   * clipSpeedReference, which is the old single-number-per-creature behaviour.
   */
  clipSpeeds?: Record<string, number>;
  /** Sound of one cycle, in seconds, used by the voice scheduler. */
  footfallInterval: number;
  /**
   * Measured foot contacts per clip. Present only where someone measured the clip; absent means the
   * voice scheduler's interval is all there is, and it says so by staying a constant.
   */
  footContacts?: { move: FootContacts; hunt: FootContacts };
  /**
   * The rest of the walk, which is what a player actually reads.
   *
   * Speed alone does not make two creatures different: a crawler that walks at 2 m/s is a walking
   * creature that happens to be fast. These are the numbers that make one body move unlike another -
   * how fast it can turn, how quickly it gets going, and the shape of the body while it does.
   */
  /** Radians per second the body can turn. A thing that has to swing its whole mass round turns slowly. */
  turnRate: number;
  /** Metres per second squared. Low is a body that leans into its first step and cannot stop. */
  acceleration: number;
  /** Body roll in degrees at full stride: a crawl rocks side to side, a warden barely moves. */
  bodyRoll: number;
  /** Body pitch in degrees: positive tips the chest down, which is how a crawl reads as a crawl. */
  bodyPitch: number;
  /** Vertical bob in metres, and how many cycles per second at walking pace. */
  bob: number;
  bobRate: number;
  /** Sideways sway in metres. */
  sway: number;
}

export interface MonsterBehavior {
  /** Player must be this close before the creature becomes present at all. */
  awakenRadius: number;
  /** Distance at which it notices and turns to the player. */
  noticeRadius: number;
  /** Half-angle of the cone it can notice you in, degrees. 180 hears you from anywhere. */
  noticeCone: number;
  /** Distance at which it commits and closes in. */
  huntRadius: number;
  /** Distance at which the scare fires. */
  scareRadius: number;
  /** After a scare it backs off this far, then resumes waiting. */
  resetRadius: number;
}

export interface MonsterDefinition {
  id: MonsterId;
  name: string;
  /** What a player hears before they see it. */
  signature: string;
  /** One line for the docs and the report. */
  movement: string;
  /**
   * Where this creature sits on the chapter's intended path.
   *
   * The number is the index of the objective that first takes the player into the creature's room,
   * in ObjectiveSystem.ts's chain order, and each entry names that objective id beside it. The
   * preload queue follows this and not distance from the spawn point: nearest-first is the wrong
   * key, because the player does not visit the level in distance order. He beelines the objectives,
   * and the warden in the control room - the far end of the building - is in front of him while the
   * laundry at the near end is still untouched.
   *
   * Objective ids and not their wording: "key" and "substation" survive a rewrite of the chain's
   * prose, "the part where he finds the key" does not. Distance stays as the tie-break inside one
   * step, so two creatures on the same leg load the nearer one first.
   */
  pathOrder: number;
  modelUrl: string;
  /** Spawn point in level space; y is the floor. */
  /**
   * Where the creature starts. y is the floor it stands on: the undercroft is one storey down, so a
   * creature in a dropped room spawns at -3.2 and not at 0, or it stands in the air above its room.
   */
  spawn: { x: number; y?: number; z: number };
  /**
   * The room it belongs to. Outside this footprint it gives up and goes home, whatever its trait
   * says. This is the escape from a room-bound creature: a player who leaves the room is not
   * followed out of it, so even a thing that never stops hunting cannot corner him in a corridor.
   */
  territory?: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** Facing at spawn, degrees around Y. */
  yaw: number;
  /**
   * Uniform scale applied to the model as authored.
   *
   * The swap point for a replacement body is this plus `modelUrl`: drop the GLB in
   * public/models, point modelUrl at it, and leave every behaviour field alone.
   */
  scale: number;
  /** Optional: rescale the loaded model so its measured height is this many metres. */
  targetHeight?: number;
  /** Optional: yaw correction in degrees for a model whose forward axis differs from ours. */
  modelYawDeg?: number;
  /** Height of the eyes, used for line-of-sight and audio placement. */
  eyeHeight: number;
  /**
   * Size of the generated eye in the head bone's local space, as a diameter. Defaults to the blank-face
   * value. A creature whose model carries its own eyeballs sets this to the pupil it has to sit inside.
   */
  /** Multiplied with the atlas texture. The torch is bright; this keeps cloth off white. */
  tone: number;
  gait: MonsterGait;
  /** How it closes on the player. The stalker's approach belongs to StalkerAISystem. */
  trait: MonsterTrait;
  /**
   * The sense a creature uses instead of eyes, when it has one.
   *
   * "floor" is the crawler's: it hears through the surface it lies on, so walking is loud and
   * standing still is silent, and it does not look up. A floor reader has no cone and no line of
   * sight - a wall does not stop a footfall - and it loses a player who stops moving, which is the
   * whole reason the laundry floor is wet.
   *
   * The floor is not the only sense a floor reader has, and this roster was written as if it were.
   * The crawler also sees, short and only in light: about three metres, and nothing at all in the
   * dark. So standing still is not the defence by itself. Standing still in the dark is, because
   * then she is deaf to the room and blind to the beam at the same time; standing still in the
   * light is not, and a creature that could be beaten by one input in every room was a pause button
   * wearing a face. Two senses, each with its own counter, is what makes her a creature.
   */
  senses?: "floor";
  /** Threat line shown when the creature commits. */
  threatLine: string;
  /** Scare line shown when it reaches the player. */
  scareLine: string;
}

/**
 * The director's creatures, and only them.
 *
 * The behavior block used to sit on every definition, including the antagonist's, where nothing
 * read it: StalkerAISystem drives the stalker and its sight, hunt and scare distances are that
 * system's own constants. A number no code drives is worse than no number, because the next person
 * reads it as a fact - the stalker's entry carried noticeRadius 13 while the game hunted at 15, and
 * then at 10. Keeping the block on this type means a definition no director drives cannot carry one.
 */
export interface RoamingDefinition extends MonsterDefinition {
  behavior: MonsterBehavior;
}

/**
 * The antagonist is not one of the roaming creatures: it is driven by StalkerAISystem.
 * Its definition lives here so the same generator, loader and material path dress it, and
 * so it is available to anything else that wants the stalker's silhouette.
 */
export const STALKER: MonsterDefinition = {
    id: "stalker",
    name: "الوحش",
    signature: "wet bare feet, one dragging behind the other, over a sub-bass breath",
    movement: "long slow stride, shoulders high, head tilted as if listening",
    pathOrder: 3, // objective "gate"
    modelUrl: "/models/stalker.glb",
    spawn: { x: 0, z: -21.2 },
    yaw: 0,
    scale: 1,
    eyeHeight: 1.8,
    tone: 1.0,
    gait: {
      // Authored at 0.350 (Shamble) and 0.504 (Prowl) m/s, measured from the foot bones. A
      // reference equal to the authored speed plants his feet at playback 1.0x, so the speeds
      // below are those numbers written in the table's convention (1.45 / 3.2 = 0.453125).
      // 1.3x his authored clips at most (Shamble 0.350, Prowl 0.504): 0.453 and 0.657 m/s until
      // the gait lane authors clips for the pace he should actually move at.
      patrolSpeed: atSpeedScale(1.0),
      huntSpeed: atSpeedScale(1.45),
      idleClip: "Idle",
      moveClip: "Shamble",
      // He shambles when he is walking and creeps when he is coming: the prowl is the hunt clip, so
      // the change of gait is the tell that he has noticed you. Move stays his Shamble.
      huntClip: "Stalker_Prowl_Loop",
      scareClip: "Attack",
      clipSpeedReference: atSpeedScale(1.5),
      clipSpeeds: { Shamble: 0.350, Stalker_Prowl_Loop: 0.504 },
      footfallInterval: 1.15,
      // Measured from the clip files themselves - foot bone within 12 mm of its lowest point in the
      // cycle - not approximated to a loop length. Shamble (2.000 s): left down 0.417-1.042, right
      // 1.417-2.000. Prowl (2.667 s): right 0.250-0.500 and again at 0.750, left 1.583-1.750. The
      // drag-and-scuff belongs on those contacts; the 1.15 above is what the sound used to do.
      footContacts: {
        move: { at: [0.42, 1.42], cycle: 2.0 },
        hunt: { at: [0.25, 0.75, 1.583], cycle: 2.667 }
      },
      turnRate: atSpeedScale(2.1), acceleration: 6.0, bodyRoll: 3, bodyPitch: 4, bob: 0.025, bobRate: 1.7, sway: 0.02
    },
    // Unused by the director: StalkerAISystem drives the antagonist, and its sight, hunt and scare
    // distances are that system's constants. He carries no behavior block at all now - the entry
    // used to hold noticeRadius 13 while the game hunted at 15, which is a fact nobody drove.
    trait: "patrol",
    threatLine: "الوحش شافك، اجري!",
    scareLine: "وقف قصادي. سمعت نفسه."
};

/** The five creatures the director roams through the level. The stalker is not one. */
export const MONSTERS: RoamingDefinition[] = [
  {
    id: "crawler",
    name: "الزاحف",
    signature: "nails clicking on tile, then a wet body dragging itself forward",
    movement: "low crawl on long arms, legs dragging, spine ridge first in the beam",
    pathOrder: 4, // objective "fuse"
    modelUrl: "/models/crawler.glb",
    // -6.6 / -31 is clear but boxed in: measured 2.4 m of travel before an obstacle stopped
    // it, so the burst pattern never got room to read. -9.0 / -31 crosses the room
    // (6.12 m of travel east, 3.89 m north) and keeps it in the same space.
    // -9.0 / -31 stood inside a 1 x 0.5 x 2.1 m collider in the laundry - a body inside a collider
    // cannot move or see, which is why it was measured hunting and travelling 0.00 m. -4.0 / -30 is
    // the clearest point in the room at this creature's radius and body band: 2 m of clearance.
    // Clearance is not the only question, and it was the wrong one to answer alone: 1.2 m from the
    // door is inside the player's face. At that range the frame edge cuts the crawler at the chest
    // and a creature cut by the frame edge has no silhouette to read, so there is nothing to react
    // to - only something already on you. Measured: 21.8 mean, 21.4% below 15, a body at your feet.
    // ONE CELL, and it is the beat's cell. This used to be -7.0 / -30, chosen because the room
    // read him well from there (19.8 mean, 36.9% below 15). LAUNDRY_BEAT then started holding him
    // under the chute at the chute mouth, three and a half metres away, so the roster was naming a
    // cell he never stands in: a second placement nobody checked. The placement guard measures
    // both and gets different answers from each (3.3 m of clear line at the old cell, 2.6 m at the
    // chute), which is how a dead cell gets caught.
    //
    // The chute mouth is the set piece and the cell he is met in, so it is the one cell, imported
    // from creaturePlacements rather than copied - a literal here would drift again.
    //
    // SIGHT, recorded as a decision: from the chute his eye is 0.36 m above the undercroft floor
    // and the washing machines stand between him and the C-12 bed that triggers him - the guard
    // reads 0.45 m of clear line toward a trigger 2.7 m away. He is POSITION-triggered, not
    // sight-triggered. The room must not rely on him having noticed anything; the player is the
    // one who must be able to see him, and from the door he is visible under the chute.
    spawn: { x: CRAWLER_CHUTE_SPAWN.x, y: -3.2, z: CRAWLER_CHUTE_SPAWN.z },
    yaw: 0,
    scale: 1,
    eyeHeight: 0.42,
    tone: 1.2,
    gait: {
      // Crawler contacts are his HANDS, not his feet: measured 0.70 m/s crawling and 0.93
      // scuttling from hand travel. His feet move 1-4 cm a cycle, so a foot-based reference
      // made his hands slide backwards along the floor.
      patrolSpeed: atSpeedScale(1.545),
      huntSpeed: atSpeedScale(2.052),
      // "Idle" resolved to Idle_Human.rig.001, a man standing still, so a prone creature stood up
      // between bursts. He has no standing pose: his idle is his own crawl loop.
      // He crawls when he is unaware and scuttles when he is coming for you: the change of gait is
      // the tell that he has noticed. Named exactly, because he now carries two clips of his own and
      // the "prefer the creature's own clips" filter can no longer tell crawl from scuttle - "Drag"
      // resolved to the MakeHuman drag clip the moment Crawler_Scuttle_Loop arrived beside
      // Crawler_Crawl_Loop.
      idleClip: "Crawler_Crawl_Loop",
      moveClip: "Crawler_Crawl_Loop",
      huntClip: "Crawler_Scuttle_Loop",
      scareClip: "Attack",
      clipSpeedReference: atSpeedScale(0.9),
      clipSpeeds: { Crawler_Crawl_Loop: 0.70, Crawler_Scuttle_Loop: 0.93 },
      footfallInterval: 1.5,
      // Low and wrong: it drags, it rocks, and it tips its chest at the floor. Nothing about it walks.
      turnRate: atSpeedScale(3.4), acceleration: 9.0, bodyRoll: 14, bodyPitch: 24, bob: 0.01, bobRate: 2.6, sway: 0.06
    },
    trait: "skitter",
    // It reads the floor rather than the room: walking is loud, standing still is silent, and it
    // cannot see up. The laundry is the room it owns because the floor there is the loudest.
    //
    // The floor is not its only sense, and treating it as one made standing still a universal
    // defence: a player could stand four metres away with the torch on and be invisible, which is
    // a pause button rather than a creature. So it also SEES, short and only in light - about three
    // metres, and nothing at all in the dark. The rule a player can learn is the one worth having:
    // hold still AND kill the light, and she cannot find you; stand still in the light and she can.
    senses: "floor",
    behavior: { awakenRadius: 16, noticeRadius: 9, noticeCone: 180, huntRadius: 6.5, scareRadius: 1.3, resetRadius: 8 },
    threatLine: "في حاجة واطية جاية في الممر",
    scareLine: "زحف لحد رجليّا ووقف."
  },
  {
    id: "presence",
    name: "الحاضر",
    signature: "no footsteps at all, only a rising tone that beats against itself",
    movement: "glides, robe to the floor, arms hanging, never appears to take a step",
    pathOrder: 2, // objective "power"
    modelUrl: "/models/presence.glb",
    // The far end of the ward corridor, which is where its document puts it: the player comes out
    // of a ward, it is already there, and it is closer every time he looks away. It used to stand
    // inside a ward, where nobody crosses and nothing is behind you.
    spawn: { x: 0, z: -13.0 },
    // The corridor is the room it owns: it does not follow him into a ward, and a player who leaves
    // the corridor has left it behind. Both ends are lit, which is what makes the long walk back
    // with your eyes on it possible at all.
    territory: { minX: -1.9, maxX: 1.9, minZ: -14.5, maxZ: 14.5 },
    yaw: 180,
    scale: 1,
    eyeHeight: 2.1,
    tone: 1.35,
    gait: {
      // She glides: 9.5 cm/s walking, 1.7 cm/s on the glide, and no contact bones at all.
      // Deliberately slow - she is unescapable by speed and irrelevant by speed, and the threat
      // is that she is between the player and where they need to go, audible before visible.
      patrolSpeed: atSpeedScale(0.210),
      huntSpeed: atSpeedScale(0.038),
      idleClip: "Idle",
      // Her own walk, not the inherited Shamble: she patrols the north corridor now, and a route
      // walked on a clip that was never meant for it is a figure skating down a ward.
      moveClip: "Presence_Walk_Loop",
      huntClip: "Presence_Glide_Loop",
      scareClip: "Attack",
      clipSpeedReference: atSpeedScale(0.8),
      clipSpeeds: { Presence_Walk_Loop: 0.095, Presence_Glide_Loop: 0.017 },
      footfallInterval: 2.6,
      // It does not walk at all: no bob, no sway, and it turns as if it were being aimed.
      turnRate: atSpeedScale(1.1), acceleration: 2.2, bodyRoll: 0, bodyPitch: 2, bob: 0, bobRate: 0.4, sway: 0
    },
    // There is no warning lead here to measure, and that is the design rather than a gap. It closes
    // only while nobody is looking at it, so it is already standing behind him before anything can
    // be heard - its whole voice sits between 196 and 780 Hz, where a phone speaker gives back
    // almost nothing. The cue is his own turn: the scare fires on the frame he looks at it. Every
    // other creature in this roster is measured from the first thing a player can perceive to the
    // moment it can reach him; this one is measured from the turn, because the turn is the cue.
    trait: "gaze",
    behavior: { awakenRadius: 14, noticeRadius: 11, noticeCone: 180, huntRadius: 8, scareRadius: 1.8, resetRadius: 9 },
    threatLine: "الهوا اتغيّر",
    scareLine: "كان في الأوضة أصلًا."
  },
  {
    id: "nurse",
    name: "الممرضة",
    signature: "two heel clicks, a pause that lasts too long, two more",
    movement: "upright and starched, a step-hitch-step with a dead stop in the middle",
    pathOrder: 1, // objective "key"
    modelUrl: "/models/nurse.glb",
    // 5.0 / 1.5 stood INSIDE the nurses' station: the counter behind it is a box spanning
    // x 3.90..6.50, y 0.00..1.80, z 1.67..2.13, and a 0.34 m body at z 1.5 is inside its skin. The
    // flood fill never left her body, which is why the fairness run found no reachable cell from her
    // at any distance - the first creature the player meets in that ward could not move or see.
    // 5.0 / 2.50 is the first free cell south of the counter on the integration lane's upright
    // cylinder test against the same 192 colliders the controller resolves against.
    spawn: { x: 5.0, z: 2.5 },
    // The ward she works in, and not one metre of the corridor beyond its door. When her round
    // starts (the C-12 relight, in Game.ts) she walks it for the rest of the run; if she hunts him
    // she gives up at the threshold, so the ward is hers and the corridor stays his.
    territory: { minX: 1.6, maxX: 8.8, minZ: -5.0, maxZ: 5.0 },
    yaw: 180,
    scale: 1,
    eyeHeight: 1.65,
    tone: 1.05,
    gait: {
      // Authored 0.676 (Shuffle) and 0.781 (Limp) - she speeds up when she hunts, as every
      // walking creature should. Before this, her clip reference was 0.385, so her feet
      // outran her body by 2x and she moon-walked.
      patrolSpeed: atSpeedScale(1.492),
      huntSpeed: atSpeedScale(1.724),
      idleClip: "Idle",
      // She shuffles her round and limps when she is coming.
      moveClip: "Nurse_Shuffle_Loop",
      huntClip: "Nurse_Limp_Loop",
      scareClip: "Attack",
      clipSpeedReference: atSpeedScale(0.85),
      clipSpeeds: { Nurse_Shuffle_Loop: 0.676, Nurse_Limp_Loop: 0.781 },
      footfallInterval: 1.6,
      turnRate: atSpeedScale(2.6), acceleration: 5.0, bodyRoll: 5, bodyPitch: 3, bob: 0.02, bobRate: 2.0, sway: 0.03
    },
    trait: "patrol",
    behavior: { awakenRadius: 15, noticeRadius: 10, noticeCone: 70, huntRadius: 7, scareRadius: 1.5, resetRadius: 8 },
    threatLine: "سمعت كعبين في العنبر.",
    scareLine: "بصتلي ووقفت. الكعب فضل بيرن."
  },
  // MEASURED 30 Dec: the patient drew 0.87 m on the silhouette instrument at 3 m against the
  // stalker's 1.53 m; at scale 1.5 he draws 1.53 m, the stalker's own height. Collision radius and
  // the laundry spawn cell are unchecked at this size.
  {
    id: "patient",
    name: "المريض",
    signature: "a shuffle with one foot dragging, and a moan that falls in pitch",
    movement: "hunched shamble, uneven four-beat, head lolling to one side",
    pathOrder: 2, // objective "power"
    modelUrl: "/models/patient.glb",
    // Bed 2 in ward C, where his chart is (-6.9, -8.6). He used to stand in the ward at the other
    // end of the corridor, nineteen metres from the bed the documents put him in, so the chart
    // could not be what wakes him.
    // The far end of the same ward, five metres from bed 2: he stands up across the room, not in
    // the player's face, and the chart is what brings him up rather than proximity.
    spawn: { x: -6.4, z: -14.0 },
    yaw: 250,
    scale: 1.5,
    eyeHeight: 1.6,
    tone: 1.3,
    gait: {
      // Authored 0.170 (Shuffle) and 0.237 (Limp). He is slow on purpose: a body that has not
      // walked in weeks. Nothing may depend on him catching the player at speed - his beat is a
      // scare in a room, not a chase.
      patrolSpeed: atSpeedScale(0.375),
      huntSpeed: atSpeedScale(0.523),
      idleClip: "Idle",
      // She shuffles her ward and limps when she comes for you - the limp is the tell, and at
      // 480x270 it is carried by the knee and the pelvis rather than by the whole body.
      moveClip: "Patient_Shuffle_Loop",
      huntClip: "Patient_Limp_Loop",
      scareClip: "Attack",
      clipSpeedReference: atSpeedScale(0.6),
      clipSpeeds: { Patient_Shuffle_Loop: 0.170, Patient_Limp_Loop: 0.237 },
      footfallInterval: 1.9,
      turnRate: atSpeedScale(1.8), acceleration: 3.0, bodyRoll: 8, bodyPitch: 8, bob: 0.02, bobRate: 1.3, sway: 0.05
    },
    trait: "relentless",
    // awakenRadius 0: distance never wakes him. The chart on bed 2 does, and nothing else, so a
    // player who walks through ward C without reading it meets a room with a bed in it.
    behavior: { awakenRadius: 0, noticeRadius: 8, noticeCone: 180, huntRadius: 6, scareRadius: 1.4, resetRadius: 7 },
    threatLine: "في مريض خرج من سريره",
    scareLine: "كان مستني حد يعدي."
  },
  {
    id: "warden",
    name: "الغفير",
    signature: "a sub-bass thud, chain drag, and a horn that is not a voice",
    movement: "too upright and too wide, a heavy plant on every step, shoulders rolling",
    pathOrder: 5, // objective "substation"
    modelUrl: "/models/warden.glb",
    // 9.1 / -45 sat inside a collider: measured 0 m of movement in all four directions.
    // 7.0 / -45 is the nearest clear point in the same room, measured at 2.98 m of travel.
    // 7.0 / -45.0 stood 1.56 m inside the control-room door pose (5.80, -46.00): the player entered
    // and was already inside him, a grey capsule filling the frame with nothing to act on. 4.6 m in
    // and 0.8 m off the door axis, clear of the desk (ends z -44.8) and the switchgear (starts -46.9).
    spawn: { x: 10.4, y: -3.2, z: -45.2 },
    yaw: 180,
    scale: 1,
    eyeHeight: 2.5,
    tone: 1.7,
    gait: {
      // Authored 1.104 (Stride) and 1.559 (Limp). He was the only creature in the roster whose
      // hunt gait was slower than his patrol gait, which is backwards: the two clip assignments
      // were the wrong way round and are swapped here, so he patrols slower and closes faster.
      // Consequence: at 1.104 he no longer outpaces the survivor's 1.45 walk while merely
      // patrolling, and at 1.559 he is the fastest thing in the game once he has seen you.
      patrolSpeed: atSpeedScale(2.437),
      huntSpeed: atSpeedScale(3.441),
      idleClip: "Idle",
      // He limps on his round and strides when he hunts: he stops pretending he is damaged.
      moveClip: "Warden_Stride_Loop",
      huntClip: "Warden_Limp_Loop",
      scareClip: "Attack",
      clipSpeedReference: atSpeedScale(1.2),
      clipSpeeds: { Warden_Stride_Loop: 1.104, Warden_Limp_Loop: 1.559 },
      footfallInterval: 1.35,
      // It does not need to hurry: it barely accelerates, it turns like a door, and it does not rock.
      turnRate: atSpeedScale(0.75), acceleration: 1.1, bodyRoll: 2, bodyPitch: 1, bob: 0.035, bobRate: 0.9, sway: 0.015
    },
    // Drawn to the loudest thing in the room, which is the torch. "interceptor" made him guess
    // where the player was going, which is a different creature: this one does not guess, it walks
    // at the light, and it does not lose interest while it can see one.
    trait: "lure",
    behavior: { awakenRadius: 20, noticeRadius: 14, noticeCone: 110, huntRadius: 10, scareRadius: 2.0, resetRadius: 12 },
    threatLine: "الغفير سمعك.",
    scareLine: "وقف، والأرض لسه بترن."
  },
  {
    id: "zombie",
    name: "الصاحي",
    signature: "a wet cough that starts before the body does, then a bare heel on concrete",
    movement: "it gets up in stages, and every stage is a decision it has to make again",
    pathOrder: 4, // objective "fuse"
    modelUrl: "/models/zombie_gait-64f1a53a.glb",
    // The garage, between the columns and the car. It used to stand in the undercroft corridor,
    // which made it a second thing on the walked route with nothing to explain it. The room it
    // belongs to is the one the incident report describes, the undercroft is one storey down so
    // it spawns at -3.2, and the way out is the open shutter the player walked in through.
    // Out of the ramp's footprint, which is solid from the floor up: he stood inside it, and a body
    // inside a collider cannot move or see anything.
    //
    // -11.5 / -21.0 was clear floor but it was the wrong clear floor: from the garage door at
    // (-2.80,-24.9) the sight line to it crosses the car body's footprint (x -10.6..-6.4,
    // z -23.46..-21.74) at x -8.5, and the car's cabin spans y -2.08..-1.48, which is above the
    // player's eye at -1.6. So the garage's monster was completely hidden at his own spawn in both
    // torch states, in a chase room, with no warning of any kind.
    // -9.0 / -23.9 is on the car's south side: the same sight line stays south of z -23.46 the whole
    // way, so he is visible from the door with the car behind him, and he is still 0.44 m clear of
    // the car's collider and 6.3 m from the door.
    spawn: { x: -9.0, y: -3.2, z: -23.9 },
    territory: { minX: -14.1, maxX: -2.1, minZ: -27.0, maxZ: -18.0 },
    yaw: 90,
    scale: 1,
    eyeHeight: 1.7,
    tone: 1.4,
    // The asset names its clips itself: idle1, walk, run, atack1. The misspelling is kept on
    // purpose - a renamed clip is a clip that does not play. death1, death2 and gethit exist in
    // the file and are deliberately unmapped: the game has no death or hit state for a creature.
    gait: {
      // Authored 0.407 (walk) and 0.764 (run), the closest to honest in the roster already.
      patrolSpeed: atSpeedScale(0.898),
      huntSpeed: atSpeedScale(1.686),
      idleClip: "idle1",
      moveClip: "walk",
      huntClip: "run",
      scareClip: "atack1",
      clipSpeedReference: atSpeedScale(1.0),
      clipSpeeds: { walk: 0.407, run: 0.764 },
      // His walk clip is 2.467 s at authored speed and he plays it at 0.8x, so one cycle in
      // play is 3.083 s. Counted off the rig by forward kinematics, each foot reaches its
      // lowest point exactly once in that cycle: it is a two-step walk, not a single step, so
      // one sound per step is 1.542 s, and the ground it covers between them shrinks with the walk
      // speed (1.23 m at his 0.8 baseline, 0.56 m at 1.45) while the time stays put, which is what
      // keeps it a shamble a player can track by ear at any setting. The old 1.1 s was set once and never checked: it
      // fired 2.8 times per cycle. He is the only creature whose clipSpeedReference is not his
      // patrolSpeed, which is how the gap appeared.
      footfallInterval: 1.542,
      turnRate: atSpeedScale(1.5), acceleration: 2.4, bodyRoll: 7, bodyPitch: 6, bob: 0.03, bobRate: 1.2, sway: 0.04
    },
    trait: "relentless",
    // awakenRadius 0: distance never wakes him. The shutter moving in the garage does (Game.ts,
    // wakeFighter), which is what the incident report describes and what makes the room a trade
    // rather than a corridor with a body parked in it.
    behavior: { awakenRadius: 0, noticeRadius: 11, noticeCone: 140, huntRadius: 8, scareRadius: 1.9, resetRadius: 10 },
    threatLine: "سمعت الزعيق. وهو لسه بيقوم.",
    scareLine: "كان بيتنفس من الأول."
  }
];

export const MONSTER_BY_ID: Record<MonsterId, RoamingDefinition> = MONSTERS.reduce(
  (acc, monster) => { acc[monster.id] = monster; return acc; },
  {} as Record<MonsterId, RoamingDefinition>
);
