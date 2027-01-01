import "./touch-controls.css";

export interface TouchMoveInput {
  /** -1 .. 1, positive is right. */
  strafe: number;
  /** -1 .. 1, positive is forward. */
  forward: number;
  sprint: boolean;
}

/** How far the thumb has to travel for full deflection, in CSS pixels. */
const STICK_RADIUS = 58;
/** Beyond this fraction of the radius the stick asks for a run. */
const SPRINT_THRESHOLD = 0.86;
/**
 * Radians of camera rotation per CSS pixel dragged on the look side.
 *
 * 0.0095 rad/px is 0.54 degrees per pixel: a thumb dragged the width of the look half of a
 * landscape phone (436 CSS px at 873x393) turns the view about 237 degrees, and a 100 px drag
 * turns it 54. At the old 0.0062 the same 100 px was 35 degrees and a full swipe was 155, which
 * is a thumb running out of screen before the view has come round - measured in
 * scripts/camera-feel-sim.mts.
 */
const LOOK_SENSITIVITY = 0.0095;
/**
 * How much of the horizontal sensitivity the vertical axis gets.
 *
 * The view's vertical travel is short - 44 degrees up against 35 down - and it is not linear in
 * the drag: 20 px of thumb moved the view 28.8 degrees in the first step. At the full horizontal
 * rate the up-look hit its stop after about 40 px, so the second half of an upward drag did
 * nothing at all. 0.45 spreads the same travel over about 80 px, which is a drag that keeps
 * answering the thumb instead of hitting a wall.
 */
const LOOK_PITCH_SCALE = 0.45;
/** Distance from the screen edges where the stick may not be placed. */
const STICK_EDGE_MARGIN = 8;
/** Clear space between the resting ring's bottom edge and the dock's top edge. */
// 16, not 8: the dock's buttons went to the 48 px thumb minimum, which ate the gap down to 4 px
// at 393x851 - a thumb sliding off the bottom of the stick landed on the torch and the corridor
// went dark while he was walking. A gap has to be bigger than a thumb's overshoot, not smaller.
const STICK_REST_GAP = 16;

/**
 * Thumbstick and camera-drag layer for touch devices.
 *
 * The stick is dynamic: it appears wherever the thumb lands inside the movement zone and
 * stays there for the length of the touch, which is far more forgiving than a fixed
 * stick on a phone. Movement and look use separate pointers, so dragging the camera with
 * the right thumb never cancels or re-aims the walk on the left.
 */
export class TouchControls {
  readonly moveInput: TouchMoveInput = { strafe: 0, forward: 0, sprint: false };
  /** Set by the camera: called with the pixel delta of a look drag. */
  onLook: (dx: number, dy: number) => void = () => undefined;

  private active: boolean;
  private root: HTMLDivElement | null = null;
  private stick: HTMLDivElement | null = null;
  private knob: HTMLDivElement | null = null;
  private movePointer: number | null = null;
  private lookPointer: number | null = null;
  private originX = 0;
  private originY = 0;
  private observer: ResizeObserver | null = null;
  private dockPoll = 0;
  private dockSignature = "";
  private layoutTimer = 0;
  private lastLookX = 0;
  private lastLookY = 0;

  constructor() {
    const forced = new URLSearchParams(window.location.search).has("touch");
    this.active = forced || window.matchMedia("(pointer: coarse)").matches;
    if (!this.active) {
      // A touchscreen laptop reports a fine pointer at startup and only proves it has a
      // touch screen when someone actually touches it. Adopt the first real touch.
      window.addEventListener("pointerdown", this.handleFirstTouch, { capture: true });
      return;
    }
    this.build();
  }

  get isActive(): boolean {
    return this.active;
  }

  /** Hybrid devices report a fine pointer until the first touch, so enable on demand. */
  private readonly handleFirstTouch = (event: PointerEvent): void => {
    if (this.active || event.pointerType !== "touch") return;
    this.active = true;
    window.removeEventListener("pointerdown", this.handleFirstTouch, { capture: true });
    this.build();
  };

  destroy(): void {
    this.observer?.disconnect();
    this.observer = null;
    if (this.dockPoll) window.clearInterval(this.dockPoll);
    this.dockPoll = 0;
    if (this.layoutTimer) window.clearTimeout(this.layoutTimer);
    this.layoutTimer = 0;
    window.removeEventListener("pointerdown", this.handleFirstTouch, { capture: true });
    window.removeEventListener("resize", this.handleResize);
    window.removeEventListener("orientationchange", this.handleResize);
    this.root?.remove();
    this.root = null;
    this.stick = null;
    this.knob = null;
    this.movePointer = null;
    this.lookPointer = null;
  }

