import type * as pc from "playcanvas";

/**
 * The on-screen frame readout: FPS, draw calls, the shadow share of them, and the worst frame in
 * the window, in Arabic.
 *
 * It exists because every performance number in this project's notes was taken on a desktop box
 * under SwiftShader, and the only measurement that decides whether any of it worked is a screenshot
 * from the phone that hitches. So it has to survive a screenshot: a solid bar with large digits at
 * the top of the frame, not a debug overlay that blends into a dark corridor.
 *
 * The worst-frame figure is the one that matters. A mean over frames that alternate between cheap
 * and expensive is exactly the number that hid the shadow square wave for a whole night: 324 and
 * 1091 average to something that describes neither. If the readout's worst frame sits close to its
 * best, the hitch is gone whatever the FPS says.
 */
export class PerfReadout {
  private readonly root = document.querySelector<HTMLElement>("#perf-readout");
  private readonly fpsEl = document.querySelector<HTMLElement>("#perf-fps");
  private readonly drawEl = document.querySelector<HTMLElement>("#perf-draws");
  private readonly worstEl = document.querySelector<HTMLElement>("#perf-worst");
  private elapsed = 0;
  private frames = 0;
  private worstMs = 0;

  /** Window length in seconds. Half a second reads as steady to the eye without lagging a change. */
  private static readonly WINDOW = 0.5;

  update(dt: number, app: pc.Application): void {
    if (!this.root) return;
    if (!Number.isFinite(dt) || dt <= 0) return;
    this.elapsed += dt;
    this.frames += 1;
    this.worstMs = Math.max(this.worstMs, dt * 1000);
    if (this.elapsed < PerfReadout.WINDOW) return;

    const fps = this.frames / this.elapsed;
    const stats = app.stats;
    const total = stats?.drawCalls?.total ?? 0;
    const shadow = stats?.drawCalls?.shadow ?? 0;
    const device = app.graphicsDevice;

    if (this.fpsEl) this.fpsEl.textContent = `الإطارات: ${fps.toFixed(0)} في الثانية`;
    if (this.drawEl) this.drawEl.textContent = `الرسم: ${total} (الظل ${shadow}) · المقاس: ${device.width}×${device.height}`;
    if (this.worstEl) this.worstEl.textContent = `أبطأ إطار: ${this.worstMs.toFixed(0)} مللي`;

    this.elapsed = 0;
    this.frames = 0;
    this.worstMs = 0;
  }
}
