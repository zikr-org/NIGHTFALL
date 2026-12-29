import * as pc from "playcanvas";
import type { StalkerState } from "./StalkerAISystem";
import "./breath-feedback.css";

/** What the atmosphere needs to know about the player's breath. */
export interface BreathFeedback {
  /** Breath left, 0..1. */
  stamina: number;
  /** Sprint is refused until breath recovers. */
  exhausted: boolean;
  /** The single lost step is happening now. */
  stumbling: boolean;
  /** Inside the warning window before breath runs out. */
  warning: boolean;
}

/** Breath level at which the vignette starts to close in. */
const WARN_STAMINA = 0.3;
/** Extra vignette opacity at empty breath, before the reduced-motion damping. */
const BREATH_OPACITY = 0.4;
/** Radius of the clear centre at rest and at empty breath, as a percentage. */
const INNER_REST = 46;
const INNER_EMPTY = 20;

/**
 * Film grain, and why it is a blended layer rather than a shader pass.
 *
 * The renderer has no grain effect, and a frame with a good grade still reads as a screenshot until
 * something breaks the perfect grid of pixels. Grain is that something, and it is the cheapest
 * effect in the game: a DOM layer with a tiled noise texture, no render target, no extra pass.
 *
 * THE BLEND MODE IS THE WHOLE POINT, AND THE AMPLITUDE COMES FROM THE IMAGE, NOT FROM A CONSTANT.
 * A plain translucent layer of speckle is a filter: it adds the same amount to every pixel, so on a
 * ward whose mean is 19 of 255 it adds six levels to a surface that has nineteen - a third of its
 * brightness, which is why uniform grain turns a dark room into television snow. `overlay` is
 * multiplicative: it computes 2 x base x blend under a dark base and rolls off over a light one, so
 * the grain is a fixed PROPORTION of whatever the frame is showing rather than a fixed number of
 * levels. That is also why this needs no per-room tuning: the blend derives its amplitude from the
 * image, and a room nobody has photographed cannot be tuned wrongly.
 *
 * The proportion is set by GRAIN_CONTRAST and GRAIN_OPACITY together - 2 x contrast/255/2 x opacity
 * - and the numbers below are 15%: on the ward's measured mean of 19 that is +-2.9 levels, on a
 * corridor at 60 it is +-9, on a lit mid-tone of 128 it is +-19, and on a near-white surface it
 * rolls back off to +-5. Compare 32% (contrast 150), which is what this shipped as for an hour: +-6
 * on the ward and +-41 on the mid-tone, which reads as noise rather than as film.
 *
 * IT DOES NOT MOVE. An animated grain fights the CAS sharpener on the same edges and the result is
 * crawling noise, which is the worst artefact a phone can show at 40 fps. A still grain over a
 * moving image reads as film; a crawling one reads as a broken encoder.
 *
 * The noise is generated here rather than shipped: 128x128 of mid-grey speckle from a fixed seed,
 * so it is identical every run and two frames can be compared against each other.
 */
const GRAIN_TILE = 128;
/** How much of the speckle shows. A taste dial, and the only number here worth changing. */
const GRAIN_OPACITY = 0.55;
/**
 * Half-amplitude of the speckle around mid-grey, 0..255. 70 with the opacity above is a 15%
 * modulation of whatever the frame is showing - the numbers are worked through in the comment
 * above, and the ward's own frame is the check rather than the input.
 */
const GRAIN_CONTRAST = 70;

/**
 * Subtle practical-light flicker and restrained threat vignette for the hospital corridor.
 *
 * The vignette is also the breath meter: there is no HUD bar for stamina, so the frame
 * edges close in as breath drains, pulse with the breathing, and hold while the player is
 * winded. Reduced Motion damps the amount and removes the pulse, leaving the breathing
 * audio to carry the state on its own.
 */
export class HorrorAtmosphereSystem {
  private readonly vignette = document.querySelector<HTMLElement>("#horror-vignette");
  private get reducedMotion(): boolean {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.reducedMotion === "true";
  }
  private readonly baseIntensity: number;
  private flickerRemaining = 0;
  private flickerPhase = 0;
  private nextAmbientFlicker = 9;
  private breathPhase = 0;
  private grain: HTMLElement | null = null;
  /** Multiplier on the breathing rate. The dhikr slows it: a man reciting breathes out. */
  public breathRateScale = 1;
  private lastOpacity = 0;

  constructor(private readonly flickerLight: pc.Entity) {
    this.baseIntensity = flickerLight.light?.intensity ?? 0.9;
    this.grain = this.ensureGrain();
  }

