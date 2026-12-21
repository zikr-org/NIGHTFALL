import type { ThirdPersonCamera } from "./ThirdPersonCamera";

/** Radius in CSS pixels that the stick knob can travel from its centre. */
const STICK_RADIUS = 52;
/** Drag distance in pixels that counts as a full-strength push. */
const STICK_DEAD_ZONE = 4;
/** Multiplier from pointer pixels to camera radians, matching the mouse look feel. */
const LOOK_SCALE = 0.0026;

/**
 * Coarse-pointer controls: a left virtual stick for movement and a right drag surface for
 * looking. Built entirely from DOM elements so it needs no assets, and it stays out of the
 * way on fine pointers.
 */
export class TouchControlsSystem {
  private readonly root = document.createElement("div");
  private readonly stick = document.createElement("div");
  private readonly knob = document.createElement("div");
  private readonly look = document.createElement("div");

  private stickPointer: number | null = null;
  private lookPointer: number | null = null;
  private lastLookX = 0;
  private lastLookY = 0;
  private forward = 0;
  private strafe = 0;
  private active = false;

  constructor(private readonly camera: ThirdPersonCamera) {
    this.active = matchMedia("(pointer: coarse)").matches;

    this.root.id = "touch-virtual-controls";
    this.root.setAttribute("aria-hidden", "true");
    Object.assign(this.root.style, {
      position: "fixed",
      inset: "0",
      zIndex: "3",
      pointerEvents: "none",
      touchAction: "none",
      display: this.active ? "block" : "none"
    } satisfies Partial<CSSStyleDeclaration>);

    Object.assign(this.look.style, {
      position: "absolute",
      inset: "0",
      pointerEvents: "auto",
      touchAction: "none"
    } satisfies Partial<CSSStyleDeclaration>);

    Object.assign(this.stick.style, {
      position: "absolute",
      left: "20px",
      bottom: "118px",
      width: "128px",
      height: "128px",
      borderRadius: "50%",
      border: "1px solid rgba(220, 230, 238, 0.32)",
      background: "rgba(8, 12, 17, 0.34)",
      pointerEvents: "auto",
      touchAction: "none",
      // Above the #touch-controls button row so the stick never loses touches to it.
      zIndex: "6",
      display: "grid",
      placeItems: "center"
    } satisfies Partial<CSSStyleDeclaration>);

    Object.assign(this.knob.style, {
      width: "52px",
      height: "52px",
      borderRadius: "50%",
      border: "1px solid rgba(220, 230, 238, 0.5)",
      background: "rgba(150, 183, 194, 0.35)",
      transform: "translate(0px, 0px)"
    } satisfies Partial<CSSStyleDeclaration>);

    this.stick.appendChild(this.knob);
    this.root.append(this.look, this.stick);
    document.body.appendChild(this.root);

    this.stick.addEventListener("pointerdown", this.handleStickDown);
    this.stick.addEventListener("pointermove", this.handleStickMove);
    this.stick.addEventListener("pointerup", this.handleStickUp);
    this.stick.addEventListener("pointercancel", this.handleStickUp);
    this.look.addEventListener("pointerdown", this.handleLookDown);
    this.look.addEventListener("pointermove", this.handleLookMove);
    this.look.addEventListener("pointerup", this.handleLookUp);
    this.look.addEventListener("pointercancel", this.handleLookUp);
    window.addEventListener("pointerdown", this.handleFirstTouch, { capture: true });
  }

  /** Normalised forward input, 1 = full push away from the player. */
  get moveForward(): number {
    return this.forward;
  }

  /** Normalised strafe input, 1 = full push to the right. */
  get moveStrafe(): number {
    return this.strafe;
  }

  /** True while the stick is pushed close to its rim, used for running. */
  get isRunning(): boolean {
    return Math.hypot(this.forward, this.strafe) > 0.85;
  }

  get isActive(): boolean {
    return this.active;
  }

  destroy(): void {
    this.stick.removeEventListener("pointerdown", this.handleStickDown);
    this.stick.removeEventListener("pointermove", this.handleStickMove);
    this.stick.removeEventListener("pointerup", this.handleStickUp);
    this.stick.removeEventListener("pointercancel", this.handleStickUp);
    this.look.removeEventListener("pointerdown", this.handleLookDown);
    this.look.removeEventListener("pointermove", this.handleLookMove);
    this.look.removeEventListener("pointerup", this.handleLookUp);
    this.look.removeEventListener("pointercancel", this.handleLookUp);
    window.removeEventListener("pointerdown", this.handleFirstTouch, { capture: true });
    this.root.remove();
  }

  /** Hybrid devices only report a fine pointer until the first touch, so enable on demand. */
  private readonly handleFirstTouch = (event: PointerEvent): void => {
    if (this.active || event.pointerType !== "touch") return;
    this.active = true;
    this.root.style.display = "block";
  };

  private readonly handleStickDown = (event: PointerEvent): void => {
    event.preventDefault();
    event.stopPropagation();
    this.stickPointer = event.pointerId;
    this.stick.setPointerCapture?.(event.pointerId);
    this.applyStick(event);
  };

  private readonly handleStickMove = (event: PointerEvent): void => {
    if (this.stickPointer !== event.pointerId) return;
    event.preventDefault();
    this.applyStick(event);
  };

  private readonly handleStickUp = (event: PointerEvent): void => {
    if (this.stickPointer !== event.pointerId) return;
    event.preventDefault();
    this.stickPointer = null;
    this.forward = 0;
    this.strafe = 0;
    this.knob.style.transform = "translate(0px, 0px)";
  };

  private readonly handleLookDown = (event: PointerEvent): void => {
    event.preventDefault();
    this.lookPointer = event.pointerId;
    this.lastLookX = event.clientX;
    this.lastLookY = event.clientY;
    this.look.setPointerCapture?.(event.pointerId);
  };

  private readonly handleLookMove = (event: PointerEvent): void => {
    if (this.lookPointer !== event.pointerId) return;
    event.preventDefault();
    const dx = event.clientX - this.lastLookX;
    const dy = event.clientY - this.lastLookY;
    this.lastLookX = event.clientX;
    this.lastLookY = event.clientY;
    this.camera.applyLook(-dx * LOOK_SCALE, -dy * LOOK_SCALE);
  };

  private readonly handleLookUp = (event: PointerEvent): void => {
    if (this.lookPointer !== event.pointerId) return;
    event.preventDefault();
    this.lookPointer = null;
  };

  private applyStick(event: PointerEvent): void {
    const rect = this.stick.getBoundingClientRect();
    const centreX = rect.left + rect.width / 2;
    const centreY = rect.top + rect.height / 2;
    let dx = event.clientX - centreX;
    let dy = event.clientY - centreY;
    const distance = Math.hypot(dx, dy);
    if (distance > STICK_RADIUS) {
      dx = (dx / distance) * STICK_RADIUS;
      dy = (dy / distance) * STICK_RADIUS;
    }
    this.knob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;

    const magnitude = Math.hypot(dx, dy);
    if (magnitude < STICK_DEAD_ZONE) {
      this.forward = 0;
      this.strafe = 0;
      return;
    }
    // Screen up (negative dy) is forward.
    this.forward = -dy / STICK_RADIUS;
    this.strafe = dx / STICK_RADIUS;
  }
}
