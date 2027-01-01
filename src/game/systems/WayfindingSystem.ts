/**
 * WHERE THE OBJECTIVE IS, FROM WHEREVER HE IS STANDING.
 *
 * The game told him what to do in words - «دوّر على مفتاح الخدمة في محطة التمريض» - and left him to
 * work out which way that was, in a dark building with three corridor volumes and two floors. A
 * player who does not already know the building reads that as the game being broken, which is
 * exactly how he read the silent locked door before it was given a line.
 *
 * This is the second channel: a bearing tape under the objective line. It answers one question -
 * which way do I turn - and it answers it from any position the player can stand in.
 *
 * Why a tape, and not the alternatives that were on the table:
 *  - A floating marker over the world is the thing he calls cheap. A diamond hanging in a hospital
 *    corridor is a quest game; this is not one.
 *  - An in-hand map needs a texture, a hand, a pose and a panel, covers the middle of the frame
 *    while it is read, and still leaves the player to derive the turn from it.
 *  - A torch cue dies with the torch battery, which is a state this game has on purpose: the
 *    wayfinding would fail exactly when the player is lost in the dark.
 *  - A screen-edge glow carries no readable bearing, is confused with the damage vignette at the
 *    edges, and cannot be measured in a frame.
 * The tape is the only one of those that states a direction the player can act on, in a form a
 * photograph can prove.
 *
 * Two things it deliberately does not do.
 *
 * It never points at a creature. It points at the objective and at nothing else - if something is
 * standing beside the objective, the player finds that out by walking there, not by reading the
 * HUD. There is no threat channel here and there must never be one.
 *
 * It is not the only way to know where to go. The corridor's signs, the door tells and the
 * objective line all stay; this answers "which way", it does not replace the building.
 */
import { bidiNumber } from "./bidiNumber";

export interface Waypoint {
  x: number;
  z: number;
  /** The objective's floor height in metres, against the player's feet. */
  floor: number;
}

/**
 * Half the tape's span, in radians.
 *
 * 60 degrees a side, wider than the camera's own 29-degree half-angle, so the marker is already
 * travelling across the tape before the objective leaves the screen. A tape that only moves once
 * the thing is off-screen teaches the player nothing while he can still see it.
 */
const TAPE_HALF_ANGLE = (Math.PI * 60) / 180;

/** Below this, two heights are the same floor. A stair tread in this building is 0.267 m. */
const SAME_FLOOR = 0.8;

/**
 * How often the strip is re-derived, in seconds.
 *
 * Ten times a second: smooth enough that the marker reads as tracking the turn, and a tenth of the
 * cost of writing four DOM properties on every rendered frame on a phone.
 */
const REFRESH = 0.1;

export class WayfindingSystem {
  private readonly root = document.querySelector<HTMLElement>("#bearing");
  private readonly mark = document.querySelector<HTMLElement>("#bearing-mark");
  private readonly distance = document.querySelector<HTMLElement>("#bearing-distance");
  private readonly floor = document.querySelector<HTMLElement>("#bearing-floor");
  private clock = REFRESH;
  private lastKey = "";

  /**
   * @param dt       frame time, seconds
   * @param target   the active objective's world point, or null when the chain is finished
   * @param from     the player's own position (its y is the middle of his body)
   * @param forward  the direction the camera looks, world space, any length
   * @param eyeHeight his full height, so his feet can be found from the middle of him
   */
  update(
    dt: number,
    target: Waypoint | null,
    from: { x: number; y: number; z: number },
    forward: { x: number; z: number },
    eyeHeight: number
  ): void {
    if (!this.root) return;
    if (!target) {
      if (!this.root.hidden) this.root.hidden = true;
      this.lastKey = "";
      return;
    }
    if (this.root.hidden) this.root.hidden = false;

    // A new step is shown on the frame it changes, not up to a tenth of a second later.
    const key = `${target.x},${target.z},${target.floor}`;
    this.clock += dt;
    if (key === this.lastKey && this.clock < REFRESH) return;
    this.clock = 0;
    this.lastKey = key;

    const dx = target.x - from.x;
    const dz = target.z - from.z;
    const span = Math.hypot(dx, dz);
    const flat = Math.hypot(forward.x, forward.z);

    let angle = 0;
    if (span > 1e-4 && flat > 1e-4) {
      const fx = forward.x / flat;
      const fz = forward.z / flat;
      // Right of forward, in this engine's axes: forward is -Z at yaw 0, right is +X.
      const rx = -fz;
      const rz = fx;
      const along = (dx / span) * fx + (dz / span) * fz;
      const side = (dx / span) * rx + (dz / span) * rz;
      // Positive is his right, which is also the screen's right, in a right-to-left document.
      angle = Math.atan2(side, along);
    }

    const state = Math.abs(angle) <= TAPE_HALF_ANGLE ? "ahead" : angle > 0 ? "right" : "left";
    const clamped = Math.max(-1, Math.min(1, angle / TAPE_HALF_ANGLE));
    if (this.mark) this.mark.style.left = (50 + clamped * 50).toFixed(2) + "%";
    if (this.root.dataset.state !== state) this.root.dataset.state = state;

    const feet = from.y - eyeHeight / 2;
    const floorDelta = target.floor - feet;
    const otherFloor = Math.abs(floorDelta) > SAME_FLOOR;
    if (this.floor) {
      this.floor.textContent = otherFloor ? (floorDelta < 0 ? "تحت" : "فوق") : "";
      this.floor.hidden = !otherFloor;
    }
    if (this.distance) {
      // Metres, on the flat. A bearing is a horizontal idea, so a distance measured through the
      // floor would argue with the arrow beside it. The digits are isolated: a bare number in an
      // Arabic run is reordered against the word beside it (see bidiNumber).
      this.distance.innerHTML = bidiNumber(Math.max(1, Math.round(span))) + " م";
    }
    // The separator only exists when there is a second thing to separate.
    this.root.dataset.floor = otherFloor ? (floorDelta < 0 ? "below" : "above") : "same";
  }

  destroy(): void {
    if (this.root) this.root.hidden = true;
  }
}
