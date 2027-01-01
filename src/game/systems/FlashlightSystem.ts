import * as pc from "playcanvas";

/**
 * The torch: a camera-mounted spotlight with a finite battery and two beams.
 * The light component's native beam points along local -Y, so it is rotated
 * 90 degrees around X to align with the camera's local -Z view direction.
 *
 * Two intensities, because a corridor and a room want different light. Narrow-bright is the
 * default: a tight cone that reaches further and costs more charge. Wide-soft is dimmer, shorter
 * and cheaper, for reading a room rather than finding a doorway. The HUD reports the drain in
 * percentage points per second for the beam that is on, so the cost of the choice is visible
 * rather than something the player finds out by going dark.
 */
export interface BeamPreset {
  readonly id: "narrow" | "wide";
  readonly label: string;
  readonly intensity: number;
  readonly range: number;
  readonly innerConeAngle: number;
  readonly outerConeAngle: number;
  /** Percentage points of charge per second of continuous use. */
  readonly drainPerSecond: number;
}

const BEAMS: Record<BeamPreset["id"], BeamPreset> = {
  narrow: {
    id: "narrow",
    label: "شعاع ضيق",
    // 5.4 put the corridor wall in the beam at 1.2 scene-linear with 89% of the sampled window clipped,
    // and clipped a 0.90 albedo card at every distance from 1.5 m to 4 m. 3.6 was the local half of
    // the exposure cut. 2.8 is the second cut, made when the corridor's own fittings came back on and
    // the torch was still the brightest thing in a lit room: at 3.6 the far door went to pure white,
    // a blob with no edges, and a torch has to rake a surface rather than floodlight it.
    // Measured on the corridor pose, torch on, at the far door: bloom was not the cause (disabling
    // it changed the frame by nothing at all), the beam was. At 2.8, 0.175% of the frame sat at or
    // above 250 and the door was a soft white patch; at 1.8 that falls to 0.013% and the door reads
    // as a door with a pool of light on it. The wide beam scales with it, 1.3 to 0.85, so the
    // choice between the two presets stays "tight and bright against wide and soft".
    // 1.8 -> 2.0 WITH THE RANGE CUT 17 -> 12 AND THE PENUMBRA WIDENED 8 -> 14 DEGREES (9/17 ->
    // 8/22). A linear falloff barely decays: at 1.8/17 the beam still delivers 1.48 at 3 m and 0.74
    // at 10 m, so it is a disc that reaches the far doorway rather than a torch. Holding the 3 m
    // value (2.0 x (1 - 3/12) = 1.50) and cutting the range halves the 10 m value (0.33), and the
    // wider cone turns the rim from a ring into a falloff. Measured on a wall at 2 m: peak 210 both
    // ways, no clipping either way, p99 128 -> 138, mean 61.4 -> 65.5.
    intensity: 2.0,
    // The range is the far-field dial and the near field does not notice it. 21 was set when the
    // corridor's fittings were buried and the torch had to carry 20 m on its own. With the fittings
    // working, 17 keeps the beam off the far doorway that was clipping while the floor three metres
    // from the camera is unchanged.
    range: 12,
    innerConeAngle: 8,
    outerConeAngle: 22,
    drainPerSecond: 0.32
  },
  wide: {
    id: "wide",
    label: "شعاع واسع",
    // Kept at two thirds of the narrow beam's new level, so the choice between the presets is still
    // "tight and bright" against "wide and soft" and not a choice between two dim beams.
    intensity: 0.85,
    range: 12,
    innerConeAngle: 22,
    outerConeAngle: 40,
    drainPerSecond: 0.2
  }
};

const DEFAULT_BEAM: BeamPreset["id"] = "narrow";


