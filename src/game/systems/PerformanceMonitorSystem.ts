/** Lightweight frame-time telemetry for tuning the playable build on real devices. */
export class PerformanceMonitorSystem {
  private readonly element = document.querySelector<HTMLElement>("#performance-status");
  private elapsed = 0;
  private frames = 0;
  private slowWindows = 0;
  private lastFps = 0;

  update(dt: number): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    this.elapsed += dt;
    this.frames += 1;
    if (this.elapsed < 1) return;

    this.lastFps = Math.round(this.frames / this.elapsed);
    if (this.lastFps < 30) this.slowWindows += 1;
    else this.slowWindows = Math.max(0, this.slowWindows - 1);
    const frameMs = 1000 / Math.max(1, this.lastFps);
    const quality = this.slowWindows >= 3 ? "PERFORMANCE WARNING" : this.lastFps < 50 ? "UNDER LOAD" : "STABLE";
    if (this.element) this.element.textContent = `PERFORMANCE: ${this.lastFps} FPS · ${frameMs.toFixed(1)} MS · ${quality}`;
    this.elapsed = 0;
    this.frames = 0;
  }

  destroy(): void {
    if (this.element) this.element.textContent = "";
  }
}
