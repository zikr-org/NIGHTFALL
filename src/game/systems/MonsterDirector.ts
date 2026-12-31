import * as pc from "playcanvas";
import { resolveMovement, raycastBoxes, type BoxCollider } from "./Collision";
import { MONSTERS, clipReferenceFor, type MonsterId, type RoamingDefinition } from "./MonsterRoster";
import { MonsterModelSystem, type MonsterMotion } from "./MonsterModelSystem";
import { MonsterVoices, type VoiceState } from "./MonsterVoices";
import { AudioEngine } from "./AudioEngine";
import { atSpeedScale } from "./MovementModel";
import { MONSTER_LINE_IDS, type VoicePlayer } from "./VoicePlayer";

/**
 * "seek" is the beat's arrival, not a sense.
 *
 * A creature that has just been let out of a hold knows where the player is because it heard him a
 * metre away, not because it can see him: measured in a run, the crawler released under the laundry
 * chute woke, stayed in "present" and moved 0.00 m in twenty seconds at 4.97 m - correct for a
 * creature that has to see you, and the exact opposite of what the beat is paying for. Seek closes
 * on the player regardless of line of sight for a few seconds, then hands back to the machine.
 */
export type DirectorState = "asleep" | "present" | "seek" | "notice" | "hunt" | "scare" | "retreat";

interface MonsterRuntime {
  definition: RoamingDefinition;
  entity: pc.Entity;
  state: DirectorState;
  timer: number;
  speed: number;
  lastCueAt: number;
  /** Capture-only: hold the creature still so a screenshot can be framed. */
  frozen: MonsterMotion | null;
  /** Seconds spent in the current state, for the trait-specific approach cycles. */
  phase: number;
  /**
   * A written round: waypoints on the floor this creature walks on its own, whether or not the
   * player is anywhere near. This is how a set-piece makes a room belong to something instead of
   * standing a body in it - the nurse walks her round through the ward she works in.
   */
  route: Array<{ x: number; z: number }>;
  routeIndex: number;
  routeLoop: boolean;
  /**
   * Half the widest horizontal extent this creature's own body draws, measured once from its loaded
   * mesh bounds. Used only by the reservation below: two creatures keep their two footprints apart
   * rather than a round number of metres.
   */
  footprint: number | null;
}

export interface RouteOptions {
  /** Start again at the first waypoint when the last one is reached. */
  loop?: boolean;
}

export interface MonsterStatus {
  id: MonsterId;
  name: string;
  state: DirectorState;
  distance: number;
  modelLoaded: boolean;
}

/**
 * A minimal, honest behaviour loop for every creature: it is present in its zone,
 * it notices the player, it closes in, and it scares. The full AI for six creatures
 * is not claimed here; this is the loop that makes each one playable in the level.
 *
 * Each creature is leashed to its zone, so the corridors do not turn into a pile-up.
 */
export class MonsterDirector {
  private readonly runtime: MonsterRuntime[] = [];
  /**
   * Creatures a scripted beat is holding down.
   *
   * The awaken check is distance and a loaded model, and that is right for a room a player walks
   * into. It is wrong for a beat that needs the room to be empty first: the laundry is 6.8 m deep
   * and the crawler's awaken radius is 16 m, so it was awake and hunting before the player's foot
   * was over the threshold, and chapter 4's set-piece had nothing left to reveal. A held creature
   * stays asleep whatever the distance until the beat releases it.
   */
  private readonly held = new Set<MonsterId>();
  /** Creatures whose footprint table entry has been checked against their loaded body. */
  private readonly footprintChecked = new Set<MonsterId>();
  /** Frames spent waiting for each creature to reach its rest pose before the check runs. */
  private readonly footprintAttempts = new Map<MonsterId, number>();
  private readonly models: MonsterModelSystem;
  private preloadOrder: string[] | null = null;
  /** When the first parse was kicked off, and when each creature's parse started. */
  private preloadStartedAt: number | null = null;
  private readonly preloadQueuedAt = new Map<string, number>();
  private readonly preloadLanded = new Set<string>();
  /** Every creature whose parse has been started, in the order it was picked. */
  private readonly preloadStarted = new Set<string>();
  /** The parses currently in flight. See ROSTER_PARALLEL for why it is not one. */
  private readonly preloadInFlight = new Set<string>();
  /**
   * How many roster parses may be in flight at once.
   *
   * One was the rule, and the reason was memory: the queue exists so nine GLB parses do not all
   * land in the scene at startup. That reason still holds at nine. It does not hold at the six
   * this game ships, and the cost of one is not memory but the whole opening: measured on the box,
   * the first parse started at boot and took 37.2 s because it ran alongside the level's prop bake
   * (131k triangles, 29 baked GLBs), and the parses that ran after the bake took 2.2-6.3 s each.
   * A single in-flight parse cannot fill the bake's waiting gaps, so the queue's tail - and with
   * the roster gate, the player's wait - is set by the slowest thing in the pipeline.
   *
   * A bound rather than a measured optimum: the six models together are 150k triangles and their
   * textures are 384-768 px, so a few of them decode in a fraction of what the level itself holds,
   * and the bound keeps a ninth model (the failure path this queue was written for) from arriving
   * all at once.
   *
   * It was three. It is two from 29 Dec: three parses in flight at once is the one thing in this
   * build nobody has watched on his phone, and the third slot buys little of the queue's tail
   * while costing the most memory at the moment the level itself is still being built.
   */
  private static readonly ROSTER_PARALLEL = 2;
  /** When the player first stepped into each creature's room, ms after page load. */
  private readonly arrivalAt = new Map<string, number>();

  /**
   * Apply every creature's posture offsets. Called from the prerender hook, not from update():
   * the animation component updates after this system's update, so a bone written there is
   * overwritten before the frame renders. Measured: the presence's Spine2 read identically with
   * the table on and off until this moved to prerender.
   */
  applyPosture(): void {
    this.models.applyPosture();
  }

  readonly voices: MonsterVoices;
  private elapsed = 0;
  private readonly leash = 9;
  /** How far off its spawn floor a creature can be before retreat stops making sense. */
  private readonly storeyTolerance = 1;
  private readonly playerVelocity = new pc.Vec3();
  private readonly lastPlayerPosition = new pc.Vec3();
  /**
   * Voices owned outside the roaming cast: the AI-driven Stalker, which is not one of the
   * six the director spawns. The game fills this in every frame so the creature the player
   * actually meets has a stride, a drag and a breath like the rest.
   */
  readonly extraVoices: VoiceState[] = [];

  /**
   * Where a light is being carried. A creature whose trait is "lure" does not hunt a player it
   * cannot perceive: it walks to the light, because the light is the loudest thing it can see.
   * Set while a torch is lit; when the torch goes out it stays where it was, so the thing comes to
   * the place the player was standing when he put it out - which is the whole cost of going dark.
   */
  private lure: pc.Vec3 | null = null;

  /**
   * Whether the player is carrying light right now.
   *
   * The crawler's second sense needs it: a thing that lives on the floor still has eyes, and what
   * they can see depends on whether the player is a lamp in a dark room. This is set from the torch
   * every frame rather than inferred from `lure`, because `lure` deliberately stays where the light
   * was after it goes out (that is the warden's whole mechanic) and would report a dark player as
   * lit.
   */
  private playerLit = false;

