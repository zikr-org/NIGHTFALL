import * as pc from "playcanvas";
import { levelFloorAt } from "../scenes/GrayboxLevel";
import { STALKER } from "./MonsterRoster";
import { atSpeedScale } from "./MovementModel";
import { resolveMovement, raycastBoxes, supportHeight, type BoxCollider } from "./Collision";

export type StalkerState = "dormant" | "patrol" | "investigate" | "chase" | "search" | "stunned";
export interface StalkerAwareness {
  playerHidden: boolean;
  playerRunning: boolean;
  flashlightOn: boolean;
  /**
   * Hearing-range multiplier from the player's own noise (0.18 while whispering dhikr,
   * up to ~1.25 when panic makes him breathe hard). Defaults to 1 for older callers.
   */
  playerNoise?: number;
  /** Lilian holding her breath: sound stops finding her, sight does not. */
  breathHeld?: boolean;
}
export type StalkerAudioEvent = "chase" | "investigate" | "search" | "stunned" | "attack-windup" | "attack";

/** The body the collision resolver sees, in metres. The player's is 0.4; he is narrower. */
const STALKER_RADIUS = 0.32;
/** His pace is tuned in MonsterRoster.ts with every other creature's, not in literals here. */
const patrolSpeed = (): number => STALKER.gait.patrolSpeed;
const huntSpeed = (): number => STALKER.gait.huntSpeed;

/** Above this he is running, not walking: the bob, the roll and the leg rate all switch on it. */
const RUN_SPEED = atSpeedScale(3);
/**
 * The strike, and why these numbers.
 *
 * The chase used to walk to the player's last known position and the attack only fired inside
 * 1.6 m, so the two never met: measured on a stationary player at 3 m his distance held at
 * 3.0-3.2 m and the health bar never moved. He closes to inside his own reach now, and the
 * numbers below are the strike itself.
 *
 * The user's rule is that nothing lethal arrives without a warning the player could have heard or
 * seen, and that a player who is paying attention always has a way out. The warning is a state,
 * not a courtesy: 0.65 s of wind-up with its own placed cue, re-checked for distance and line of
 * sight at the moment of impact, so a door or a corner reached inside that window cancels the hit.
 * What was too forgiving was not the warning but the kill: 18 of 100 on a 1.8 s cooldown is six
 * contacts, about fourteen seconds of standing inside his reach, which reads as a monster that
 * cannot finish. 25 on a 1.5 s cooldown is four contacts - the first is the mistake, and three
 * more wind-ups are three more chances to break away. The cooldown stays above the player's own
 * 1.15 s invulnerability window, so no wind-up is spent on a hit that cannot land.
 */
const ATTACK_REACH = 1.6;
const ATTACK_WINDUP = 0.65;
const ATTACK_DAMAGE = 25;
const ATTACK_COOLDOWN = 1.5;
/**
 * Close enough that standing beside him is not safety.
 *
 * Sight alone gated the chase: three metres to his side, and the player was invisible to a body
 * that could hear him breathe. This is the near sense that turns him, and it is deliberately
 * short - it starts an investigation with his own notice cue, never a silent kill.
 */
const NEARBY_NOTICE = 4.5;

/**
 * How far he sees, in the two light states, measured against the torch's own curve.
 *
 * The torch is 1.8 intensity at a 17 m range on a linear falloff, so a surface ten metres out
 * receives 41% of what it does at the lens and one fifteen metres out receives 12%. Fifteen was
 * the old lit range, which is the beam at an eighth of its strength: he was seeing the player at
 * a distance where the frames show form and no face, and the sighting read as unfair rather than
 * tense. Ten metres is where the beam still names a silhouette, so ten is the lit range.
 *
 * The dark range keeps the ratio the pair already had (9.5 / 15 = 0.63), so switching the torch
 * off costs the player the same fraction of his attention as before: 6.5 / 10 = 0.65. It stays
 * above NEARBY_NOTICE, so at arm's length in the dark the close sense still fires first.
 */
