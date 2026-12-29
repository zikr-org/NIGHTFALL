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
  /** Multiplier on the breathing rate. The dhikr slows it: a man reciting breathes out. */
  public breathRateScale = 1;
  private lastOpacity = 0;

  constructor(private readonly flickerLight: pc.Entity) {
    this.baseIntensity = flickerLight.light?.intensity ?? 0.9;
  }

  triggerFlicker(duration = 0.85): void {
    if (this.reducedMotion) return;
    this.flickerRemaining = Math.max(this.flickerRemaining, duration);
    this.flickerPhase = 0;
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