  setPlayerLit(lit: boolean): void {
    this.playerLit = lit;
  }

  /** The last line each creature said, so it does not repeat itself twice in a row. */
  private readonly lastLine = new Map<string, string>();

  constructor(
    app: pc.Application,
    private readonly player: pc.Entity,
    private readonly camera: pc.Entity,
    private readonly colliders: BoxCollider[],
    engine: AudioEngine,
    private readonly voice: VoicePlayer
  ) {
    this.voices = new MonsterVoices(engine);
    this.models = new MonsterModelSystem(app, MONSTERS);
    const entities = this.models.createEntities(true);
    for (const definition of MONSTERS) {
      const entity = entities.get(definition.id);
      if (!entity) continue;
      this.runtime.push({ definition, entity, state: "asleep", timer: 0, speed: 0, lastCueAt: 0, frozen: null, phase: 0, route: [], routeIndex: 0, routeLoop: false, footprint: null });
    }
  }

  /**
   * True when every creature in the roster is either in the scene or has failed to parse.
   *
   * This is the load gate the game waits on before it hands the player control. A creature's
   * presence is decided by its parse - the stand-in is built hidden and a creature cannot awaken
   * without a model - so "the room is ready" and "the roster is parsed" are the same question. The
   * measured fault this answers: on the box, the nurse's model landed 37.3 s after the player
   * entered her room, and the four creatures behind her in the queue landed 3.0-6.6 s after the
   * player entered theirs. A room entered inside that window is a room with nothing in it, and the
   * creature then appears at its anchor while the player is already looking.
   */
  get rosterReady(): boolean {
    return this.runtime.every((entry) =>
      this.models.isModelLoaded(entry.definition.id) || this.models.hasFailed(entry.definition.id));
  }

  /**
   * Run the parse queue without running the game.
   *
   * The queue is advanced from update(), which is inside the simulation - so a game that waits for
   * the roster before its first simulated step would wait forever. This is the one call the game
   * makes while it is still loading, and it is the same preload() the loop calls, so the queue
   * order, the preemption and the logging are unchanged.
   */
  pumpLoads(): void {
    this.preload();
  }

  /** Exposed for the capture harness and for main's wiring. */
  get status(): MonsterStatus[] {
    return this.runtime.map((entry) => ({
      id: entry.definition.id,
      name: entry.definition.name,
      state: entry.state,
      distance: entry.entity.getPosition().distance(this.player.getPosition()),
      modelLoaded: this.models.isModelLoaded(entry.definition.id)
    }));
  }

  entityFor(id: MonsterId): pc.Entity | undefined {
    return this.runtime.find((entry) => entry.definition.id === id)?.entity;
  }

  /** Hold a creature in place, facing the player, for a framed capture. */
  freeze(id: MonsterId, motion: MonsterMotion = "move"): void {
    const entry = this.runtime.find((item) => item.definition.id === id);
    if (!entry) return;
    entry.frozen = motion;
    entry.state = "present";
  }

  unfreeze(id: MonsterId): void {
    const entry = this.runtime.find((item) => item.definition.id === id);
    if (entry) entry.frozen = null;
  }

  /**
   * Give a creature a round to walk: waypoints on its own floor, in order, at its patrol speed.
   *
   * A scripted beat can then be "she works here now" rather than "she is standing here", and the
   * player can learn the round and use it. The creature still notices and hunts on the way - the
   * route is where it goes when nothing else is happening, not a state that makes it blind.
   */
  route(id: MonsterId, waypoints: Array<{ x: number; z: number }>, options: RouteOptions = {}): void {
    const entry = this.runtime.find((item) => item.definition.id === id);
    if (!entry || waypoints.length === 0) return;
    entry.route = waypoints.map((point) => ({ x: point.x, z: point.z }));
    entry.routeIndex = 0;
    entry.routeLoop = options.loop ?? false;
    if (entry.state === "asleep") this.enter(entry, "present");
  }

  /**
   * Wake a creature where it stands, as the world would: it was there, and now it is up.
   *
   * Not `force`, which exists for capture harnesses and skips the cue. This one goes through the
   * same door as the distance wake, so the creature's own sound starts with it - which is the
   * whole fairness of a rise the player never saw.
   */
  wake(id: MonsterId): void {
    const entry = this.runtime.find((item) => item.definition.id === id);
    if (!entry || entry.state !== "asleep") return;
    this.enter(entry, "present");
    this.voices.cue(id, "calm");
  }

  /** Hold a creature asleep regardless of distance, for a beat that needs the room empty first. */
  hold(id: MonsterId): void {
    this.held.add(id);
  }

  /** Let a held creature behave normally again. A beat releases it when it is ready to be seen. */
  release(id: MonsterId, seekSeconds = 0): void {
    this.held.delete(id);
    if (seekSeconds <= 0) return;
    const entry = this.runtime.find((item) => item.definition.id === id);
    if (!entry) return;
    this.enter(entry, "seek");
    entry.timer = seekSeconds;
  }

  /** True while a beat is holding this creature down. */
  isHeld(id: MonsterId): boolean {
    return this.held.has(id);
  }

  /** Point a light-seeking creature at a light. Null clears it. */
  setLure(position: pc.Vec3 | null): void {
    this.lure = position ? position.clone() : null;
  }

  /** Stop a round where it is. The creature stays and keeps its other behaviour. */
  clearRoute(id: MonsterId): void {
    const entry = this.runtime.find((item) => item.definition.id === id);
    if (!entry) return;
    entry.route = [];
    entry.routeIndex = 0;
  }

  /** Force a state for a capture or a scripted beat; gameplay never calls this. */
  force(id: MonsterId, state: DirectorState): void {
    const entry = this.runtime.find((item) => item.definition.id === id);
    if (!entry) return;
    this.enter(entry, state);
  }

  /** Where the tracked heads look. The presence and the stalker turn their head; nothing else moves. */
  /**
   * A sound the player made, at a place and with a reach.
   *
   * The director's senses are distance, sight and the player's own footfall, so a door slammed
   * across a room is nothing to it until this is called. Creatures within the radius go to notice,
   * which is the state the machine already has: they turn, they hunt, and a territory still stops
   * them at its own line. Deliberately not an investigate-the-point behaviour - there is no such
   * state, and inventing one for one verb would be a bigger change than the verb needs.
   */
  hearNoise(position: pc.Vec3, radius: number): void {
    for (const entry of this.runtime) {
      if (entry.frozen) continue;
      if (entry.state === "scare" || entry.state === "hunt" || entry.state === "notice") continue;
      if (entry.entity.getPosition().distance(position) > radius) continue;
      this.enter(entry, "notice");
      this.dispatch("nightfall:monster-notice", entry.definition, entry.definition.threatLine);
      this.voices.cue(entry.definition.id, "notice");
    }
  }

  setLookTarget(target: pc.Vec3 | null): void {
    this.models.setLookTarget(target);
  }