const SIGHT_RANGE_LIT = 10;
const SIGHT_RANGE_DARK = 6.5;
/**
 * The wake. A man standing in the corridor with his back to you becomes a man looking at you: he
 * turns, one boot lands, the breathing comes up. Nothing moves him and nothing can strike during
 * it - the turn returns before movement and before the attack branch - so the first thing that
 * happens after the rules change is never a hit out of nowhere.
 *
 * One second, because a turn the player can watch has to be slow enough to read and short enough
 * that he is not standing still waiting for it. The cue fires on the first frame, so the tell
 * carries when the player is not looking at him - which is most of the time.
 */
const WAKE_TELL_SECONDS = 1.0;
/** How much harder he chases once the chapter 2 sighting has played. Measured before it is quoted. */
const ESCALATION_CHASE = 1.2;
/** How much longer he keeps searching the floor once escalated, instead of giving it back. */
const ESCALATION_SEARCH = 2.5;

/**
 * The re-place, and the five rules that keep it honest.
 *
 * A straight-line mover cannot come round a wall, so every room off his patrol line is a room he
 * can never enter. Rather than give him a navmesh, he is allowed to arrive somewhere else - but only
 * where arriving is not an ambush, because the standing promise of this game is that nothing reaches
 * the player that he could not see or hear coming.
 *
 *   1. only after the player has not had him in view for four full seconds
 *   2. only to a point the camera cannot see at the moment of the move
 *   3. only at or beyond the nine metres his tell clears the room by
 *   4. only outside the space the player is in - a wall must stand between them
 *   5. and he makes a sound there, so the player gets a fresh bearing the instant he is somewhere new
 *
 * If no point satisfies all five he does not move, and tries again half a second later. A stalker
 * who fails to reposition is a stalker in another room; a stalker who appears behind you is a broken
 * promise, and the first is the only failure this game can afford.
 */
const UNSEEN_BEFORE_REPLACE = 4;
const REPLACE_COOLDOWN = 8;
// 9.4 and not 9: the ring is drawn on the floor plane and his eye sits 0.9 m below the player's, so a
// candidate at 9.0 m of horizontal distance measures 8.95 m from him - measured, on the first run of
// this, as a landing at 8.95 m when the rule says nine. The extra 0.4 m is that offset and its margin.
const REPLACE_MIN_DISTANCE = 9.4;
const REPLACE_MAX_DISTANCE = 15;

/** Patrol, investigation, chase, search and short defensive-stun states for the first enemy. */
export class StalkerAISystem {
  private state: StalkerState = "dormant";
  private readonly status = document.querySelector<HTMLElement>("#enemy-state");
  private readonly threat = document.querySelector<HTMLElement>("#threat-warning");
  private readonly lastKnown = new pc.Vec3(0, 0.95, -15.8);
  // HIS HIP HEIGHT FOLLOWS THE LEVEL FLOOR, NOT A CONSTANT 0.95. The patrol runs down the service
  // stair and into the undercroft, where the floor is -3.2: a waypoint at 0.95 had him walking
  // four metres above the ground for the back half of his route.
  private hipY(x: number, z: number): number { return levelFloorAt(x, z) + 0.95; }
  private readonly waypoints = [
    new pc.Vec3(0, levelFloorAt(0, -20.7) + 0.95, -20.7), new pc.Vec3(1.05, levelFloorAt(1.05, -18.3) + 0.95, -18.3),
    new pc.Vec3(-0.9, levelFloorAt(-0.9, -18.7) + 0.95, -18.7), new pc.Vec3(0, levelFloorAt(0, -25.5) + 0.95, -25.5),
    new pc.Vec3(1.2, levelFloorAt(1.2, -31.2) + 0.95, -31.2),
    // Into the records room and back out: one room he can follow the player into, so a player who
    // goes in for the ledger or the battery has to come out past him. Records is on the right at
    // z -35, door 1.8 m wide, room 4.5 m x 5.7 m on the corridor side of its partition.
    // SOFT-LOCK NOTE: this is fair only while both items in that room are optional (the ledger
    // note and battery-records). If either becomes a progression gate, this waypoint can trap a
    // player in there and must be removed or the room made two-door.
    new pc.Vec3(4.4, levelFloorAt(4.4, -35) + 0.95, -35),
    new pc.Vec3(0, levelFloorAt(0, -35.2) + 0.95, -35.2),
    new pc.Vec3(-0.8, levelFloorAt(-0.8, -35.2) + 0.95, -35.2),
    new pc.Vec3(1.1, levelFloorAt(1.1, -42.3) + 0.95, -42.3), new pc.Vec3(0, levelFloorAt(0, -45.1) + 0.95, -45.1)
  ];
  private waypointIndex = 0;
  private searchRemaining = 0;
  private lostSightRemaining = 0;
  private attackCooldownRemaining = 0;
  private attackWindupRemaining = 0;
  private stunnedRemaining = 0;
  private started = false;
  private animationTime = 0;
  /** Which way round an obstruction the body slides, and for how much longer it keeps trying. */
  private slideSide = 0;
  private slideRemaining = 0;
  /** How long the player has gone without having him in view, and the wait between arrivals. */
  private unseen = 0;
  private replaceCooldown = 0;
  /** Seconds left of the wake turn, the yaw it started from, and whether its cue has fired. */
  private tellRemaining = 0;
  private tellYawFrom = 0;
  private tellYawTo = 0;
  private tellCued = false;
  /** True once the chapter 2 sighting has tightened him: faster chase, longer search. */
  private escalated = false;