  private build(): void {
    const root = document.createElement("div");
    root.id = "nf-touch";
    root.setAttribute("aria-hidden", "true");

    const moveZone = document.createElement("div");
    moveZone.className = "nf-touch__zone nf-touch__zone--move";

    const stick = document.createElement("div");
    stick.className = "nf-touch__stick";
    const ring = document.createElement("div");
    ring.className = "nf-touch__ring";
    const knob = document.createElement("div");
    knob.className = "nf-touch__knob";
    stick.append(ring, knob);

    const lookZone = document.createElement("div");
    lookZone.className = "nf-touch__zone nf-touch__zone--look";

    root.append(lookZone, moveZone);
    moveZone.append(stick);
    document.body.append(root);

    this.root = root;
    this.stick = stick;
    this.knob = knob;

    moveZone.addEventListener("pointerdown", this.handleMoveDown);
    moveZone.addEventListener("pointermove", this.handleMoveMove);
    moveZone.addEventListener("pointerup", this.handleMoveUp);
    moveZone.addEventListener("pointercancel", this.handleMoveUp);
    lookZone.addEventListener("pointerdown", this.handleLookDown);
    lookZone.addEventListener("pointermove", this.handleLookMove);
    lookZone.addEventListener("pointerup", this.handleLookUp);
    lookZone.addEventListener("pointercancel", this.handleLookUp);
    this.layout();
    // The HUD lays itself out after the game starts, so the dock's real height is not known
    // at this point. Re-measure on the next frame, again shortly after, and keep watching.
    requestAnimationFrame(() => this.layout());
    this.layoutTimer = window.setTimeout(() => this.layout(), 400);
    window.addEventListener("resize", this.handleResize);
    window.addEventListener("orientationchange", this.handleResize);

    const dock = document.querySelector<HTMLElement>("#touch-controls");
    if (dock && typeof ResizeObserver !== "undefined") {
      this.observer = new ResizeObserver(() => this.layout());
      this.observer.observe(dock);
    }
    // A dock that moves without changing size fires no ResizeObserver, so poll its rect.
    this.dockPoll = window.setInterval(() => this.checkDock(), 500);
  }

  private checkDock(): void {
    const dock = document.querySelector<HTMLElement>("#touch-controls");
    if (!dock) return;
    const rect = dock.getBoundingClientRect();
    const signature = `${Math.round(rect.top)}:${Math.round(rect.left)}:${Math.round(rect.width)}:${Math.round(rect.height)}`;
    if (signature === this.dockSignature) return;
    this.dockSignature = signature;
    this.layout();
  }

  private readonly handleResize = (): void => {
    this.layout();
  };

  /**
   * The movement zone sits above the HUD's action buttons instead of under them, so a
   * thumb on the stick never lands on INTERACT by accident. The strip is measured rather
   * than hard-coded, so it keeps working if the HUD moves its buttons.
   */
  private layout(): void {
    const moveZone = this.root?.querySelector<HTMLElement>(".nf-touch__zone--move");
    if (!moveZone) return;
    const actions = document.querySelector<HTMLElement>("#touch-controls");
    let offset = 0;
    if (actions && window.getComputedStyle(actions).display !== "none") {
      const rect = actions.getBoundingClientRect();
      // Only lift the zone when the action strip actually reaches into the lower left, and
      // never by more than the strip is tall: a full-height HUD grid must not shove the
      // stick to the middle of the screen.
      const reachesLeft = rect.left < window.innerWidth * 0.5;
      // Any strip whose top sits in the lower two thirds of the screen is a dock and has to
      // be cleared; anything starting higher is a full panel, and the cap keeps that sane.
      if (reachesLeft && rect.height > 0 && rect.top > window.innerHeight * 0.3) {
        offset = Math.min(220, Math.max(0, Math.round(window.innerHeight - rect.top + 2)));
      }
    }
    moveZone.style.bottom = `${offset}px`;
    moveZone.style.height = `${Math.min(300, Math.max(220, window.innerHeight * 0.46 - offset * 0.35))}px`;
    // Never yank the stick out from under a thumb that is already dragging.
    if (this.movePointer === null) this.restStick();
  }

  /**
   * Places the stick from a point in viewport coordinates.
   *
   * The stick is absolutely positioned inside the movement zone, so its left/top must be
   * expressed in the zone's own coordinates. Passing clientX/clientY straight through adds
   * the zone's offset twice and puts the control off the bottom of the screen.
   */
  private placeStick(clientX: number, clientY: number): void {
    const zone = this.root?.querySelector<HTMLElement>(".nf-touch__zone--move");
    const bounds = zone?.getBoundingClientRect();
    if (!bounds || !this.stick || bounds.width < 1 || bounds.height < 1) return;

    const half = STICK_RADIUS + 12;
    const maxX = Math.max(half, bounds.width - half);
    const maxY = Math.max(half, bounds.height - half);
    const localX = Math.min(Math.max(clientX - bounds.left, half), maxX);
    const localY = Math.min(Math.max(clientY - bounds.top, half), maxY);

    this.stick.style.left = `${Math.round(localX)}px`;
    this.stick.style.top = `${Math.round(localY)}px`;
    this.originX = bounds.left + localX;
    this.originY = bounds.top + localY;
  }

