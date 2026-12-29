import { AudioEngine } from "./AudioEngine";
import { atSpeedScale } from "./MovementModel";

/**
 * Footsteps that know what the player is standing on and how fast he is going.
 *
 * The surface comes from the level's floor plan, not from a guess: the corridor and the exit
 * vestibule are tile, the wards, service passage and undercroft are concrete, the generator
 * room is steel grating, the laundry floor is wet tile and the records room and control room
 * are carpet over concrete. Each surface is synthesised from its own material recipe, so the
 * four families are distinguishable with the screen off.
 *
 * Steps are driven by distance travelled, not by a timer, so they stay in sync with the
 * character at any speed and stop when he does.
 */

export type FootSurface = "tile" | "concrete" | "metal" | "grating" | "carpet" | "wet-tile";

export interface SurfaceZone {
  surface: FootSurface;
  label: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Floor plan of the playable level, in level space. Later zones win over earlier ones. */
export const SURFACE_ZONES: SurfaceZone[] = [
  { surface: "concrete", label: "ward (west)", minX: -8.9, maxX: -1.9, minZ: -15, maxZ: 15 },
  { surface: "concrete", label: "ward (east)", minX: 1.9, maxX: 8.9, minZ: -15, maxZ: 15 },
  { surface: "tile", label: "main corridor", minX: -1.9, maxX: 1.9, minZ: -15, maxZ: 15 },
  { surface: "concrete", label: "service passage", minX: -2.1, maxX: 2.1, minZ: -23.2, maxZ: -15.3 },
  { surface: "concrete", label: "undercroft corridor", minX: -2.1, maxX: 2.1, minZ: -37.9, maxZ: -23.2 },
  { surface: "wet-tile", label: "laundry", minX: -11.1, maxX: -2.1, minZ: -33.4, maxZ: -26.6 },
  { surface: "carpet", label: "records and isolation", minX: 2.1, maxX: 10.1, minZ: -37.5, maxZ: -31.8 },
  { surface: "carpet", label: "control sublevel", minX: 5.1, maxX: 13.1, minZ: -48.8, maxZ: -41.5 },
  { surface: "grating", label: "generator room", minX: -5.1, maxX: 5.1, minZ: -48.8, maxZ: -37.7 },
  { surface: "tile", label: "exit vestibule", minX: -2.6, maxX: 2.6, minZ: -54.6, maxZ: -48.8 },
  // The garage was the one room the table did not declare, so its floor was the default rather
  // than a decision: right today, wrong the day anyone changes the default, and invisible from
  // inside the room because you cannot hear the absence of a surface. Bounds are GrayboxLevel's
  // own GARAGE rectangle and the surface is the one its floor slab is built from.
  { surface: "concrete", label: "garage", minX: -14.1, maxX: -2.1, minZ: -27.0, maxZ: -18.0 }
];

export function surfaceAt(x: number, z: number): FootSurface {
  let surface: FootSurface = "concrete";
  for (const zone of SURFACE_ZONES) {
    if (x >= zone.minX && x <= zone.maxX && z >= zone.minZ && z <= zone.maxZ) surface = zone.surface;
  }
  return surface;
}

/**
 * Stride length in metres: longer at a run, which is what makes the cadence read as speed.
 *
 * These are ground distance per step taken off the clips, not speeds, so they do not move with
 * WALK_SPEED: the walk clip covers 1.360 m per 1.333 s cycle over two steps, which is 0.68 m a
 * step. Steps are driven by distance travelled, so the rate falls out of the walk speed on its own
 * and stays on the clip's own cadence at any setting - 2.13 a second at 1.45, 1.91 at 1.30.
 */
const WALK_STRIDE = 0.6475;
const SPRINT_STRIDE = 1.3615;

/** Below this the player is not going anywhere. Baseline 0.12 m/s, scaled with the walk. */
const MOTION_SPEED = atSpeedScale(0.12);

export class FootstepSystem {
  private stride = 0;
  private leftFoot = true;
  private lastSurface: FootSurface = "concrete";
  private enabled = true;
  private strideScale = 1;

  constructor(private readonly engine: AudioEngine) {}