  /**
   * Load the creatures the player is close to, and leave the rest as their stand-ins.
   * Nine GLB parses at startup cost most of a minute on a phone; a creature the player is a
   * corridor away from does not need its mesh until they are near it.
   */
  /**
   * Preload the whole roster in the background, in chapter path order, one parse at a time.
   *
   * The level is smaller than the 26 m radius loadNearby uses, so "load what is near" was almost
   * always "load what is near right now": a player walked into a room and watched a grey capsule
   * until the parse landed - 9.6 s for the patient and 26 s for the stalker on the box this was
   * measured on. A bigger radius does not help when the level is smaller than the radius; the work
   * has to start earlier instead.
   *
   * It does not delay the opening. The player starts exactly as before and this runs from update(),
   * which only fires once the level is live. One parse is in flight at a time, so the cost is a
   * handful of hitches spread across the first minute rather than a minute of nothing.
   */
  private preload(): void {
    this.reportLanded();
    if (!this.models.deferredCount) return;
    if (!this.preloadOrder) {
      const player = this.player.getPosition();
      // Path order first, distance second. The queue is the chapter's intended route, not the
      // straight line from where the player happens to be standing: he walks the objectives, so a
      // creature on the far end of that route has to be ready before one he will not pass for
      // another few minutes. Two creatures on the same leg still load the nearer one first.
      this.preloadOrder = this.runtime
        .map((entry) => {
          const p = entry.entity.getPosition();
          return {
            id: entry.definition.id,
            order: entry.definition.pathOrder,
            d: Math.hypot(p.x - player.x, p.z - player.z),
          };
        })
        .sort((a, b) => a.order - b.order || a.d - b.d)
        .map((item) => item.id);
      console.info(`[preload] queue ${this.preloadOrder.join(" -> ")}`);
    }
    if (this.preloadStartedAt === null) this.preloadStartedAt = performance.now();
    // Exactly one owner of the parse decision: loadNearby() no longer starts parses on its own.
    // Two callers meant a player walking into a room could put a second parse in flight beside the
    // queue's. The queue now runs a bounded number of its own parses at once instead (see
    // ROSTER_PARALLEL), which is the same single owner with more of the pipeline's gaps used.
    for (const id of [...this.preloadInFlight]) {
      if (this.models.isModelLoaded(id) || this.models.hasFailed(id)) this.preloadInFlight.delete(id);
    }
    while (this.preloadInFlight.size < MonsterDirector.ROSTER_PARALLEL) {
      const next = this.nextToLoad();
      if (!next) break;
      this.preloadQueuedAt.set(next, performance.now());
      this.preloadStarted.add(next);
      this.preloadInFlight.add(next);
      this.models.ensureLoaded(next);
    }
    this.reportLanded();
  }

  /**
   * Which creature parses next.
   *
   * Route order is the default, but it is a default and not a rule: the player can walk anywhere
   * at any time, and if he walks into the garage while the patient is still parsing, the zombie is
   * what he is about to meet, so the zombie is what goes next. The pick is the nearest creature
   * that is either standing in the room the player is in or inside the same 26 m radius the old
   * proximity load used; the route's next creature is the fallback when nothing is near.
   *
   * This is a priority change, not a concurrency change: still one parse in flight.
   */
  private nextToLoad(): string | null {
    const order = this.preloadOrder;
    if (!order) return null;
    const player = this.player.getPosition();
    let nearest: { id: string; d: number } | null = null;
    for (const entry of this.runtime) {
      const id = entry.definition.id;
      if (this.preloadStarted.has(id)) continue;
      const position = entry.entity.getPosition();
      const d = Math.hypot(position.x - player.x, position.z - player.z);
      const territory = entry.definition.territory;
      const inRoom = !!territory
        && player.x >= territory.minX && player.x <= territory.maxX
        && player.z >= territory.minZ && player.z <= territory.maxZ;
      if (!inRoom && d >= 26) continue;
      if (!nearest || d < nearest.d) nearest = { id, d };
    }
    if (nearest) {
      console.info(`[preload] pick ${nearest.id}: ${Math.round(nearest.d)} m from the player, ahead of the route`);
      return nearest.id;
    }
    for (const id of order) {
      if (this.preloadStarted.has(id)) continue;
      console.info(`[preload] pick ${id}: route order, nothing unloaded within 26 m of the player`);
      return id;
    }
    return null;
  }

  /**
   * Log when each creature's model is in, and when the last one lands.
   *
   * This is the measurement the phone has to produce, not this box: a software renderer's frame
   * times say nothing about his device, but "elapsed from the first parse to all six ready" is a
   * number the build can print on his hardware. Both anchors are logged - from its own parse
   * starting, and from the first parse starting - and `performance.now()` is milliseconds since
   * page load, so the final line can be compared against a boot timeline without guessing.
   *
   * A creature that failed to parse counts as landed: the queue must not wait on it, and a failure
   * that is silently missing from the total would make the total a lie.
   */
  private reportLanded(): void {
    const order = this.preloadOrder;
    if (!order || this.preloadStartedAt === null) return;
    for (const id of order) {
      if (this.preloadLanded.has(id)) continue;
      const ready = this.models.isModelLoaded(id);
      const failed = this.models.hasFailed(id);
      if (!ready && !failed) continue;
      this.preloadLanded.add(id);
      const now = performance.now();
      const startedAt = this.preloadStartedAt;
      const queuedAt = this.preloadQueuedAt.get(id) ?? startedAt;
      const arrival = this.arrivalAt.get(id);
      console.info(
        `[preload] ${id} ${failed ? "FAILED, invisible and inert" : "ready"}: ${Math.round(now - queuedAt)} ms from its parse starting, `
        + `${Math.round(now - startedAt)} ms from the first parse (${this.preloadLanded.size}/${order.length})`
        + (arrival === undefined
          ? "; player has not entered its room yet"
          : `; player entered its room at ${Math.round(arrival)} ms, so ready was ${now <= arrival ? "BEFORE" : "AFTER"} arrival by ${Math.round(Math.abs(now - arrival))} ms`)
      );
      if (this.preloadLanded.size === order.length) {
        console.info(
          `[preload] all ${order.length} creatures settled at ${Math.round(now)} ms after page load, `
          + `${Math.round(now - startedAt)} ms after the first parse began`
        );
      }
    }
  }

  private loadNearby(): void {
    if (!this.models.deferredCount) return;
    const player = this.player.getPosition();
    for (const entry of this.runtime) {
      const position = entry.entity.getPosition();
      const dx = position.x - player.x;
      const dz = position.z - player.z;
      // Radius alone is not enough: a checkpoint respawn or a scripted room entry can put the
      // player next to a creature whose load has not started, and then the first thing he sees
      // of it is the greybox stand-in at arm's length. The room a creature owns loads it too.
      const territory = entry.definition.territory;
      const inRoom = !!territory
        && player.x >= territory.minX && player.x <= territory.maxX
        && player.z >= territory.minZ && player.z <= territory.maxZ;
      // The queue owns every parse decision now (see nextToLoad), so this no longer starts one
      // from here: it would put a second parse in flight beside the queue's. Kept as the read that
      // says whether anything is close enough to preempt - the value is used by nextToLoad.
      void inRoom; void (dx * dx + dz * dz < 26 * 26);
    }
  }