/**
 * The torch's own falloff, as a projected cookie.
 *
 * A spot's penumbra is a linear ramp in angle between the inner and outer cone, so the only way to
 * soften the edge with angles is to widen the cone - and widening it was measured to flood the
 * room (12/34 lit 82.6% of a ward frame against 29.9% at 9/17, 16/44 lit 99.3%) without making the
 * boundary any softer in screen space. A cookie does the job the cone cannot: a bright core, a long
 * shoulder, and a rim that reaches black before the cone does. The rim is wobbled by a few percent
 * so the boundary is not a perfect circle, and only by a few percent, because anything stronger
 * reads as a texture artefact rather than as a reflector.
 */
function createTorchCookie(app: pc.Application): pc.Texture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  const texture = new pc.Texture(app.graphicsDevice, {
    width: size,
    height: size,
    mipmaps: true,
    minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR,
    magFilter: pc.FILTER_LINEAR,
    addressU: pc.ADDRESS_CLAMP_TO_EDGE,
    addressV: pc.ADDRESS_CLAMP_TO_EDGE,
    anisotropy: 4
  });
  if (!context) return texture;

  context.fillStyle = "#000";
  context.fillRect(0, 0, size, size);
  // The rim, wobbled by three harmonics of a few percent each.
  const radius = (angle: number): number => size * 0.5 * (1 + 0.035 * Math.sin(angle * 3 + 0.7) + 0.018 * Math.sin(angle * 5 + 2.1));
  context.beginPath();
  for (let i = 0; i <= 240; i += 1) {
    const angle = (i / 240) * Math.PI * 2;
    const r = radius(angle);
    const x = size * 0.5 + Math.cos(angle) * r;
    const y = size * 0.5 + Math.sin(angle) * r;
    if (i === 0) context.moveTo(x, y); else context.lineTo(x, y);
  }
  context.closePath();
  context.clip();
  // Core to a third of the radius, then a long shoulder, then black before the cone's edge.
  const gradient = context.createRadialGradient(size * 0.5, size * 0.5, 0, size * 0.5, size * 0.5, size * 0.5);
  gradient.addColorStop(0.0, "#ffffff");
  gradient.addColorStop(0.34, "#f4f4f4");
  gradient.addColorStop(0.58, "#9a9a9a");
  gradient.addColorStop(0.78, "#3c3c3c");
  gradient.addColorStop(1.0, "#000000");
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  texture.setSource(canvas);
  return texture;
}

export class FlashlightSystem {
  private readonly keyboard?: pc.Keyboard;
  private readonly beam: pc.Entity;
  private nearField!: pc.Entity;
  private readonly statusElement = document.querySelector<HTMLElement>("#flashlight-status");
  private readonly toggleButton = document.querySelector<HTMLButtonElement>("#flashlight-action");

  private owned = false;
  private active = false;
  private suppressed = false;
  private charge = 0;
  private beamMode: BeamPreset["id"] = DEFAULT_BEAM;
  private lastStatus = "";

  private readonly handleCycle = (): void => {
    this.cycle();
    this.refreshHud();
    // The switch is the player's most-used input and his only tool: it has to be audible.
    this.onCycle?.(this.isOn);
  };