  private readonly handleMoveDown = (event: PointerEvent): void => {
    if (this.movePointer !== null) return;
    event.preventDefault();
    this.movePointer = event.pointerId;
    this.placeStick(event.clientX, event.clientY);
    this.stick?.classList.add("is-active");
    this.applyStick(0, 0);
    (event.target as HTMLElement).setPointerCapture?.(event.pointerId);
  };

  private readonly handleMoveMove = (event: PointerEvent): void => {
    if (event.pointerId !== this.movePointer) return;
    event.preventDefault();
    this.applyStick(event.clientX - this.originX, event.clientY - this.originY);
  };

  private readonly handleMoveUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.movePointer) return;
    this.movePointer = null;
    this.stick?.classList.remove("is-active");
    this.moveInput.strafe = 0;
    this.moveInput.forward = 0;
    this.moveInput.sprint = false;
    this.resetStickVisual();
    this.restStick();
  };

  private readonly handleLookDown = (event: PointerEvent): void => {
    if (this.lookPointer !== null) return;
    event.preventDefault();
    this.lookPointer = event.pointerId;
    this.lastLookX = event.clientX;
    this.lastLookY = event.clientY;
    (event.target as HTMLElement).setPointerCapture?.(event.pointerId);
  };

  private readonly handleLookMove = (event: PointerEvent): void => {
    if (event.pointerId !== this.lookPointer) return;
    event.preventDefault();
    const dx = event.clientX - this.lastLookX;
    const dy = event.clientY - this.lastLookY;
    this.lastLookX = event.clientX;
    this.lastLookY = event.clientY;
    if (dx !== 0 || dy !== 0) this.onLook(dx * LOOK_SENSITIVITY, dy * LOOK_SENSITIVITY * LOOK_PITCH_SCALE);
  };

  private readonly handleLookUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.lookPointer) return;
    this.lookPointer = null;
  };

  private applyStick(dx: number, dy: number): void {
    const length = Math.hypot(dx, dy);
    const clampedLength = Math.min(length, STICK_RADIUS);
    const nx = length > 0.001 ? (dx / length) * clampedLength : 0;
    const ny = length > 0.001 ? (dy / length) * clampedLength : 0;

    if (this.knob) {
      // The CSS margin already centres the knob; the transform is displacement only.
      this.knob.style.transform = `translate(${nx}px, ${ny}px)`;
    }

    const magnitude = clampedLength / STICK_RADIUS;
    if (magnitude < 0.06) {
      this.moveInput.strafe = 0;
      this.moveInput.forward = 0;
      this.moveInput.sprint = false;
      this.stick?.classList.remove("is-sprint");
      return;
    }

    this.moveInput.strafe = nx / STICK_RADIUS;
    this.moveInput.forward = -ny / STICK_RADIUS;
    this.moveInput.sprint = magnitude >= SPRINT_THRESHOLD;
    this.stick?.classList.toggle("is-sprint", this.moveInput.sprint);
  }

  private resetStickVisual(): void {
    if (this.knob) this.knob.style.transform = "translate(0px, 0px)";
    this.stick?.classList.remove("is-sprint");
  }

  /** Resting position, in the movement zone's own coordinates. */
  private restStick(): void {
    const zone = this.root?.querySelector<HTMLElement>(".nf-touch__zone--move");
    const bounds = zone?.getBoundingClientRect();
    if (!bounds || !this.stick || bounds.width < 1 || bounds.height < 1) return;

    const half = STICK_RADIUS + 12;
    const localX = half + STICK_EDGE_MARGIN;
    // THE RING'S BOTTOM EDGE IS WHAT CLEARS THE DOCK, so the resting place is placed from the
    // dock's top edge and not from the zone's height. Deriving it from the zone's height put the
    // ring's centre at 195 px in a 393 px viewport - the middle of the screen, where no thumb
    // rests - and still measured 84 px of clearance: an overlap cleared by lifting the control
    // 66 px further than it needed to go.
    const dock = document.getElementById("action-dock")?.getBoundingClientRect();
    const dockTop = dock && dock.height > 0 ? dock.top : bounds.bottom + STICK_REST_GAP;
    const ringBottom = dockTop - STICK_REST_GAP;
    const localY = Math.min(
      Math.max(half, bounds.height - STICK_RADIUS - 4),
      Math.max(half, Math.round(ringBottom - bounds.top - STICK_RADIUS))
    );
    this.stick.style.left = `${Math.round(localX)}px`;
    this.stick.style.top = `${Math.round(localY)}px`;
    this.originX = bounds.left + localX;
    this.originY = bounds.top + localY;
  }
}