  /**
   * The grain layer: an element over the canvas, built once, with its texture generated into a
   * data URL. It is created here rather than in index.html so the effect is one module and cannot
   * be half-removed by editing the markup.
   */
  private ensureGrain(): HTMLElement | null {
    if (typeof document === "undefined") return null;
    let element = document.querySelector<HTMLElement>("#film-grain");
    if (!element) {
      element = document.createElement("div");
      element.id = "film-grain";
      element.setAttribute("aria-hidden", "true");
      document.body.appendChild(element);
    }
    const canvas = document.createElement("canvas");
    canvas.width = GRAIN_TILE;
    canvas.height = GRAIN_TILE;
    const context = canvas.getContext("2d");
    if (!context) return element;
    const image = context.createImageData(GRAIN_TILE, GRAIN_TILE);
    // A fixed seed: the same grain every run, so a frame can be compared with another frame.
    let seed = 0x9e3779b9;
    const next = (): number => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return (seed >>> 0) / 4294967296;
    };
    for (let i = 0; i < image.data.length; i += 4) {
      const value = Math.max(0, Math.min(255, Math.round(128 + (next() - 0.5) * GRAIN_CONTRAST)));
      image.data[i] = value;
      image.data[i + 1] = value;
      image.data[i + 2] = value;
      image.data[i + 3] = 255;
    }
    context.putImageData(image, 0, 0);
    element.style.backgroundImage = `url(${canvas.toDataURL("image/png")})`;
    element.style.backgroundSize = `${GRAIN_TILE}px ${GRAIN_TILE}px`;
    element.style.opacity = String(GRAIN_OPACITY);
    return element;
  }


  triggerFlicker(duration = 0.85): void {
    if (this.reducedMotion) return;
    this.flickerRemaining = Math.max(this.flickerRemaining, duration);
    this.flickerPhase = 0;
  }

  /** The grain layer, for tests and the dev handle: proves the effect exists and carries its
   *  settings, since a blend-mode layer cannot be read back from a frame. */
  get grainLayer(): HTMLElement | null {
    return this.grain;
  }

  /** Opacity the vignette is showing, for tests and the dev handle. */
  get vignetteOpacity(): number {
    return this.lastOpacity;
  }

  /**
   * `fear` is the dhikr/fear level from the merged tree; it lightens the vignette for a
   * calmer survivor. It is accepted here so the two branches merge without a signature
   * clash: the merged call passes fear and breath together.
   */
  update(dt: number, state: StalkerState, playerHidden: boolean, fear = 0, breath?: BreathFeedback): void {
    const light = this.flickerLight.light;
    if (!light) return;

    if (!this.reducedMotion) {
      if (this.flickerRemaining > 0) {
        this.flickerRemaining = Math.max(0, this.flickerRemaining - dt);
        this.flickerPhase += dt;
        const slot = Math.floor(this.flickerPhase * 13) % 6;
        const values = [0.12, 0.72, 0.04, 0.92, 0.18, 0.65];
        light.intensity = this.baseIntensity * values[slot];
      } else {
        this.nextAmbientFlicker -= dt;
        if (this.nextAmbientFlicker <= 0) {
          this.triggerFlicker(0.34);
          this.nextAmbientFlicker = 12 + Math.random() * 16;
        } else {
          light.intensity = this.baseIntensity;
        }
      }
    } else {
      light.intensity = this.baseIntensity;
    }

    if (!this.vignette) return;

    const threat = state === "chase" ? 0.26 : playerHidden ? 0.17 : 0.055;
    // Fear is visible: a calmer survivor sees a lighter vignette, never a heavier one.
    let opacity = Math.max(0.03, threat - Math.max(0, Math.min(1, fear)) * 0.06);

    if (breath) {
      const pressure = Math.max(0, Math.min(1, (WARN_STAMINA - breath.stamina) / WARN_STAMINA));
      const damp = this.reducedMotion ? 0.45 : 1;
      let extra = pressure * BREATH_OPACITY * damp;

      // A slow pulse tied to the breathing rate: the frame closes in and eases with each
      // breath. Reduced Motion keeps the amount but drops the movement.
      if (!this.reducedMotion) {
        this.breathPhase += dt * (1.6 + pressure * 2.4) * this.breathRateScale;
        extra += pressure * 0.09 * (0.5 + 0.5 * Math.sin(this.breathPhase * Math.PI * 2));
      }
      if (breath.exhausted) extra = Math.max(extra, 0.3 * damp);
      if (breath.stumbling) extra += 0.06 * damp;
      opacity = Math.min(0.78, opacity + extra);

      // The centre closes in as well as darkening: opacity alone reads as a dimmer frame,
      // a shrinking clear area reads as tunnel vision.
      const squeeze = breath.exhausted ? 1 : pressure;
      const inner = INNER_REST - (INNER_REST - INNER_EMPTY) * squeeze * (this.reducedMotion ? 0.4 : 1);
      this.vignette.style.setProperty("--nf-vignette-inner", `${inner.toFixed(1)}%`);
    }

    this.lastOpacity = opacity;
    this.vignette.style.opacity = String(opacity);
  }

  destroy(): void {
    if (this.flickerLight.light) this.flickerLight.light.intensity = this.baseIntensity;
    if (this.vignette) this.vignette.style.opacity = "0";
  }
}