  get surface(): FootSurface {
    return this.lastSurface;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  /**
   * Shorten the stride, which shortens the interval between footfalls at the same speed.
   *
   * Carrying a body is carried by the feet: the same distance covered in shorter steps is both
   * slower and louder, and both of those are things the creatures already listen to. A stride
   * scale of 0.5 against a walk speed of 0.72 puts the interval at 0.69 of normal - about 30%
   * shorter, which is what the design asked for - without a second timer anywhere.
   */
  setStrideScale(scale: number): void {
    this.strideScale = Math.max(0.2, Math.min(2, scale));
  }

  /** Drop the accumulated distance, e.g. after a teleport, so he does not fire a step on arrival. */
  reset(): void {
    this.stride = 0;
  }

  update(dt: number, position: { x: number; z: number }, speed: number, sprintAmount: number, silent: boolean): void {
    if (!this.enabled || !this.engine.isReady) return;
    this.lastSurface = surfaceAt(position.x, position.z);
    if (silent || speed < MOTION_SPEED) {
      this.stride = 0;
      return;
    }
    const sprint = Math.max(0, Math.min(1, sprintAmount));
    const stride = (WALK_STRIDE + (SPRINT_STRIDE - WALK_STRIDE) * sprint) * this.strideScale;
    this.stride += speed * dt;
    if (this.stride < stride) return;
    this.stride -= stride;
    this.leftFoot = !this.leftFoot;
    this.step(this.lastSurface, 0.42 + 0.58 * sprint, this.leftFoot ? -0.16 : 0.16);
  }

  /** One footfall. Public so the capture harness can audition a surface without walking. */
  step(surface: FootSurface, intensity = 0.7, pan = 0): void {
    const ctx = this.engine.context;
    const bus = this.engine.bus("footsteps");
    if (!ctx || !bus) return;
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    panner.connect(bus);
    const level = Math.max(0.05, Math.min(1, intensity));
    switch (surface) {
      case "tile":
        this.click(panner, level, 0.045, 2600, 0.16);
        this.thud(panner, level, 96, 0.07, 0.2);
        this.ring(panner, level * 0.3, 3100, 0.05, 0.02);
        break;
      case "wet-tile":
        this.click(panner, level, 0.05, 2300, 0.18);
        this.thud(panner, level, 92, 0.08, 0.22);
        this.splash(panner, level * 0.5);
        break;
      case "concrete":
        this.click(panner, level * 0.7, 0.07, 900, 0.3);
        this.thud(panner, level, 82, 0.09, 0.26);
        break;
      case "carpet":
        this.click(panner, level * 0.45, 0.08, 420, 0.6);
        this.thud(panner, level * 0.7, 62, 0.06, 0.3);
        break;
      case "metal":
        this.ring(panner, level * 0.7, 1580, 0.3, 0.02);
        this.ring(panner, level * 0.5, 2430, 0.22, 0.03);
        this.click(panner, level, 0.03, 3200, 0.12);
        this.thud(panner, level, 120, 0.05, 0.16);
        break;
      case "grating":
        this.ring(panner, level * 0.65, 1420, 0.34, 0.02);
        this.ring(panner, level * 0.45, 2180, 0.26, 0.04);
        this.click(panner, level, 0.03, 3000, 0.14);
        this.thud(panner, level, 105, 0.06, 0.18);
        // A loose plate rattles a few milliseconds after the foot lands.
        window.setTimeout(() => this.click(panner, level * 0.5, 0.02, 2600, 0.1), 55);
        break;
    }
  }

  /** A short filtered noise transient: the contact itself. */
  private click(out: AudioNode, level: number, duration: number, cutoff: number, volume: number): void {
    const ctx = this.engine.context;
    const noise = this.engine.noise(0.5);
    if (!ctx || !noise) return;
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.playbackRate.value = 0.9 + Math.random() * 0.2;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = cutoff * (0.9 + Math.random() * 0.2);
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(level * volume, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    source.start(now, Math.random() * 0.3, duration + 0.02);
  }

  /** The body weight behind the contact. */
  private thud(out: AudioNode, level: number, frequency: number, duration: number, volume: number): void {
    const ctx = this.engine.context;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    osc.frequency.setValueAtTime(frequency * (0.92 + Math.random() * 0.16), now);
    osc.frequency.exponentialRampToValueAtTime(frequency * 0.6, now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(level * volume, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  /** The metallic or tiled ring that outlives the contact. */
  private ring(out: AudioNode, level: number, frequency: number, duration: number, volume: number): void {
    const ctx = this.engine.context;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    osc.frequency.setValueAtTime(frequency * (0.97 + Math.random() * 0.06), now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(level * volume, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  /** Water under the sole, in the laundry and the sluice. */
  private splash(out: AudioNode, level: number): void {
    const ctx = this.engine.context;
    const noise = this.engine.noise(0.5);
    if (!ctx || !noise) return;
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 0.8;
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    filter.frequency.setValueAtTime(2600, now);
    filter.frequency.exponentialRampToValueAtTime(900, now + 0.16);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(level * 0.12, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    source.start(now, Math.random() * 0.3, 0.22);
  }
}
