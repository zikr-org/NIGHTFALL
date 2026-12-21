import * as pc from "playcanvas";
import type { StalkerState } from "./StalkerAISystem";

/** Subtle practical-light flicker and restrained threat vignette for the hospital corridor. */
export class HorrorAtmosphereSystem {
  private readonly vignette = document.querySelector<HTMLElement>("#horror-vignette");
  private get reducedMotion(): boolean {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.reducedMotion === "true";
  }
  private readonly baseIntensity: number;
  private flickerRemaining = 0;
  private flickerPhase = 0;
  private nextAmbientFlicker = 9;

  constructor(private readonly flickerLight: pc.Entity) {
    this.baseIntensity = flickerLight.light?.intensity ?? 0.9;
  }

  triggerFlicker(duration = 0.85): void {
    if (this.reducedMotion) return;
    this.flickerRemaining = Math.max(this.flickerRemaining, duration);
    this.flickerPhase = 0;
  }

  update(dt: number, state: StalkerState, playerHidden: boolean, fear = 0): void {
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

    if (this.vignette) {
      const base = state === "chase" ? 0.26 : playerHidden ? 0.17 : 0.055;
      // Fear is visible: a calmer survivor sees a lighter vignette, never a heavier one.
      const opacity = Math.max(0.03, base - Math.max(0, Math.min(1, fear)) * 0.06);
      this.vignette.style.opacity = String(opacity);
    }
  }

  destroy(): void {
    if (this.flickerLight.light) this.flickerLight.light.intensity = this.baseIntensity;
    if (this.vignette) this.vignette.style.opacity = "0";
  }
}