  /**
   * Load every creature now. For the census: the scene's entity count depends on how many models
   * have been parsed, so a count taken wherever the player happens to stand is not a measurement
   * of the build. Counting with everything loaded makes the number the build's, not the pose's.
   */
  loadAll(): void {
    for (const entry of this.runtime) this.models.ensureLoaded(entry.definition.id);
  }

  /**
   * Note the moment the player first walks into a creature's room.
   *
   * This exists so the one question that decides the load path - is the model in before he can see
   * it - is answered by a single line of text with both timestamps in it, instead of by a frame
   * that a reader has to interpret. The arrival line prints whether the model was ready at that
   * instant, and the creature's own ready line prints how long after the arrival it landed.
   */
  private noteArrivals(): void {
    const player = this.player.getPosition();
    const now = performance.now();
    for (const entry of this.runtime) {
      const id = entry.definition.id;
      if (this.arrivalAt.has(id)) continue;
      const territory = entry.definition.territory;
      const position = entry.entity.getPosition();
      const near = Math.hypot(position.x - player.x, position.z - player.z) <= 26;
      const inRoom = !!territory
        && player.x >= territory.minX && player.x <= territory.maxX
        && player.z >= territory.minZ && player.z <= territory.maxZ;
      // Some creatures - the warden among them - have no territory: they own a room by where they
      // stand, not by a footprint. For those, "arrived" is the same 26 m the proximity pick uses,
      // so the arrival line exists for every creature and not only for the ones with a footprint.
      if (!inRoom && !near) continue;
      this.arrivalAt.set(id, now);
      const ready = this.models.isModelLoaded(id);
      console.info(
        `[preload] ${id} arrival: player entered its room at ${Math.round(now)} ms after page load; model ${ready ? "ready" : "NOT ready"} at that instant`
      );
    }
  }

  update(dt: number): void {
    this.loadNearby();
    this.preload();
    // The table is checked against the body once, and only once the creature is demonstrably at
    // rest - which the check itself decides and prints, rather than assuming a loaded model is a
    // still one.
    for (const entry of this.runtime) {
      const id = entry.definition.id;
      if (this.footprintChecked.has(id) || !this.models.isModelLoaded(id)) continue;
      if (this.verifyFootprint(entry)) {
        this.footprintChecked.add(id);
        continue;
      }
      const attempts = (this.footprintAttempts.get(id) ?? 0) + 1;
      this.footprintAttempts.set(id, attempts);
      if (attempts > 240) {
        this.footprintChecked.add(id);
        console.warn(`[monsters] ${id}: footprint check gave up after ${attempts} frames without ever seeing the rest pose; the table is unverified for this creature`);
      }
    }
    this.noteArrivals();
    this.elapsed += dt;
    const playerPosition = this.player.getPosition();
    this.playerVelocity.copy(playerPosition).sub(this.lastPlayerPosition).mulScalar(1 / Math.max(dt, 1e-4));
    this.playerSpeed = Math.hypot(this.playerVelocity.x, this.playerVelocity.z);
    this.lastPlayerPosition.copy(playerPosition);
    const voices: VoiceState[] = [];

    for (const entry of this.runtime) {
      const definition = entry.definition;
      entry.phase += dt;
      const position = entry.entity.getPosition();
      const distance = position.distance(playerPosition);
      const eye = position.clone();
      eye.y += definition.eyeHeight;
      const target = playerPosition.clone();
      target.y += 0.9;
      const canSee = this.hasLineOfSight(eye, target);

      if (entry.frozen) {
        this.face(entry, playerPosition);
        this.models.setMotion(definition.id, entry.frozen, 1);
        voices.push({
          id: definition.id,
          position: position.clone(),
          motion: entry.frozen === "hunt" ? "hunt" : entry.frozen === "move" ? "move" : "idle",
          footfallInterval: definition.gait.footfallInterval,
          distance,
          active: false
        });
        continue;
      }

      switch (entry.state) {
        case "asleep":
          // A CREATURE CANNOT WAKE WITHOUT A BODY. Waking on distance alone meant a patroller could
          // walk at the player with nothing drawn: the stand-in is a grey capsule and the model may
          // still be parsing, so the first thing a player saw of a creature closing on them was a
          // placeholder - or, if the stand-in were hidden, nothing at all. Distance and a loaded
          // model together; the model is what makes the threat visible, so it gates the threat.
          if (!this.held.has(definition.id) && distance <= definition.behavior.awakenRadius && this.models.isModelLoaded(definition.id)) {
            this.enter(entry, "present");
            this.voices.cue(definition.id, "calm");
          }
          break;
        case "seek": {
          // It heard him: face him, close on him, and let the machine take over when the moment is
          // over, or the instant it is close enough to matter.
          this.face(entry, playerPosition);
          if (distance > definition.behavior.scareRadius) this.approach(entry, playerPosition, dt);
          entry.timer -= dt;
          if (entry.timer <= 0 || distance <= definition.behavior.scareRadius) this.enter(entry, "notice");
          break;
        }
        case "present":
          if (entry.route.length > 0) this.walkRoute(entry, dt);
          // A light is not something to be noticed from inside a cone: it is visible down a dark
          // room from any angle, so a lure creature commits to it without the cone test.
          //
          // But committing silently is not allowed. This branch used to go straight to "hunt", and
          // "hunt" dispatches nothing: measured on the warden, the state read "hunt" on the first
          // frame after the torch came on, with no notice event, no threat line and no voice cue -
          // the only warning the player got was footsteps he had to already be listening for. The
          // rule is that nothing reaches him that he could not see or hear coming, and a creature
          // drawn to the torch is the one case where he is definitely visible and definitely not
          // expecting it. So the commitment is announced through the same door as every other
          // notice, once, and then he hunts.
          if (definition.trait === "lure" && this.lure) {
            this.dispatch("nightfall:monster-notice", definition, definition.threatLine);
            this.voices.cue(definition.id, "notice");
            this.speakLine(entry);
            this.enter(entry, "hunt");
            break;
          }
          if (this.noticed(entry, playerPosition, distance, canSee)) {
            this.enter(entry, "notice");
            this.dispatch("nightfall:monster-notice", definition, definition.threatLine);
            this.voices.cue(definition.id, "notice");
            this.speakLine(entry);
          }
          break;
        case "notice":
          this.face(entry, playerPosition);
          entry.timer -= dt;
          if (distance <= definition.behavior.huntRadius || entry.timer <= 0) {
            this.enter(entry, "hunt");
          }
          if (distance > definition.behavior.noticeRadius * 1.4) this.enter(entry, "present");
          break;
        case "hunt": {
          this.face(entry, playerPosition);
          if (distance > definition.behavior.scareRadius) this.approach(entry, playerPosition, dt);
          else entry.speed = 0;
          // A room-bound creature gives up at its own threshold, whatever its trait says. This is
          // the way out of the garage: walk back through the shutter and it stops at the line
          // instead of following him through the building.
          if (definition.territory && !this.insideTerritory(definition.territory, position, playerPosition)) {
            this.enter(entry, "retreat");
            break;
          }
          // The relentless one does not give up and does not go home, and neither does a creature
          // that is following a light it can still see: the leash is for things that lose interest.
          if (definition.trait !== "relentless" && !(definition.trait === "lure" && this.lure)) {
            if (this.leashPosition(entry, position) > this.leash) {
              this.enter(entry, "retreat");
              break;
            }
            if (distance > definition.behavior.huntRadius * 1.6) {
              this.enter(entry, "retreat");
              break;
            }
          }
          // A floor reader loses him the moment he stands still - unless it can SEE him. The
          // footfall rule alone undid the new short sight within half a second: she noticed a lit
          // player at 2.5 m and immediately gave up because he was not walking, which is the same
          // pause-button exploit one state later. Standing still is safe only in the dark.
          const floorSees = definition.senses === "floor" && this.floorSight(definition, distance, canSee);
          if (definition.senses === "floor" && this.playerSpeed <= MonsterDirector.FOOTFALL_SPEED && !floorSees) {
            this.enter(entry, "retreat");
            break;
          }
          // The presence is the one creature whose scare must be SEEN rather than heard: its whole
          // voice sits between 196 and 780 Hz, which a phone speaker barely reproduces, and it only
          // moves while nobody is looking at it. So it arrives behind him and the scare fires on the
          // moment he turns round - the one beat in the game that is delivered by the player's own
          // action rather than by a cue he might not have heard.
          const scareNeedsEyes = definition.trait === "gaze";
          const scareReady = scareNeedsEyes ? this.playerLooksAt(entry.entity.getPosition()) : canSee;
          if (distance <= definition.behavior.scareRadius && scareReady) {
            this.enter(entry, "scare");
            this.dispatch("nightfall:monster-scare", definition, definition.scareLine);
            this.voices.cue(definition.id, "scare");
            this.speakLine(entry);
          }
          break;
        }
        case "scare":
          entry.timer -= dt;
          if (entry.timer <= 0) this.enter(entry, definition.trait === "relentless" ? "hunt" : "retreat");
          break;
        case "retreat": {
          // Retreat is a floor-level behaviour: `advance` strips y out of the direction, so a
          // creature can only ever walk across the floor it is standing on. If the player has taken
          // it onto another storey - up the vestibule flight, say - it stays where it is instead of
          // walking to the x/z above or below its home and pacing at the stair head. A creature that
          // cannot follow you up a flight is less wrong than one that walks to the ceiling.
          const homeY = definition.spawn.y ?? 0;
          if (Math.abs(position.y - homeY) > this.storeyTolerance) {
            entry.timer -= dt;
            if (entry.timer <= 0) this.enter(entry, "present");
            break;
          }
          const home = new pc.Vec3(definition.spawn.x, position.y, definition.spawn.z);
          const homeDistance = position.distance(home);
          if (homeDistance > 0.4) {
            this.advance(entry, home, definition.gait.patrolSpeed, dt);
          } else {
            entry.timer -= dt;
            if (entry.timer <= 0) this.enter(entry, "present");
          }
          break;
        }
        default:
          break;
      }

      const motion = this.motionFor(entry);
      const speed = entry.state === "hunt" ? definition.gait.huntSpeed
        : entry.state === "retreat" ? definition.gait.patrolSpeed
          : entry.speed;
      // Per clip, not per creature: a creature owns clips authored at different rates, and one
      // reference cannot plant the contacts of both. See clipReferenceFor. The floor drops from
      // 0.2 to 0.01 because a real authored reference can be small - the presence's glide is
      // 0.017 m/s - and the old floor would have played it at 8% speed instead of 100%.
      this.models.setMotion(definition.id, motion, speed / Math.max(0.01, clipReferenceFor(definition.gait, motion)));

      voices.push({
        id: definition.id,
        position: position.clone(),
        motion: motion === "hunt" ? "hunt" : motion === "scare" ? "scare" : motion === "move" ? "move" : "idle",
        footfallInterval: definition.gait.footfallInterval,
        distance,
        active: entry.state !== "asleep"
      });
    }

    for (const extra of this.extraVoices) voices.push(extra);

    const cameraPosition = this.camera.getPosition().clone();
    cameraPosition.y -= 0.1;
    const forward = this.camera.forward.clone();
    const up = this.camera.up.clone();
    this.voices.setListener(cameraPosition, forward, up);
    this.voices.update(dt, voices);
    this.models.update(dt);
  }

