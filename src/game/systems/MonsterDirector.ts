import * as pc from "playcanvas";
import { resolveMovement, raycastBoxes, type BoxCollider } from "./Collision";
import { MONSTERS, type MonsterDefinition, type MonsterId } from "./MonsterRoster";
import { MonsterModelSystem, type MonsterMotion } from "./MonsterModelSystem";
import { MonsterVoices, type VoiceState } from "./MonsterVoices";

export type DirectorState = "asleep" | "present" | "notice" | "investigate" | "hunt" | "charge" | "recover" | "scare" | "recoil" | "retreat";

interface MonsterRuntime {
  definition: MonsterDefinition;
  entity: pc.Entity;
  state: DirectorState;
  timer: number;
  speed: number;
  lastCueAt: number;
  lastKnown: pc.Vec3;
  /** Seconds spent attempting a hunt with effectively no movement progress. */
  blockedFor: number;
  /** Capture-only: hold the creature still so a screenshot can be framed. */
  frozen: MonsterMotion | null;
}

export interface MonsterAwareness {
  playerHidden: boolean;
  playerRunning: boolean;
  flashlightOn: boolean;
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
  private readonly models: MonsterModelSystem;
  readonly voices = new MonsterVoices();
  private elapsed = 0;
  private readonly leash = 9;