  constructor(
    private readonly player: pc.Entity,
    private readonly camera: pc.Entity,
    private readonly stalker: pc.Entity,
    private readonly colliders: BoxCollider[],
    private readonly onAttack: (damage: number) => void,
    private readonly onAudioEvent: (event: StalkerAudioEvent) => void = () => undefined
  ) {
    // Presence and aggression are two different things, and this constructor used to fuse them.
    //
    // `enabled` is whether he is a body in the building. It is true from the moment the level
    // exists, so a player who walks into his corridor before the gate is solved meets a man
    // standing in it, breathing, with a face - and that is the encounter the first sighting was
    // always supposed to be. `started` is whether he is hunting, and that stays the puzzle's to
    // give: he does not begin to patrol, notice, chase or attack until the gate opens.
    //
    // Fusing the two meant that for the whole first half of the level the corridor held nobody, and
    // a player who walked through it and saw nothing reported, correctly, that the monster never
    // came near him. He was not near: he was not in the world.
    this.stalker.enabled = true;
    this.refreshState();
  }

  get currentState(): StalkerState { return this.state; }

  start(): void {
    if (this.started) return;
    this.started = true;
    this.stalker.enabled = true;
    this.setState("patrol");
    this.setThreat("خطوات ورا البوابة");
  }

  /**
   * Wake him with the tell: the first time the player has a light, the corridor stops being
   * furniture. He turns to face the player over WAKE_TELL_SECONDS with one boot and his breath
   * coming up, and he cannot move or strike until the turn has finished.
   *
   * This is the first wake, and it is deliberately not the sighting. A monster that stands in the
   * first corridor and cannot notice you teaches the player that monsters are scenery, and that
   * lesson is worse than any scare it protects.
   */
  wakeWithTell(): void {
    if (this.started) return;
    this.started = true;
    this.stalker.enabled = true;
    const angles = this.stalker.getEulerAngles();
    this.tellYawFrom = angles.y;
    const here = this.stalker.getPosition();
    const there = this.player.getPosition();
    let delta = (Math.atan2(there.x - here.x, there.z - here.z) * 180) / Math.PI - this.tellYawFrom;
    while (delta > 180) delta -= 360;
    while (delta < -180) delta += 360;
    this.tellYawTo = this.tellYawFrom + delta;
    this.tellRemaining = WAKE_TELL_SECONDS;
    this.tellCued = false;
    this.setState("patrol");
  }

  /**
   * The chapter 2 sighting tightens him rather than starting him. He was awake from the torch,
   * minutes earlier; this is the second escalation - he chases harder and stops giving up the
   * floor. If he is somehow still dormant here (a player who never took the torch), it wakes him.
   */
  escalate(): void {
    this.escalated = true;
    if (!this.started) this.wakeWithTell();
  }

