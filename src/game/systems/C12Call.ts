import * as pc from "playcanvas";

/**
 * The C-12 call: the thing that has been ringing in an empty room since the first minute.
 *
 * The documents give the player the facts separately. The shift log says the call comes back
 * after it is silenced. The transfer manifest says bed C-12 went down to the laundry. What no
 * document can give him is the room: a ward with no bed in it and a handset still on its cord.
 * The call is the thread that ties the two together, and it is also the last line of the game,
 * which is why it has one rule of its own: it goes dead when the exit door opens, on every path,
 * whether or not the player ever touched it. Otherwise the ending would claim something that did
 * not happen to a player who never went near the panel.
 *
 * States, in order, and nothing else belongs in this machine:
 *   lit      - ringing once every RING_SECONDS, the panel face lit.
 *   silenced - the player pressed it. Dark and quiet for RELIGHT_SECONDS.
 *   relit    - it came back on its own. Rings once, and the strip line is shown if he is near.
 *   dead     - the second press, or the exit door. Never rings again and nothing is said.
 */

const RING_SECONDS = 6;
const RELIGHT_SECONDS = 8;

export type C12State = "lit" | "silenced" | "relit" | "dead";

export interface C12Hooks {
  /** The bell, once. */
  ring: () => void;
  /** The panel's own short beep, when the player presses it. */
  beepFirst: () => void;
  beepFinal: () => void;
  /** Shown when it relights by itself, and only if he is close enough to have heard it. */
  onRelit: () => void;
  /**
   * The relight itself, whether or not he is close enough to see the panel. A set-piece hung on
   * the light coming back must not depend on where he happens to be standing when it does.
   */
  onRelight: () => void;
  /** True while the player is within earshot of the panel. */
  isNear: () => boolean;
}

export class C12Call {
  private state: C12State = "lit";
  private ringIn = RING_SECONDS;
  private relightIn = 0;
  private presses = 0;

  constructor(
    private readonly app: pc.Application,
    private readonly panel: pc.Entity,
    private readonly face: pc.StandardMaterial,
    private readonly hooks: C12Hooks
  ) {
    this.paint();
  }

  get currentState(): C12State {
    return this.state;
  }

  get isDead(): boolean {
    return this.state === "dead";
  }

  /** The player pressed the panel. First press silences it; the second one ends it. */
  silence(): void {
    if (this.state === "dead") return;
    this.presses += 1;
    if (this.presses === 1) {
      this.state = "silenced";
      this.relightIn = RELIGHT_SECONDS;
      this.ringIn = 0;
      this.hooks.beepFirst();
    } else {
      this.state = "dead";
      this.relightIn = 0;
      this.hooks.beepFinal();
    }
    this.paint();
  }

  /**
   * The rule the ending depends on. Called when the exit door opens, on every path.
   */
  kill(): void {
    if (this.state === "dead") return;
    this.state = "dead";
    this.relightIn = 0;
    this.paint();
  }

  update(dt: number): void {
    if (this.state === "dead") return;

    if (this.state === "silenced") {
      this.relightIn -= dt;
      if (this.relightIn <= 0) {
        this.state = "relit";
        this.ringIn = RING_SECONDS;
        this.hooks.ring();
        this.hooks.onRelight();
        if (this.hooks.isNear()) this.hooks.onRelit();
        this.paint();
      }
      return;
    }

    this.ringIn -= dt;
    if (this.ringIn <= 0) {
      this.ringIn = RING_SECONDS;
      this.hooks.ring();
    }
  }

  /** One lit face and one dark face, and nothing else says anything. */
  private paint(): void {
    const lit = this.state === "lit" || this.state === "relit";
    this.face.emissive = lit ? new pc.Color(0.72, 0.12, 0.1) : new pc.Color(0.04, 0.02, 0.02);
    this.face.emissiveIntensity = lit ? 1 : 0;
    this.face.update();
    if (this.panel.enabled === false) this.panel.enabled = true;
    void this.app;
  }
}