  /**
   * One step of a written round. Waypoints are reached, not approached: a creature that never
   * quite arrives would circle its last point forever.
   */
  private walkRoute(entry: MonsterRuntime, dt: number): void {
    const waypoint = entry.route[entry.routeIndex];
    if (!waypoint) { entry.route = []; return; }
    const target = new pc.Vec3(waypoint.x, entry.entity.getPosition().y, waypoint.z);
    if (entry.entity.getPosition().distance(target) < 0.35) {
      entry.routeIndex += 1;
      if (entry.routeIndex >= entry.route.length) {
        if (entry.routeLoop) entry.routeIndex = 0;
        else { entry.route = []; entry.routeIndex = 0; }
      }
      return;
    }
    this.advance(entry, target, entry.definition.gait.patrolSpeed, dt);
  }

  /**
   * A body this close is heard, whatever the creature is looking at.
   *
   * Without this a creature only ever notices inside its cone, and nothing turns it, so one facing
   * the wrong way is blind at three metres: the fighter stood three and a half metres from the
   * player in an open garage and never noticed him, because he spawns facing the wall. The stalker
   * got the same near sense separately and for the same reason. Four metres is the distance at
   * which a person in a quiet concrete room is heard breathing, and it is inside every creature's
   * own notice radius, so it can only ever make an existing notice happen sooner, never wider.
   */
  private static readonly NEARBY_NOTICE = 4.0;
  /**
   * Metres per second of the player's own movement below which a floor reader hears nothing.
   * Baseline 0.35 m/s at the original 3.2 walk, scaled with the walk: 0.159 at 1.45.
   */
  private static readonly FOOTFALL_SPEED = atSpeedScale(0.35);
  /**
   * How far a floor reader can see a lit player. Short on purpose: she is a thing on the floor and
   * her eyes are near it, so this is the range at which a torch is in her face, not a searchlight.
   * 3.6 m and not 3.0: at 3.0 the lead from her first cue to her scare was exactly the 1.5 s floor
   * with no margin at all, and a rule that holds by zero margin does not hold. At 3.6 the same
   * closing rate gives about 2.5 s, which is the margin the warden and the stalker already have.
   * In the dark it is zero - not "small", zero - so a player who kills the light and holds still is
   * genuinely invisible to her.
   */
  private static readonly FLOOR_SIGHT_LIT = 3.6;

  /** The short, light-conditional sight a floor reader has, in one place: notice and hunt both read it. */
  private floorSight(definition: RoamingDefinition, distance: number, canSee: boolean): boolean {
    if (definition.senses !== "floor" || !this.playerLit) return false;
    return distance <= MonsterDirector.FLOOR_SIGHT_LIT && canSee;
  }
  /** The player's speed across the floor this frame, from the director's own position delta. */
  private playerSpeed = 0;