  /**
   * Something loud happened here. The Stalker walks to it and searches, without needing
   * to have seen or heard the player first. Used when the linen store door is forced.
   */
  disturb(position: pc.Vec3): void {
    if (!this.started || this.state === "dormant" || this.state === "stunned") return;
    this.lastKnown.copy(position);
    this.lostSightRemaining = 0;
    this.attackWindupRemaining = 0;
    if (this.state !== "chase") {
      this.setState("investigate");
      this.setThreat("في حاجة اتحركت في المخزن التحتي");
    }
  }

  /** The flash only affects a nearby Stalker with an unobstructed line of sight. */
  stunFrom(sourcePosition: pc.Vec3): boolean {
    if (!this.started || this.state === "dormant" || this.state === "stunned") return false;
    const origin = sourcePosition.clone();
    origin.y += 0.75;
    const target = this.stalker.getPosition().clone();
    target.y += 0.62;
    const direction = target.clone().sub(origin);
    const distance = direction.length();
    if (distance > 7.5 || distance < 0.001) return false;
    direction.normalize();
    if (raycastBoxes(origin, direction, distance, this.colliders) !== null) return false;

    this.stunnedRemaining = 3;
    this.attackWindupRemaining = 0;
    this.lostSightRemaining = 0;
    this.stalker.setLocalScale(0.9, 0.58, 0.9);
    const crouchedPosition = this.stalker.getPosition().clone();
    crouchedPosition.y = 0.45;
    this.stalker.setPosition(crouchedPosition);
    this.setState("stunned");
    this.setThreat("وميض! الوحش اتصد — اتحرك!");
    return true;
  }

