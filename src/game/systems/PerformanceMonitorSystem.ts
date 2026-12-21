import { DEBUG_READOUTS } from "../debug";

/**
 * Lightweight frame-time telemetry for tuning the playable build on real devices.
 *
 * The frame rate itself is always measured: the render quality governor reads it. The line
 * in the status drawer is a tuning readout, so it is only shown in a debug session.
 */
export class PerformanceMonitorSystem {
  private readonly element = document.querySelector<HTMLElement>("#performance-status");
  private elapsed = 0;
  private frames = 0;
  private slowWindows = 0;
  private lastFps = 0;

  /** Frames per second over the last whole second, read by the render quality governor. */
  get fps(): number {
    return this.lastFps;
  }

  constructor() {
    if (this.element) this.element.hidden = !DEBUG_READOUTS;
  }

  update(dt: number): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    this.elapsed += dt;
    this.frames += 1;
    if (this.elapsed < 1) return;

    this.lastFps = Math.round(this.frames / this.elapsed);
    if (this.lastFps < 30) this.slowWindows += 1;
    else this.slowWindows = Math.max(0, this.slowWindows - 1);
    const frameMs = 1000 / Math.max(1, this.lastFps);
    const quality = this.slowWindows >= 3 ? "الأداء وحش" : this.lastFps < 50 ? "تحت الحمل" : "ثابت";
    if (this.element && DEBUG_READOUTS) {
      this.element.textContent = `الأداء: ${this.lastFps} إطار في الثانية · ${frameMs.toFixed(1)} مللي · ${quality}`;
    }
    this.elapsed = 0;
    this.frames = 0;
  }

  destroy(): void {
    if (this.element) this.element.textContent = "";
  }
}