  constructor(app: pc.Application, camera: pc.Entity, private readonly onCycle?: (on: boolean) => void) {
    this.keyboard = app.keyboard ?? undefined;

    const preset = this.preset;
    this.beam = new pc.Entity("PlayerFlashlightBeam");
    this.beam.addComponent("light", {
      type: "spot",
      color: new pc.Color(0.82, 0.9, 1),
      intensity: preset.intensity,
      range: preset.range,
      innerConeAngle: preset.innerConeAngle,
      outerConeAngle: preset.outerConeAngle,
      // Linear, not inverse-square. A torch held at arm's length from a door leaf is the one place
      // inverse-square is wrong for a game: the leaf sits a fifth of a metre from the lens and
      // renders as a white rectangle with no material on it, which is what the doorway frame showed.
      // Linear falloff keeps the near field finite and costs nothing in the mid range, where the
      // intensity carries it. Its cost is the far field: a linear ramp only reaches zero at the
      // range, so the range - not the intensity - is what decides how far the beam can clip.
      falloffMode: pc.LIGHTFALLOFF_LINEAR,
      // A torch that cannot cast a shadow is a torch whose light goes through walls, and the
      // whole design of this game is a dark corridor and one beam. The tier decides the cost:
      // RenderQuality turns this off at the low tier and leaves it on where a phone actually runs.
      castShadows: true,
      // Per-light bias, because the global 0.05 / 0.03 in RenderQuality is tuned for the
      // corridor's big flat walls and this beam is a narrow spot held at arm's length. Measured
      // on the ward dado from the doorway: at 0.05 / 0.03 the tile band under the beam carried
      // horizontal stripes with a row ripple of 59.6 - the beam self-shadowing across its own
      // grazing surface - and at 0.02 / 0.06 the same frame measured 0.12. The stripes were never
      // the tile rows and never the normal map; they were shadow acne on a surface the spot was
      // hitting at a shallow angle.
      shadowBias: 0.02,
      normalOffsetBias: 0.06
    });
    // The cookie is the falloff; the cone is only the extent it is projected into. The outer cone
    // is widened a little past the narrow preset so the cookie's dark rim lands inside the cone
    // instead of being cut off by it. Intensity and drain are untouched.
    const component = this.beam.light as (pc.LightComponent & {
      light?: { cookie: pc.Texture | null; cookiesEnabled: boolean };
    }) | null;
    const light = component?.light;
    if (light) {
      light.cookie = createTorchCookie(app);
      light.cookiesEnabled = true;
      const scene = app.scene as pc.Scene & { lighting?: { cookiesEnabled?: boolean } };
      if (scene.lighting) scene.lighting.cookiesEnabled = true;
    }
    this.beam.setLocalPosition(0, -0.08, -0.18);
    this.beam.setLocalEulerAngles(90, 0, 0);
    camera.addChild(this.beam);
    this.beam.enabled = false;

    // The near field. A torch held in a hand puts some light on the ground in front of the feet, and
    // this one did not: the spot starts at the lens and points forward, so the first metre and a
    // half of floor - the metre the player is about to step into - was outside its cone in every
    // room in the building. Measured from the corridor's north end at eye height with the torch on,
    // the near third of the frame sat at 18.7 mean with 20.2% of it below 15 while the far third sat
    // at 25.7.
    //
    // A second, small, downward omni that travels with the camera, reaches 2 m, casts nothing and is
    // deliberately weak. It is NOT a brighter torch: the forward cone is untouched, because the far
    // end of the corridor is the mood and this is only for the floor under his feet. Its reach is the
    // honest part - raise it and it stops being a torch and becomes a lamp.
    this.nearField = new pc.Entity("PlayerNearFieldLight");
    this.nearField.addComponent("light", {
      type: "omni",
      color: new pc.Color(0.82, 0.9, 1),
      intensity: 1.5,
      range: 2,
      falloffMode: pc.LIGHTFALLOFF_LINEAR,
      castShadows: false
    });
    this.nearField.setLocalPosition(0, -0.45, -0.25);
    camera.addChild(this.nearField);
    this.nearField.enabled = false;

    this.toggleButton?.addEventListener("click", this.handleCycle);
    this.refreshHud();
  }

  get hasFlashlight(): boolean {
    return this.owned;
  }

  get isOn(): boolean {
    return this.active;
  }

  get batteryPercent(): number {
    return Math.ceil(this.charge);
  }

  /** The beam that is selected, whether or not the torch is currently on. */
  get beamId(): BeamPreset["id"] {
    return this.beamMode;
  }

  private get preset(): BeamPreset {
    return BEAMS[this.beamMode];
  }

  /** Grants the flashlight once and initializes its first battery charge. */
  acquire(): boolean {
    if (this.owned) return false;

    this.owned = true;
    this.charge = 72;
    this.refreshHud();
    return true;
  }