  update(dt: number, awareness: StalkerAwareness): void {
    if (!this.started || this.state === "dormant") return;
    this.attackCooldownRemaining = Math.max(0, this.attackCooldownRemaining - dt);

    // THE WAKE TELL, before anything can move him or strike: the turn is the whole of what he does
    // until it is finished, and it returns here so the attack branch below cannot run during it.
    if (this.tellRemaining > 0) {
      this.tellRemaining = Math.max(0, this.tellRemaining - dt);
      if (!this.tellCued) {
        this.tellCued = true;
        this.onAudioEvent("investigate");
      }
      const t = 1 - this.tellRemaining / WAKE_TELL_SECONDS;
      this.stalker.setEulerAngles(0, this.tellYawFrom + (this.tellYawTo - this.tellYawFrom) * t, 0);
      if (this.tellRemaining <= 0) this.setThreat("خطوات ورا البوابة");
      return;
    }

    if (this.state === "stunned") {
      this.animateStunned(dt);
      this.stunnedRemaining = Math.max(0, this.stunnedRemaining - dt);
      if (this.stunnedRemaining <= 0) {
        this.stalker.setLocalScale(0.9, 1.1, 0.9);
        const recoveredPosition = this.stalker.getPosition().clone();
        recoveredPosition.y = this.hipY(recoveredPosition.x, recoveredPosition.z);
        this.stalker.setPosition(recoveredPosition);
        this.searchRemaining = 2.6;
        this.setState("search");
        this.setThreat("الوحش بيلخبط — استغل المسافة");
      }
      return;
    }

    if (awareness.playerHidden) {
      if (this.state === "chase" || this.state === "investigate") {
        this.searchRemaining = 5.5;
        this.lostSightRemaining = 0;
        this.attackWindupRemaining = 0;
        this.setState("search");
        this.setThreat("الوحش بيفتّش — استخبى");
      }
      this.updateSearch(dt);
      return;
    }

    const enemyPosition = this.stalker.getPosition();
    const playerPosition = this.player.getPosition();
    const distance = enemyPosition.distance(playerPosition);
    const noise = Number.isFinite(awareness.playerNoise) ? Math.max(0.05, awareness.playerNoise as number) : 1;
    this.unseen = this.playerCanSeeMe() ? 0 : this.unseen + dt;
    // He hunts, and he cannot get there. This is where he is allowed to arrive somewhere else - and
    // it has to run before the chase and investigate branches, because both of them return.
    this.tryReplace(dt);
    const canSee =
      distance <= (awareness.flashlightOn ? SIGHT_RANGE_LIT : SIGHT_RANGE_DARK) && this.hasLineOfSight();
    const hearingRange = (awareness.playerRunning ? 13 : awareness.flashlightOn ? 5.5 : 0) * noise;
    // Holding her breath is the one thing she can do that Layl cannot: sound stops mattering,
    // sight does not. It is not hiding: standing in the open with a held breath is still fatal.
    const canHear = !awareness.breathHeld && hearingRange > 0 && distance <= hearingRange;

    if (canSee) {
      this.lastKnown.copy(playerPosition);
      this.lostSightRemaining = 0;
      if (this.state !== "chase") {
        this.setState("chase");
        this.setThreat("الوحش شافك، اجري!");
      }
    } else if (canHear) {
      this.lastKnown.copy(playerPosition);
      this.lostSightRemaining = 0;
      if (this.state !== "chase" && this.state !== "investigate") {
        this.setState("investigate");
        this.setThreat("الوحش سمعك — بيدوّر");
      }
    } else if (!awareness.breathHeld && distance <= NEARBY_NOTICE) {
      // Right beside him and he has not looked this way. A body that size does not need to see you
      // at four metres; it feels the floor move. He turns and comes, and the turn has a cue of its
      // own, so the first thing the player knows about it is never the hit.
      this.lastKnown.copy(playerPosition);
      this.lostSightRemaining = 0;
      if (this.state !== "chase" && this.state !== "investigate") {
        this.setState("investigate");
        this.setThreat("حسّ بيك — بيقرّب");
      }
    }

    if (this.state === "chase") {
      if (!canSee && !canHear) this.lostSightRemaining += dt;
      // Close to inside his own reach. Walking to the last known position while the attack is
      // gated at 1.6 m is how he parked outside it and could never hurt anyone.
      this.moveToward(this.lastKnown, huntSpeed() * (this.escalated ? ESCALATION_CHASE : 1), dt, ATTACK_REACH * 0.6);
      const attackDistance = this.stalker.getPosition().distance(this.player.getPosition());
      const hasAttackLineOfSight = this.hasLineOfSight();
      if (attackDistance <= ATTACK_REACH && hasAttackLineOfSight) {
        if (this.attackWindupRemaining > 0) {
          this.attackWindupRemaining = Math.max(0, this.attackWindupRemaining - dt);
          // Re-check visibility at impact; a player who reaches cover during wind-up must not be hit.
          if (this.attackWindupRemaining <= 0 && attackDistance <= ATTACK_REACH + 0.25 && this.hasLineOfSight()) {
            this.onAudioEvent("attack");
            this.onAttack(ATTACK_DAMAGE);
            this.attackCooldownRemaining = ATTACK_COOLDOWN;
            this.setThreat("الوحش ضرب — ابعد!");
          }
        } else if (this.attackCooldownRemaining <= 0) {
          this.attackWindupRemaining = ATTACK_WINDUP;
          this.onAudioEvent("attack-windup");
          this.setThreat("الوحش بيرفع إيده — ابعد!");
        }
      } else {
        // Cancel a stale wind-up as soon as cover or distance breaks the attack.
        this.attackWindupRemaining = 0;
      }
      if (this.lostSightRemaining > 3.2) {
        this.searchRemaining = 5 * (this.escalated ? ESCALATION_SEARCH : 1);
        this.attackWindupRemaining = 0;
        this.setState("search");
        this.setThreat("ضيّعته… بس لسه قريب");
      }
      return;
    }

    if (this.state === "investigate") {
      this.moveToward(this.lastKnown, huntSpeed(), dt);
      if (this.stalker.getPosition().distance(this.lastKnown) < 1.1) {
        this.searchRemaining = 3.5;
        this.setState("search");
      }
      return;
    }
    if (this.state === "search") { this.updateSearch(dt); return; }
    this.updatePatrol(dt);
  }