  /**
   * Multiplier on the HEARING paths only, 0..1. The dhikr sets this while he is reciting: a man
   * praying is quiet, and quiet is what the dark hunts.
   *
   * The sight paths are deliberately NOT scaled - not the notice radius, not the cone, not
   * floorSight. If a creature can see him it sees him, reciting or not: a creature looking
   * straight at a man standing in a torch beam and failing to notice him is a hole in the world,
   * not protection. What recitation buys is that the corridor stops hearing his voice, which is
   * the thing he actually asked for. Do not "fix" the missing multipliers below by adding them.
   */
  public noticeScale = 1;

  /** Does this creature notice the player right now, by sight inside its cone, or by being near? */
  private noticed(entry: MonsterRuntime, playerPosition: pc.Vec3, distance: number, canSee: boolean): boolean {
    const behavior = entry.definition.behavior;
    // A floor reader hears footsteps and nothing else: no cone, no line of sight, and a player who
    // stops moving disappears from it. This is the crawler, and it is the only defence against it.
    const earRadius = behavior.noticeRadius * this.noticeScale;
    if (entry.definition.senses === "floor") {
      // Footsteps first, and long: this is how she finds a player across the laundry. This is a
      // hearing path, so the dhikr's scale applies to it; the sight below does not.
      if (distance <= earRadius && this.playerSpeed > MonsterDirector.FOOTFALL_SPEED) return true;
      // And then a short, conditional sight, because the floor is not her only sense. As a floor
      // reader alone she could not notice a player standing still with a torch on, four metres away
      // and in plain view - which made standing still a universal defence and the creature scenery.
      // What she keeps is the rule worth teaching: standing still in the dark is safe, standing
      // still in the light is not. Measured at 2.5 m: lit, noticed and reached; dark, invisible.
      return this.floorSight(entry.definition, distance, canSee);
    }
    // The near-field gate is proximity, not sight, and it scales with the rest of the hearing.
    if (distance <= MonsterDirector.NEARBY_NOTICE * this.noticeScale) return true;
    // The sight radius itself is untouched: a reciting player is exactly as visible as any other.
    if (distance > behavior.noticeRadius) return false;
    if (!canSee) return behavior.noticeCone >= 180 && distance <= earRadius; // ears only
    return this.withinCone(entry, playerPosition, behavior.noticeCone);
  }

  private withinCone(entry: MonsterRuntime, target: pc.Vec3, halfAngleDeg: number): boolean {
    if (halfAngleDeg >= 180) return true;
    const forward = entry.entity.forward;
    const toTarget = target.clone().sub(entry.entity.getPosition());
    toTarget.y = 0;
    if (toTarget.lengthSq() < 1e-6) return true;
    toTarget.normalize();
    const flatForward = new pc.Vec3(forward.x, 0, forward.z);
    if (flatForward.lengthSq() < 1e-6) return true;
    flatForward.normalize();
    return flatForward.dot(toTarget) >= Math.cos((halfAngleDeg * Math.PI) / 180);
  }

  /** True when the player's camera is pointed at this creature closely enough to hold it still. */
  private playerLooksAt(position: pc.Vec3): boolean {
    const cameraPosition = this.camera.getPosition();
    const toCreature = position.clone().sub(cameraPosition);
    const distance = toCreature.length();
    if (distance < 0.5 || distance > 30) return false;
    toCreature.normalize();
    return this.camera.forward.dot(toCreature) > 0.55;
  }

  /**
   * The approach itself, which is what tells the creatures apart before they are visible.
   *
   * skitter     - bursts of speed with dead stops between them
   * gaze        - only moves while the player is not looking at it
   * patrol      - step, hitch, step: an uneven cycle with a pause in the middle
   * relentless  - straight in at a constant speed, never lets up
   * interceptor - heads for where the player is going rather than where they are
   */
  private approach(entry: MonsterRuntime, playerPosition: pc.Vec3, dt: number): void {
    const definition = entry.definition;
    const speed = definition.gait.huntSpeed;
    switch (definition.trait) {
      case "gaze":
        if (this.playerLooksAt(entry.entity.getPosition())) {
          entry.speed = 0;
          return;
        }
        this.advance(entry, playerPosition, speed, dt);
        return;
      case "skitter": {
        const cycle = entry.phase % 1.05;
        if (cycle < 0.55) this.advance(entry, playerPosition, speed * 1.6, dt);
        else entry.speed = 0;
        return;
      }
      case "patrol": {
        const cycle = entry.phase % 1.9;
        const stepping = cycle < 0.95 || (cycle > 1.35 && cycle < 1.75);
        if (stepping) this.advance(entry, playerPosition, speed, dt);
        else entry.speed = 0;
        return;
      }
      case "lure": {
        // Walks to the light, not to the man. If it reaches the place the light was and there is
        // nobody there, it has lost him and goes home - which is what makes putting the torch out
        // and moving, rather than just putting it out, the thing that works.
        const lure = this.lure;
        if (!lure) { this.advance(entry, playerPosition, speed, dt); return; }
        if (entry.entity.getPosition().distance(lure) < 1.0) {
          this.lure = null;
          this.enter(entry, "retreat");
          return;
        }
        this.advance(entry, lure, speed, dt);
        return;
      }
      case "interceptor": {
        const lead = this.playerVelocity.clone().mulScalar(1.1);
        this.advance(entry, playerPosition.clone().add(lead), definition.gait.patrolSpeed * 1.6, dt);
        return;
      }
      default:
        this.advance(entry, playerPosition, speed, dt);
    }
  }

  private motionFor(entry: MonsterRuntime): MonsterMotion {
    switch (entry.state) {
      case "hunt":
        return "hunt";
      case "scare":
        return "scare";
      case "retreat":
        return "move";
      case "notice":
        return "move";
      case "seek":
        return "move";
      case "present":
        return entry.definition.id === "nurse" || entry.definition.id === "warden" ? "move" : "idle";
      default:
        return "idle";
    }
  }

  /** True while both the creature and the player are inside the room it belongs to. */
  private insideTerritory(
    territory: { minX: number; maxX: number; minZ: number; maxZ: number },
    position: pc.Vec3,
    playerPosition: pc.Vec3
  ): boolean {
    const within = (p: pc.Vec3): boolean =>
      p.x >= territory.minX && p.x <= territory.maxX && p.z >= territory.minZ && p.z <= territory.maxZ;
    return within(position) && within(playerPosition);
  }

  /**
   * How far the creature has strayed from home, measured across the floor and not through it.
   *
   * The y term used to cancel by accident - home was built with the creature's own y - so the leash
   * has always been horizontal. That is the right measure for a leash, and it is now stated: a
   * creature one storey below its spawn is at home horizontally, and the storey itself is handled
   * in the retreat state, which refuses to walk a creature to a floor it cannot reach.
   */
  private leashPosition(entry: MonsterRuntime, position: pc.Vec3): number {
    // A route is a territory, so a routed creature is leashed to its round rather than to the point
    // it started on. Measured from spawn, a leash of 9 m made every route longer than 9 m a lie: the
    // presence owns 28 m of ward corridor, and with a round she walked it, noticed a player at 11 m,
    // entered hunt, and was turned round by the leash at 15 m from her own spawn - so she oscillated
    // between z -12.6 and z +2.2 and never pressed an approach. The six creatures with no route are
    // unchanged: with an empty route this is exactly the spawn distance it always was.
    const route = entry.route;
    if (route.length === 0) {
      const dx = position.x - entry.definition.spawn.x;
      const dz = position.z - entry.definition.spawn.z;
      return Math.hypot(dx, dz);
    }
    // Nearest point on the polyline, not nearest waypoint: a leg between two corners is as much her
    // round as the corners are, and on the warden's 7 m circuit the legs are most of it.
    let nearest = Infinity;
    for (let i = 0; i < route.length; i += 1) {
      const a = route[i];
      const b = route[(i + 1) % route.length];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const lengthSq = abx * abx + abz * abz;
      const t = lengthSq > 0
        ? Math.max(0, Math.min(1, ((position.x - a.x) * abx + (position.z - a.z) * abz) / lengthSq))
        : 0;
      const px = a.x + abx * t;
      const pz = a.z + abz * t;
      nearest = Math.min(nearest, Math.hypot(position.x - px, position.z - pz));
    }
    return nearest;
  }