  constructor(
    app: pc.Application,
    private readonly player: pc.Entity,
    private readonly camera: pc.Entity,
    private readonly colliders: BoxCollider[]
  ) {
    this.models = new MonsterModelSystem(app, MONSTERS);
    const entities = this.models.createEntities();
    for (const definition of MONSTERS) {
      const entity = entities.get(definition.id);
      if (!entity) continue;
      this.runtime.push({
        definition, entity, state: "asleep", timer: 0, speed: 0, lastCueAt: 0,
        lastKnown: new pc.Vec3(definition.spawn.x, 0, definition.spawn.z),
        blockedFor: 0,
        frozen: null
      });
    }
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

  /** Force a state for a capture or a scripted beat; gameplay never calls this. */
  force(id: MonsterId, state: DirectorState): void {
    const entry = this.runtime.find((item) => item.definition.id === id);
    if (!entry) return;
    this.enter(entry, state);
  }

  update(dt: number, awareness: MonsterAwareness = { playerHidden: false, playerRunning: false, flashlightOn: false }): void {
    const { playerHidden, playerRunning, flashlightOn } = awareness;
    this.elapsed += dt;
    const playerPosition = this.player.getPosition();
    const voices: VoiceState[] = [];

    for (const entry of this.runtime) {
      const definition = entry.definition;
      const position = entry.entity.getPosition();
      const distance = position.distance(playerPosition);
      const eye = position.clone();
      eye.y += definition.eyeHeight;
      const target = playerPosition.clone();
      target.y += 0.9;
      const canSee = !playerHidden && this.hasLineOfSight(eye, target);
      // The Nurse reacts to sustained running or a nearby active flashlight beyond direct sight.
      // This is a simple stimulus gate, not physical sound propagation; other creatures stay vision-led.
      const nurseStimulus = definition.id === "nurse" && !playerHidden &&
        distance <= (playerRunning ? 12 : flashlightOn ? 5 : 0);
      // Patient deception: it freezes while the player can clearly see it.
      const patientWatched = definition.id === "patient" && this.isPlayerWatching(entry);
      // The Crawler is repelled only by the actual forward flashlight cone, not by a global on/off flag.
      const crawlerIlluminated = definition.id === "crawler" && !playerHidden && flashlightOn && this.isInPlayerView(entry, 22, 12.5);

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

      // A hiding spot is a hard break in creature awareness, just like it is for the Stalker.
      // Active encounters retreat to their authored zone instead of chasing/scaring the hidden player.
      if (playerHidden && entry.state !== "asleep" && entry.state !== "retreat") {
        this.enter(entry, "retreat");
      }
      if (crawlerIlluminated && entry.state !== "asleep" && entry.state !== "retreat" && entry.state !== "recoil") {
        this.enter(entry, "recoil");
        this.dispatch("nightfall:monster-notice", definition, "الضوء رجّع الزاحف لورا — استغل اللحظة");
        this.voices.cue(definition.id, "notice");
      }

      switch (entry.state) {
        case "asleep":
          if (!playerHidden && distance <= definition.behavior.awakenRadius) {
            this.enter(entry, "present");
            this.voices.cue(definition.id, "calm");
          }
          break;
        case "present":
          if (distance <= definition.behavior.noticeRadius && canSee && !(definition.id === "patient" && patientWatched)) {
            entry.lastKnown.copy(playerPosition);
            entry.lastKnown.y = entry.entity.getPosition().y;
            this.enter(entry, "notice");
            this.dispatch("nightfall:monster-notice", definition, definition.id === "warden" ? "الغفير وقف — اتحرك قبل ما يندفع" : definition.threatLine);
            this.voices.cue(definition.id, "notice");
          } else if (nurseStimulus) {
            entry.lastKnown.copy(playerPosition);
            entry.lastKnown.y = entry.entity.getPosition().y;
            this.enter(entry, "investigate");
            this.dispatch("nightfall:monster-notice", definition, "الممرضة سمعت حركة — دورها جاي");
            this.voices.cue(definition.id, "notice");
          }
          break;
        case "investigate": {
          // The investigation window is a hard upper bound, even if collision keeps the Nurse from reaching the target.
          entry.timer -= dt;
          if (canSee && distance <= definition.behavior.noticeRadius) {
            entry.lastKnown.copy(playerPosition);
            entry.lastKnown.y = entry.entity.getPosition().y;
            this.enter(entry, "notice");
            this.dispatch("nightfall:monster-notice", definition, definition.threatLine);
            this.voices.cue(definition.id, "notice");
            break;
          }
          if (entry.timer <= 0) {
            this.enter(entry, "present");
            break;
          }
          this.face(entry, entry.lastKnown);
          const knownDistance = entry.entity.getPosition().distance(entry.lastKnown);
          if (knownDistance > 0.55) this.advance(entry, entry.lastKnown, definition.gait.patrolSpeed * 1.15, dt);
          break;
        }
        case "recoil": {
          const away = position.clone().sub(playerPosition);
          away.y = 0;
          if (away.length() < 0.001) away.set(0, 0, 1);
          away.normalize();
          if (crawlerIlluminated) {
            const escapePoint = position.clone().add(away.mulScalar(3.5));
            this.advance(entry, escapePoint, definition.gait.patrolSpeed * 1.8, dt);
            entry.timer = Math.max(entry.timer, 0.35);
          } else {
            entry.timer -= dt;
            if (entry.timer <= 0) this.enter(entry, "present");
          }
          if (this.leashPosition(entry, entry.entity.getPosition()) > this.leash) this.enter(entry, "retreat");
          break;
        }
        case "notice":
          if (definition.id === "patient" && patientWatched) {
            this.enter(entry, "present");
            break;
          }
          this.face(entry, playerPosition);
          entry.timer -= dt;
          if (definition.id === "warden") {
            if (distance > definition.behavior.noticeRadius * 1.4) {
              this.enter(entry, "present");
            } else if (entry.timer <= 0) {
              this.enter(entry, "charge");
              this.dispatch("nightfall:monster-notice", definition, "الغفير اندفع ناحية آخر مكان شافك فيه — ابعد عن خطه");
              this.voices.cue(definition.id, "hunt");
            }
            break;
          }
          if (distance <= definition.behavior.huntRadius || entry.timer <= 0) this.enter(entry, "hunt");
          if (distance > definition.behavior.noticeRadius * 1.4) this.enter(entry, "present");
          break;
        case "charge": {
          entry.timer -= dt;
          const targetDistance = entry.entity.getPosition().distance(entry.lastKnown);
          if (distance <= definition.behavior.scareRadius && canSee) {
            this.enter(entry, "scare");
            this.dispatch("nightfall:monster-scare", definition, definition.scareLine);
            this.voices.cue(definition.id, "scare");
            break;
          }
          if (targetDistance > 0.5 && entry.timer > 0) {
            this.advance(entry, entry.lastKnown, definition.gait.huntSpeed * 1.7, dt);
            if (this.leashPosition(entry, entry.entity.getPosition()) > this.leash) this.enter(entry, "retreat");
          } else {
            this.enter(entry, "recover");
          }
          break;
        }
        case "recover":
          entry.speed = 0;
          entry.timer -= dt;
          if (entry.timer <= 0) this.enter(entry, "present");
          break;
        case "hunt": {
          this.face(entry, playerPosition);
          const leashPosition = this.leashPosition(entry, position);
          const patientIsFrozen = definition.id === "patient" && patientWatched;
          if (distance > definition.behavior.scareRadius && !patientIsFrozen) {
            this.advance(entry, playerPosition, definition.gait.huntSpeed, dt);
            const minimumProgressSpeed = Math.max(0.16, definition.gait.huntSpeed * 0.08);
            if (entry.speed < minimumProgressSpeed) {
              entry.blockedFor += Math.min(Math.max(dt, 0), 0.1);
            } else {
              entry.blockedFor = 0;
            }
            if (entry.blockedFor >= 1.35) {
              entry.blockedFor = 0;
              this.enter(entry, "retreat");
              this.dispatch("nightfall:monster-notice", definition, "الوحش اتعطل عند العائق — استغل الفرصة وغيّر مكانك");
              this.voices.cue(definition.id, "calm");
              break;
            }
          } else if (patientIsFrozen) {
            entry.speed = 0;
            entry.blockedFor = 0;
          } else {
            entry.blockedFor = 0;
          }
          if (leashPosition > this.leash) {
            this.enter(entry, "retreat");
            break;
          }
          if (distance <= definition.behavior.scareRadius && canSee && !patientIsFrozen) {
            this.enter(entry, "scare");
            this.dispatch("nightfall:monster-scare", definition, definition.scareLine);
            this.voices.cue(definition.id, "scare");
          }
          if (distance > definition.behavior.huntRadius * 1.6) this.enter(entry, "retreat");
          break;
        }
        case "scare":
          entry.timer -= dt;
          if (entry.timer <= 0) this.enter(entry, "retreat");
          break;
        case "retreat": {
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

      const motion = definition.id === "patient" && patientWatched && entry.state === "hunt"
        ? "idle" : this.motionFor(entry);
      const speed = entry.state === "charge" ? definition.gait.huntSpeed * 1.7
        : entry.state === "hunt" ? (patientWatched && definition.id === "patient" ? 0 : definition.gait.huntSpeed)
          : entry.state === "retreat" || entry.state === "recoil" ? definition.gait.patrolSpeed
            : entry.state === "recover" ? 0 : entry.speed;
      this.models.setMotion(definition.id, motion, speed / Math.max(0.2, definition.gait.clipSpeedReference));

      voices.push({
        id: definition.id,
        position: position.clone(),
        motion: motion === "hunt" ? "hunt" : motion === "scare" ? "scare" : motion === "move" ? "move" : "idle",
        footfallInterval: definition.gait.footfallInterval,
        distance,
        active: entry.state !== "asleep"
      });
    }

    const cameraPosition = this.camera.getPosition().clone();
    cameraPosition.y -= 0.1;
    const forward = this.camera.forward.clone();
    const up = this.camera.up.clone();
    this.voices.setListener(cameraPosition, forward, up);
    this.voices.update(dt, voices);
    this.models.update(dt);
  }

  private motionFor(entry: MonsterRuntime): MonsterMotion {
    switch (entry.state) {
      case "hunt":
      case "charge":
        return "hunt";
      case "recover":
        return "idle";
      case "scare":
        return "scare";
      case "retreat":
        return "move";
      case "notice":
      case "investigate":
      case "recoil":
        return "move";
      case "present":
        return entry.definition.id === "nurse" || entry.definition.id === "warden" ? "move" : "idle";
      default:
        return "idle";
    }
  }

  private leashPosition(entry: MonsterRuntime, position: pc.Vec3): number {
    const home = new pc.Vec3(entry.definition.spawn.x, position.y, entry.definition.spawn.z);
    return position.distance(home);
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
    direction.normalize().mulScalar(Math.min(speed * dt, distance));
    const before = position.clone();
    resolveMovement(position, direction, 0.34, position.y + 0.2, position.y + entry.definition.eyeHeight, this.colliders);
    const moved = before.distance(position);
    entry.speed = moved / Math.max(dt, 1e-4);
    entry.entity.setPosition(position);
    this.face(entry, target);
  }

  private face(entry: MonsterRuntime, target: pc.Vec3): void {
    const position = entry.entity.getPosition();
    const dx = target.x - position.x;
    const dz = target.z - position.z;
    if (Math.abs(dx) < 1e-4 && Math.abs(dz) < 1e-4) return;
    // Authored facing is -Z, which is what PlayCanvas' lookAt already uses.
    entry.entity.lookAt(target.x, position.y, target.z);
  }

  private isPlayerWatching(entry: MonsterRuntime): boolean {
    return this.isInPlayerView(entry, 24, 32);
  }

  /** Uses the same camera-forward cone as the rendered 25-degree flashlight beam. */
  private isInPlayerView(entry: MonsterRuntime, range: number, halfAngleDegrees: number): boolean {
    const origin = this.camera.getPosition();
    const target = entry.entity.getPosition().clone();
    target.y += Math.min(entry.definition.eyeHeight * 0.7, 1.5);
    const toTarget = target.clone().sub(origin);
    const distance = toTarget.length();
    if (distance < 0.05 || distance > range) return false;
    const alignment = toTarget.normalize().dot(this.camera.forward.clone().normalize());
    if (alignment < Math.cos(halfAngleDegrees * Math.PI / 180)) return false;
    return this.hasLineOfSight(origin, target);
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
    if (state !== "hunt") entry.blockedFor = 0;
    const behavior = entry.definition.behavior;
    if (state === "notice") entry.timer = entry.definition.id === "warden" ? 1.5 : 1.1;
    if (state === "investigate") entry.timer = 5.0;
    if (state === "charge") {
      const distance = entry.entity.getPosition().distance(entry.lastKnown);
      entry.timer = Math.min(2.6, Math.max(0.9, distance / Math.max(1, entry.definition.gait.huntSpeed * 1.7) + 0.45));
    }
    if (state === "recover") entry.timer = 1.35;
    if (state === "recoil") entry.timer = 0.9;
    if (state === "scare") entry.timer = 1.4;
    if (state === "retreat") entry.timer = 2.2;
    if (state === "present") entry.timer = behavior.resetRadius * 0.1;
    entry.lastCueAt = this.elapsed;
  }

  private dispatch(name: string, definition: MonsterDefinition, line: string): void {
    window.dispatchEvent(new CustomEvent(name, {
      detail: { id: definition.id, name: definition.name, line, at: this.elapsed }
    }));
  }

  destroy(): void {
    this.voices.destroy();
    this.models.destroy();
  }
}