  destroy(): void {
    if (this.status) this.status.textContent = "";
    if (this.threat) { this.threat.hidden = true; this.threat.textContent = ""; }
  }

  private updatePatrol(dt: number): void {
    const target = this.waypoints[this.waypointIndex];
    this.moveToward(target, patrolSpeed(), dt);
    if (this.stalker.getPosition().distance(target) < 0.65) {
      this.waypointIndex = (this.waypointIndex + 1) % this.waypoints.length;
    }
  }

  private updateSearch(dt: number): void {
    if (this.searchRemaining > 0) {
      this.searchRemaining = Math.max(0, this.searchRemaining - dt);
      this.animationTime += dt * 1.4;
      const sweep = this.lastKnown.clone();
      sweep.x += Math.sin(this.animationTime) * 1.05;
      sweep.z += Math.cos(this.animationTime * 0.8) * 0.9;
      this.moveToward(sweep, huntSpeed(), dt);
    } else {
      this.setState("patrol");
      this.setThreat("الوحش رجع يلف");
    }
  }

  /** Is he inside the camera's cone with nothing solid in between? Rule 1 and rule 2 both use this. */
  private playerCanSeeMe(): boolean {
    const cameraPosition = this.camera.getPosition();
    const me = this.stalker.getPosition();
    const toMe = me.clone().sub(cameraPosition);
    const distance = toMe.length();
    if (distance < 0.5 || distance > 30) return false;
    toMe.normalize();
    if (this.camera.forward.dot(toMe) <= 0.55) return false;
    const chest = me.clone();
    chest.y += 0.6;
    const line = chest.sub(cameraPosition);
    const length = line.length();
    if (length < 0.001) return false;
    line.normalize();
    return raycastBoxes(cameraPosition, line, length, this.colliders) === null;
  }

  private tryReplace(dt: number): void {
    this.replaceCooldown = Math.max(0, this.replaceCooldown - dt);
    if (this.state !== "chase" && this.state !== "investigate" && this.state !== "search") { return; }
    if (this.replaceCooldown > 0) { return; }
    if (this.unseen < UNSEEN_BEFORE_REPLACE) { return; }
    const playerPosition = this.player.getPosition().clone();
    const candidate = this.findReplacePoint(playerPosition);
    // No point satisfies the five rules: he stays where he is and asks again shortly.
    if (!candidate) { this.replaceCooldown = 0.5; return; }
    this.stalker.setPosition(candidate);
    this.stalker.lookAt(playerPosition.x, candidate.y, playerPosition.z);
    this.lastKnown.copy(playerPosition);
    this.unseen = 0;
    this.replaceCooldown = REPLACE_COOLDOWN;
    // Rule 5. The caller places this cue at his own position, so it is a bearing, not just a sting.
    this.onAudioEvent("search");
  }