  /**
   * CREATURE RESERVATION. Two creatures must not stand inside each other.
   *
   * Nothing in this director checks one body against another: each is placed at its own spawn and
   * constrained only by geometry, so the crawler's nine-metre leash can walk her into the garage and
   * stand her beside the zombie. The closest spawn pair is 6.42 m apart and their reach overlaps.
   *
   * This is a reservation, not physics. A creature will not take a position closer to another live
   * creature than the two footprints added together; if its own rule would walk it in, it stops at
   * the boundary. Deterministic, no jitter, fails safe - two creatures hold rather than overlap.
   * The push goes through resolveMovement, so a body pushed out of another body still cannot be
   * pushed into a wall.
   */
  /**
   * The measured footprint per creature, in metres: the widest half-extent of the body measured once
   * per creature from the loaded meshes, in the pose it loads in.
   *
   * This used to be sampled and cached at the first reservation query, and a sampled skinned bound is
   * not a constant - it depends on the pose the creature happened to be in at that moment. Two runs
   * of the same test read the same crawler as 0.53 m and as 0.71 m (the cap), which means the same
   * pair could be told they needed 1.12 m apart in one run and 1.24 m in the next with nothing in the
   * log to explain it. A table is reproducible, reviewable, and cannot depend on which frame asked
   * first.
   */
  private static readonly FOOTPRINTS: Record<string, number> = {
    warden: 0.71,
    zombie: 0.59,
    crawler: 0.53,
    presence: 0.51,
    nurse: 0.51,
    patient: 0.45
  };
  /** No creature reserves less than the collision disc it is already moved with. */
  private static readonly FOOTPRINT_FLOOR = 0.34;
  /** The widest measured girth (the warden's coat). A guard against a bad measurement, not a setting. */
  private static readonly FOOTPRINT_CAP = 0.71;
  /**
   * How far a rest-pose sample may drift from the table before it is worth a warning: 3 cm, about 4%
   * of the widest footprint (0.71 m) and well under the smallest table entry (0.45 m). This is a
   * judgement call, not a measurement. A body sampled in a fixed pose is deterministic to the
   * millimetre, so a real model change shows up at the centimetre level; a sample taken in a pose
   * that is not quite at rest can move a skinned bound by several centimetres. The band sits above
   * the second and below the first, and stays quiet on a clean run without hiding a real change.
   */
  private static readonly FOOTPRINT_DRIFT = 0.03;

  private footprintOf(entry: MonsterRuntime): number {
    if (entry.footprint !== null) return entry.footprint;
    const measured = MonsterDirector.FOOTPRINTS[entry.definition.id];
    entry.footprint =
      measured !== undefined
        ? measured
        : Math.min(MonsterDirector.FOOTPRINT_CAP, this.sampleFootprint(entry) ?? MonsterDirector.FOOTPRINT_FLOOR);
    console.info(
      `[monsters] ${entry.definition.id}: footprint ${entry.footprint.toFixed(2)} m for reservation (${
        measured !== undefined ? "measured table" : "sampled fallback"
      })`
    );
    return entry.footprint;
  }

  /**
   * The widest half-extent of the body as it stands right now, capped. This is a check on the table,
   * never the value the reservation uses: a skinned bound is conservative, it carries outstretched
   * arms, and it depends on the pose the creature happens to be in.
   */
  private sampleFootprint(entry: MonsterRuntime): number | null {
    let half = MonsterDirector.FOOTPRINT_FLOOR;
    let seen = false;
    entry.entity.forEach((node) => {
      const render = (node as pc.Entity).render;
      if (!render || !render.meshInstances) return;
      for (const instance of render.meshInstances) {
        const box = instance.aabb;
        if (!box) continue;
        const widest = Math.max(box.halfExtents.x, box.halfExtents.z);
        half = Math.max(half, Math.min(widest, MonsterDirector.FOOTPRINT_CAP));
        seen = true;
      }
    });
    return seen ? half : null;
  }

  /**
   * Check the table against the body, once, in the pose the creature loads in.
   *
   * It ASSERTS the pose rather than assuming it. A model reporting loaded is not a creature standing
   * at rest: the clip may still be settling, and a skinned bound sampled mid-motion is a different
   * pose, not a drift. So the clip, the notice level and the director state are printed on the same
   * line as the numbers, and unless the clip is the creature's own idle clip with notice at zero
   * this returns false and the caller tries again next frame.
   *
   * A warning here is a question, not an answer. If the two numbers disagree, the pose line says
   * whether the sample was taken at rest: only a sample confirmed at rest may overwrite a table
   * value, and only after someone has looked at why. Obeying a sample taken in the wrong pose would
   * bake a wrong constant in permanently and hide the fault behind a green run.
   */
  private verifyFootprint(entry: MonsterRuntime): boolean {
    const id = entry.definition.id;
    const clip = this.models.activeClipOf(id) ?? "unknown";
    const notice = this.models.noticeBlendOf(id);
    const idle = entry.definition.gait.idleClip;
    const pose = `clip ${clip}, notice ${notice.toFixed(2)}, state ${entry.state}`;
    if (clip !== idle || notice > 0.02) {
      console.info(`[monsters] ${id}: footprint check waiting for the rest pose (${pose}; idle is ${idle})`);
      return false;
    }
    const sampled = this.sampleFootprint(entry);
    if (sampled === null) {
      // NOT a pass. A model reports loaded before its bounds are computed, so no bounds yet means
      // "not measured", and returning true here cancelled the check for that creature for the whole
      // run and printed nothing - a creature silently missing from the count, which reads as clean.
      // The caller retries, and a genuine absence ends in the give-up warning instead.
      console.info(`[monsters] ${id}: footprint check waiting for mesh bounds (${pose})`);
      return false;
    }
    const table = MonsterDirector.FOOTPRINTS[id];
    if (table === undefined) {
      console.info(`[monsters] ${id}: footprint sampled ${sampled.toFixed(2)} m, no table entry (${pose}); the reservation falls back to the sample`);
      return true;
    }
    const drift = Math.abs(sampled - table);
    const line = `[monsters] ${id}: footprint table ${table.toFixed(2)} m, rest-pose sample ${sampled.toFixed(2)} m, drift ${drift.toFixed(2)} m (${pose})`;
    if (drift > MonsterDirector.FOOTPRINT_DRIFT) {
      console.warn(`${line} - the two disagree and the table still governs: find out which pose was measured before changing either`);
    } else {
      console.info(line);
    }
    return true;
  }