  /** Restores flashlight ownership and charge from a checkpoint without turning it on. */
  restoreState(owned: boolean, charge: number): void {
    this.owned = owned;
    this.charge = owned && Number.isFinite(charge) ? Math.max(0, Math.min(100, charge)) : 0;
    this.active = false;
    this.beamMode = DEFAULT_BEAM;
    this.applyBeam();
    this.refreshHud();
  }

  /** Adds battery charge after clamping to the 100% capacity. */
  addCharge(amount: number): void {
    if (!this.owned || !Number.isFinite(amount) || amount <= 0) return;

    this.charge = Math.min(100, this.charge + amount);
    this.refreshHud();
  }

  setSuppressed(suppressed: boolean): void {
    this.suppressed = suppressed;
    if (suppressed) {
      this.active = false;
      this.beam.enabled = false;
    }
    this.refreshHud();
  }

  /**
   * One press moves the torch through its three states: off, narrow, wide, off. Switching on always
   * gives the default beam, so a player who left it wide does not have to remember to set it back.
   * The dock button and the F key both call this, so the button says what the key will do.
   */
  cycle(): void {
    if (this.suppressed || !this.owned || this.charge <= 0) {
      this.active = false;
      this.beam.enabled = false;
      this.refreshHud();
      return;
    }

    if (!this.active) {
      this.beamMode = DEFAULT_BEAM;
      this.active = true;
    } else if (this.beamMode === "narrow") {
      this.beamMode = "wide";
    } else {
      this.active = false;
    }

    this.applyBeam();
    this.refreshHud();
  }

  update(dt: number): void {
    // The key has to go through the same handler as the button, or one of them is silent.
    if (this.keyboard?.wasPressed(pc.KEY_F)) {
      this.handleCycle();
    }

    if (this.active) {
      this.charge = Math.max(0, this.charge - dt * this.preset.drainPerSecond);
      if (this.charge === 0) {
        this.active = false;
        this.beam.enabled = false;
        // It dies in his hand, and it has to say so.
        this.onCycle?.(false);
      }
    }

    // The near field lives and dies with the beam, checked every frame so there is one place that
    // decides whether the torch is on rather than four.
    if (this.nearField) this.nearField.enabled = this.beam.enabled;
    this.refreshHud();
  }

  destroy(): void {
    this.toggleButton?.removeEventListener("click", this.handleCycle);
    this.beam.destroy();
  }

  /** Point the light at the selected beam. The cone angles are what make the two beams different. */
  private applyBeam(): void {
    const preset = this.preset;
    if (this.beam.light) {
      this.beam.light.intensity = preset.intensity;
      this.beam.light.range = preset.range;
      this.beam.light.innerConeAngle = preset.innerConeAngle;
      this.beam.light.outerConeAngle = preset.outerConeAngle;
    }
    this.beam.enabled = this.active;
  }

  private refreshHud(): void {
    const preset = this.preset;
    const percent = Math.ceil(this.charge);
    const label = !this.owned
      ? "الكشاف: لسه ملقيتهوش"
      : this.active
        ? `الكشاف: شغال · ${preset.label} · البطارية ${percent}% · بتنقص ${preset.drainPerSecond.toFixed(2)}% في الثانية`
        : `الكشاف: مقفول · ${preset.label} · البطارية ${percent}% · بتنقص ${preset.drainPerSecond.toFixed(2)}% في الثانية`;

    if (label !== this.lastStatus && this.statusElement) {
      this.statusElement.textContent = label;
      this.lastStatus = label;
    }

    if (this.toggleButton) {
      this.toggleButton.disabled = !this.owned || this.charge <= 0 || this.suppressed;
      // The label is the next state, not the current one: off, then the wider beam, then off again.
      this.toggleButton.textContent = !this.active ? "شغّل الكشاف" : this.beamMode === "narrow" ? "شعاع أوسع" : "اقفل الكشاف";
      this.toggleButton.setAttribute("aria-pressed", String(this.active));
    }
  }
}