  private findReplacePoint(playerPosition: pc.Vec3): pc.Vec3 | null {
    const cameraPosition = this.camera.getPosition();
    const playerChest = playerPosition.clone();
    playerChest.y += 1.2;
    for (let ring = REPLACE_MIN_DISTANCE; ring <= REPLACE_MAX_DISTANCE; ring += 1.5) {
      for (let i = 0; i < 24; i += 1) {
        const angle = (i / 24) * Math.PI * 2;
        const candidate = new pc.Vec3(
          playerPosition.x + Math.cos(angle) * ring,
          this.hipY(playerPosition.x + Math.cos(angle) * ring, playerPosition.z + Math.sin(angle) * ring),
          playerPosition.z + Math.sin(angle) * ring
        );
        if (this.insideGeometry(candidate)) continue;
        // Not-in-solid is not the same as somewhere he can stand: a candidate past the records
        // room's back wall is in open void, passes insideGeometry and leaves him stranded outside
        // the level. Require a floor collider under his feet.
        const floor = supportHeight(this.colliders, candidate.x, candidate.z, STALKER_RADIUS, candidate.y - 0.9);
        if (floor === null || Math.abs(floor - (candidate.y - 0.95)) > 0.4) continue;
        // A clear straight walk from the candidate to the player: his mover is straight-line, so
        // a spot behind a wall is a spot he can never leave. Tested along the floor, at knee height.
        const walkFrom = candidate.clone(); walkFrom.y -= 0.5;
        const walkTo = playerPosition.clone(); walkTo.y = walkFrom.y;
        const walkLine = walkTo.clone().sub(walkFrom);
        const walkLength = walkLine.length();
        if (walkLength < 0.001) continue;
        walkLine.normalize();
        if (raycastBoxes(walkFrom, walkLine, walkLength, this.colliders) !== null) continue;
        // Rule 4: a wall between him and the player, so he is not in the room the player is in.
        // Kept: dropping it let him replace repeatedly in the same open corridor (measured: back to
        // 9 m every time he closed to 4.6 m, never reaching the attack).
        const toCandidate = candidate.clone().sub(playerChest);
        const length = toCandidate.length();
        if (length < 0.001) continue;
        toCandidate.normalize();
        if (raycastBoxes(playerChest, toCandidate, length, this.colliders) === null) continue;
        // Rule 2: and the camera cannot see the point either, from where it is standing now.
        const toPoint = candidate.clone().sub(cameraPosition);
        const sight = toPoint.length();
        if (sight < 0.001) continue;
        toPoint.normalize();
        if (raycastBoxes(cameraPosition, toPoint, sight, this.colliders) === null) continue;
        return candidate;
      }
    }
    return null;
  }

  /** Does a body of his width and height fit here at all? */
  private insideGeometry(position: pc.Vec3): boolean {
    const feet = position.y - 0.9;
    const head = position.y + 0.9;
    return this.colliders.some((box) =>
      position.x > box.min.x - STALKER_RADIUS && position.x < box.max.x + STALKER_RADIUS &&
      position.z > box.min.z - STALKER_RADIUS && position.z < box.max.z + STALKER_RADIUS &&
      feet < box.max.y && head > box.min.y
    );
  }

  private moveToward(target: pc.Vec3, speed: number, dt: number, stopDistance = 0.08): void {
    const position = this.stalker.getPosition().clone();
    const direction = target.clone().sub(position);
    direction.y = 0;
    const distance = direction.length();
    if (distance <= stopDistance) return;
    const requested = Math.min(speed * dt, distance - stopDistance);
    direction.normalize();

    // A riser is a step, not a wall: when the floor ahead is up to 0.4 m higher (one tread is
    // 0.178), test the body at the height it will stand at, the same step rule the player uses.
    // Look 0.35 m ahead (one frame is 2.8 cm and stays on the same tread) and sample the whole
    // body radius: a body on a tread touches the higher tread behind it, and that box spans the
    // passage, blocking every direction until the body is lifted to it.
    const look = Math.max(requested, 0.35);
    const aheadFloor = levelFloorAt(position.x + direction.x * look, position.z + direction.z * look);
    const hereFloor = levelFloorAt(position.x, position.z);
    let aroundFloor = aheadFloor;
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      aroundFloor = Math.max(aroundFloor, levelFloorAt(position.x + Math.cos(a) * STALKER_RADIUS, position.z + Math.sin(a) * STALKER_RADIUS));
    }
    const climb = Math.max(0, aroundFloor - hereFloor);
    const stepping = climb > 0 && climb <= 0.4 ? climb : 0;
    const feet = position.y - 0.9 + stepping;
    const head = position.y + 0.9 + stepping;
    const before = position.clone();
    resolveMovement(position, direction.clone().mulScalar(requested), STALKER_RADIUS, feet, head, this.colliders);
    let travelled = before.distance(position);