  /**
   * HOLD AT THE BOUNDARY. If the step this creature is about to take would put it inside another
   * live creature, the step does not happen - the body stays exactly where it was.
   *
   * The first version pushed the new position out of the other body and sent the push through
   * resolveMovement. Measured: held reported true and the position did not move a millimetre,
   * because resolveMovement refused the push where the body stood. A reservation that says it held
   * something while moving nothing is worse than none - the log claims the space is reserved.
   *
   * Refusing the step cannot be refused by geometry: the body simply keeps a position it already
   * occupied. It is also the behaviour the design asked for - two creatures stop rather than
   * overlap - and it is deterministic, with no push vector and no jitter.
   */
  private holdOffOtherCreatures(entry: MonsterRuntime, position: pc.Vec3, before: pc.Vec3): boolean {
    for (const other of this.runtime) {
      if (other === entry || !other.entity.enabled) continue;
      const op = other.entity.getPosition();
      const need = this.footprintOf(entry) + this.footprintOf(other);
      const after = Math.hypot(position.x - op.x, position.z - op.z);
      if (after >= need) continue;
      const was = Math.hypot(before.x - op.x, before.z - op.z);
      // A body that is already inside the reservation is not frozen for ever: it may move, and
      // moving away is how it gets out. Only a step that CLOSES the gap is refused.
      if (was >= need || after > was) {
        position.x = before.x; position.z = before.z;
        // Say what was prevented, once per creature, so a reservation that never fires is visible as
        // "never fired" rather than as "working".
        const log = (entry as unknown as { holdLogs?: number });
        log.holdLogs = (log.holdLogs ?? 0) + 1;
        if (log.holdLogs <= 3) {
          console.info(`[monsters] ${entry.definition.id}: step refused - ${was.toFixed(2)} m from ${other.definition.id}, would have closed to ${after.toFixed(2)} m, needs ${need.toFixed(2)} m`);
        }
        return true;
      }
    }
    return false;
  }

  private advance(entry: MonsterRuntime, target: pc.Vec3, speed: number, dt: number): void {
    const position = entry.entity.getPosition().clone();
    const direction = target.clone().sub(position);
    direction.y = 0;
    const distance = direction.length();
    if (distance < 0.05) {
      entry.speed = 0;
      return;
    }
    // A body has to get going: the target speed is approached at the creature's own acceleration,
    // so a warden leans into its first step and a crawler is already moving.
    const gait = entry.definition.gait;
    const wanted = Math.min(speed, entry.speed + gait.acceleration * dt);
    // The speed is what the body is trying to do. Recomputing it from the distance the resolver
    // managed meant a creature that brushed furniture decelerated to a crawl in one frame and,
    // because acceleration is small and per-second, never got going again.
    entry.speed = Math.max(0, wanted);
    direction.normalize().mulScalar(Math.min(entry.speed * dt, distance));
    const before = position.clone();
    resolveMovement(position, direction, 0.34, position.y + 0.2, position.y + entry.definition.eyeHeight, this.colliders);
    // Another creature is a reservation, not an obstacle: a step that would close inside the other
    // body is refused and the body keeps the position it had.
    this.holdOffOtherCreatures(entry, position, before);
    entry.entity.setPosition(position);
    this.face(entry, target);
  }

  private face(entry: MonsterRuntime, target: pc.Vec3): void {
    const position = entry.entity.getPosition();
    const dx = target.x - position.x;
    const dz = target.z - position.z;
    if (Math.abs(dx) < 1e-4 && Math.abs(dz) < 1e-4) return;
    // Authored facing is -Z, which is what PlayCanvas' lookAt already uses. A body that cannot turn
    // instantly is a body with weight, so the facing is turned towards the target at the creature's
    // own rate rather than snapped to it.
    // -Z, which is the rig convention and what the loaded model is yawed to match.
    const wanted = Math.atan2(-dx, -dz);
    // The heading comes from the entity's world forward vector, not from getEulerAngles().y.
    // That call is a decomposition, not a yaw: a body at 135 reads back (180, 45, 180), so the
    // code saw 45 and a creature could never turn past the 90 degree boundary - it stalled short
    // of anything behind it (measured: 42.3 degrees short at 135, 87.3 at 180) instead of turning.
    const forward = entry.entity.forward;
    const current = Math.atan2(-forward.x, -forward.z);
    let delta = wanted - current;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    const step = entry.definition.gait.turnRate * 0.016;
    const next = current + Math.max(-step, Math.min(step, delta));
    entry.entity.setEulerAngles(0, next * 180 / Math.PI, 0);
  }

  private hasLineOfSight(origin: pc.Vec3, target: pc.Vec3): boolean {
    const direction = target.clone().sub(origin);
    const distance = direction.length();
    if (distance < 0.001) return true;
    direction.normalize();
    return raycastBoxes(origin, direction, distance, this.colliders) === null;
  }

  private enter(entry: MonsterRuntime, state: DirectorState): void {
    if (entry.state === state) return;
    entry.state = state;
    entry.phase = 0;
    const behavior = entry.definition.behavior;
    if (state === "notice") entry.timer = 1.1;
    if (state === "scare") entry.timer = 1.4;
    if (state === "retreat") entry.timer = 2.2;
    if (state === "present") entry.timer = behavior.resetRadius * 0.1;
    // The unfold. Notice is the beat: a creature that has been a bundle on the floor starts to
    // become a man, two seconds, head first. Anything past noticing - a scare, a hunt - snaps it
    // up in 0.15 s instead of letting it finish politely, and losing the player folds it back
    // down. The blend is a number this state machine owns, so it can be dragged either way
    // mid-transition.
    const unfolding = state === "notice" || state === "scare" || state === "hunt";
    const seconds = state === "scare" || state === "hunt" ? 0.15 : 2.0;
    this.models.setNotice(entry.definition.id, unfolding ? 1 : 0, seconds);
    entry.lastCueAt = this.elapsed;
  }

  /**
   * The creature's own words, from its position, in its own generated voice. Only the six
   * have treated lines; the survivor's are played untouched by VoicePlayer.
   */
  private speakLine(entry: MonsterRuntime): void {
    const ids = MONSTER_LINE_IDS[entry.definition.id] ?? [];
    if (ids.length === 0) return;
    const previous = this.lastLine.get(entry.definition.id);
    const choices = ids.filter((id) => id !== previous);
    const id = (choices.length > 0 ? choices : ids)[Math.floor(Math.random() * (choices.length > 0 ? choices.length : ids.length))];
    this.lastLine.set(entry.definition.id, id);
    const position = entry.entity.getPosition().clone();
    position.y += entry.definition.eyeHeight * 0.9;
    void this.voice.play(id, { position, volume: entry.state === "scare" ? 1 : 0.85, duck: false });
  }

  private dispatch(name: string, definition: RoamingDefinition, line: string): void {
    window.dispatchEvent(new CustomEvent(name, {
      detail: { id: definition.id, name: definition.name, line, at: this.elapsed }
    }));
  }

  destroy(): void {
    this.voices.destroy();
    this.models.destroy();
  }
}