    // A body pressed against geometry is not a body that has given up.
    //
    // resolveMovement tests the candidate position, not the step, so one wall face within the body
    // radius can refuse every candidate that would keep the body where it is. This is NOT what
    // stopped the stalker - that was his stop distance, and he is measured clear of all 181
    // colliders - but it is the recorded failure mode of two of the director's creatures, and he
    // walks the same resolver. When the step is eaten, spend the same distance sideways.
    if (travelled < requested * 0.35 && this.slideRemaining <= 0) {
      const side = this.pickSlideSide(position, direction, requested, feet, head);
      if (side !== 0) {
        this.slideSide = side;
        this.slideRemaining = 0.3;
      }
    }
    if (this.slideRemaining > 0 && travelled < requested * 0.35) {
      this.slideRemaining = Math.max(0, this.slideRemaining - dt);
      const slid = before.clone();
      const sideways = new pc.Vec3(-direction.z, 0, direction.x).mulScalar(requested * this.slideSide);
      resolveMovement(slid, sideways, STALKER_RADIUS, feet, head, this.colliders);
      const slidDistance = slid.distance(before);
      if (slidDistance > travelled) {
        position.copy(slid);
        travelled = slidDistance;
      } else {
        this.slideRemaining = 0;
      }
    }

    position.y = this.hipY(position.x, position.z);
    this.stalker.setPosition(position);
    this.stalker.lookAt(target.x, position.y, target.z);
    this.animateStride(dt, speed);
  }

  /** Which way round the obstruction has room: +1 right, -1 left, 0 when both faces are shut. */
  private pickSlideSide(position: pc.Vec3, direction: pc.Vec3, requested: number, feet: number, head: number): number {
    const probe = (sign: number): number => {
      const start = position.clone();
      const delta = new pc.Vec3(-direction.z, 0, direction.x).mulScalar(requested * sign);
      resolveMovement(start, delta, STALKER_RADIUS, feet, head, this.colliders);
      return start.distance(position);
    };
    const right = probe(1);
    const left = probe(-1);
    if (right < 1e-4 && left < 1e-4) return 0;
    return right >= left ? 1 : -1;
  }

  /** Procedural body motion keeps the graybox enemy readable without an external rig. */
  private animateStride(dt: number, speed: number): void {
    if (document.documentElement.dataset.reducedMotion === "true") return;
    const running = speed > RUN_SPEED;
    this.animationTime += dt * (running ? 9.5 : 4.2);
    const position = this.stalker.getPosition().clone();
    position.y = this.hipY(position.x, position.z) + Math.abs(Math.sin(this.animationTime)) * (running ? 0.085 : 0.035);
    this.stalker.setPosition(position);
    const angles = this.stalker.getEulerAngles().clone();
    this.stalker.setEulerAngles(angles.x, angles.y, Math.sin(this.animationTime * 0.5) * (running ? 5 : 2));
  }

  private animateStunned(dt: number): void {
    if (document.documentElement.dataset.reducedMotion === "true") return;
    this.animationTime += dt * 3;
    const angles = this.stalker.getEulerAngles().clone();
    this.stalker.setEulerAngles(angles.x, angles.y, Math.sin(this.animationTime) * 2.5);
  }

  private hasLineOfSight(): boolean {
    const origin = this.stalker.getPosition().clone();
    origin.y += 0.62;
    const target = this.player.getPosition().clone();
    target.y += 0.75;
    const direction = target.clone().sub(origin);
    const distance = direction.length();
    if (distance < 0.001) return true;
    direction.normalize();
    return raycastBoxes(origin, direction, distance, this.colliders) === null;
  }

  private setState(state: StalkerState): void {
    if (this.state === state) return;
    this.state = state;
    this.refreshState();
    if (state === "chase" || state === "investigate" || state === "search" || state === "stunned") {
      this.onAudioEvent(state);
    }
  }

  private refreshState(): void {
    if (!this.status) return;
    const labels: Record<StalkerState, string> = {
      dormant: "الوحش: ساكن", patrol: "الوحش: بيلف", investigate: "الوحش: بيدوّر",
      chase: "الوحش: بيجري وراك", search: "الوحش: بيفتّش", stunned: "الوحش: مصدوم"
    };
    this.status.textContent = labels[this.state];
  }

  private setThreat(message: string): void {
    if (!this.threat) return;
    this.threat.hidden = false;
    this.threat.textContent = message;
  }
}
