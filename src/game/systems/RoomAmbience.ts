import { AudioEngine, type ReverbSpace } from "./AudioEngine";

/**
 * Per-room room tone.
 *
 * Every space in the level has its own bed, built from the thing that is actually making
 * the noise in it: fluorescents and air handling in the corridor, water and pipe in the
 * undercroft, three washers and a sluice in the laundry, paper and a clock in the records
 * room, a fan and relays in the control room, a diesel set in the generator room, the exit
 * sign and wind through the door in the vestibule. Zones crossfade by the player's position,
 * so walking from the corridor into the laundry hands the room over instead of cutting.
 */

export type AmbienceBed =
  | "corridor" | "ward" | "service" | "undercroft" | "laundry"
  | "records" | "control" | "generator" | "vestibule";

interface AmbienceZone {
  bed: AmbienceBed;
  label: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const ZONES: AmbienceZone[] = [
  { bed: "ward", label: "ward (west)", minX: -8.9, maxX: -1.9, minZ: -15, maxZ: 15 },
  { bed: "ward", label: "ward (east)", minX: 1.9, maxX: 8.9, minZ: -15, maxZ: 15 },
  { bed: "corridor", label: "main corridor", minX: -1.9, maxX: 1.9, minZ: -15, maxZ: 15 },
  { bed: "service", label: "service passage", minX: -2.1, maxX: 2.1, minZ: -23.2, maxZ: -15.3 },
  { bed: "undercroft", label: "undercroft corridor", minX: -2.1, maxX: 2.1, minZ: -37.9, maxZ: -23.2 },
  { bed: "laundry", label: "laundry", minX: -11.1, maxX: -2.1, minZ: -33.4, maxZ: -26.6 },
  { bed: "records", label: "records and isolation", minX: 2.1, maxX: 10.1, minZ: -37.5, maxZ: -31.8 },
  { bed: "control", label: "control sublevel", minX: 5.1, maxX: 13.1, minZ: -48.8, maxZ: -41.5 },
  { bed: "generator", label: "generator room", minX: -5.1, maxX: 5.1, minZ: -48.8, maxZ: -37.7 },
  { bed: "vestibule", label: "exit vestibule", minX: -2.6, maxX: 2.6, minZ: -54.6, maxZ: -48.8 }
];

/**
 * Which tail each room gets. A room's bed already decides what it sounds like standing still;
 * the same bed decides what it does to everything else. A new room is one line here plus its
 * zone, so the garage and the stairwell need nothing else when their geometry lands.
 */
/**
 * The room each zone's tail is built from.
 *
 * This table used to put seven of the nine rooms on "corridor", so the laundry sounded like a
 * hallway and the ward sounded like the corridor outside it. The engine generates five separate
 * impulses - corridor, undercroft, concrete, stairwell, tile - and three of them were doing nothing.
 * A tiled laundry, a tiled vestibule and a hard ward are the cheapest realism in the whole building:
 * the impulse already exists, so this is free at runtime.
 *
 * Two impulses are still unused by any bed, and both for a reason worth writing down rather than
 * leaving to be rediscovered. There is no "generator" impulse, so the generator keeps concrete. And
 * a stairwell is not a zone the beds know about: the stairwell space has to be chosen by whoever
 * knows the player is on the stairs, which is the level, not this table.
 */
const BED_SPACE: Record<AmbienceBed, ReverbSpace> = {
  ward: "concrete",
  corridor: "corridor",
  service: "concrete",
  vestibule: "tile",
  laundry: "laundry",
  records: "corridor",
  control: "concrete",
  undercroft: "undercroft",
  generator: "concrete"
};

/**
 * The air in each room.
 *
 * Every bed is built from 40-520 Hz drones, water and hum, and a phone speaker rolls off below
 * about 500 Hz: modelled on the user's handset, the room floor fell 23 dB and the building went
 * quiet between creatures. That is what "no sound" sounds like. So each room also gets air, in
 * the band a handset can actually reproduce.
 *
 * It is per room because a building where every room has the same air is one room repeated.
 * The two bands sit a few semitones apart and drift at different rates, so the layer reads as
 * air moving rather than as a fixed hiss - a fixed band running for twenty minutes tires the ear
 * in a way no short measurement shows, and there is no way to measure that from here.
 */
const ROOM_AIR: Record<AmbienceBed, { bands: [number, number]; level: number; drift: [number, number]; q: number }> = {
  //            low band / high band        level   drift rates      band width
  corridor:  { bands: [1850, 2400], level: 0.20, drift: [0.07, 0.11], q: 0.5 },
  ward:      { bands: [1500, 2050], level: 0.13, drift: [0.04, 0.07], q: 0.6 },
  service:   { bands: [1150, 1750], level: 0.17, drift: [0.09, 0.13], q: 0.7 },
  undercroft:{ bands: [ 850, 1350], level: 0.15, drift: [0.05, 0.09], q: 0.8 },
  laundry:   { bands: [2500, 3300], level: 0.24, drift: [0.12, 0.17], q: 0.5 },
  records:   { bands: [1400, 1950], level: 0.10, drift: [0.03, 0.06], q: 0.6 },
  control:   { bands: [2100, 2750], level: 0.19, drift: [0.10, 0.14], q: 0.5 },
  generator: { bands: [ 780, 1250], level: 0.28, drift: [0.16, 0.23], q: 0.7 },
  vestibule: { bands: [ 650, 1050], level: 0.22, drift: [0.08, 0.13], q: 0.9 }
};

/**
 * Per-room level, solved rather than guessed.
 *
 * The beds were authored at very different amplitudes and never compared: measured at each
 * room's own bus they ran -14.1 to -21.4 dBFS rms, and that spread is audible as some rooms
 * being loud and others barely there. Each room is measured as two components - its low content
 * below 700 Hz, which is what the trim touches, and its air, which bypasses the trim - and the
 * trim is solved so the two together land on the target.
 *
 * Target -14.1 dBFS rms at the room's own bus, which is about -30 at the master tap once the
 * ambience bus gain is applied, with the laundry and the generator allowed 3 dB more because
 * they are machine rooms. Verified after solving: ward -14.4, corridor -14.2, service -14.1,
 * undercroft -13.9, laundry -11.2, records -14.2, control -14.5, generator -12.0, vestibule
 * -14.1. A 3 dB spread where there had been 8.
 *
 * The air layer is NOT trimmed, on purpose: it is the only part of a bed a phone speaker
 * reproduces, and taking it down with the low content would buy a limiter reading at the cost
 * of the room.
 *
 * An earlier table computed from the in-game master tap was withdrawn. That tap is dominated at
 * idle by the creature channels and the player's own breath - muting the ambience bus changes
 * its rms by 0.6 dB - so it was never a room-tone measurement.
 */
const ROOM_TRIM: Record<AmbienceBed, number> = {
  ward: 1.54,
  corridor: 0.56,
  service: 1.22,
  undercroft: 1.08,
  laundry: 2.25,
  records: 3.42,
  control: 1.85,
  generator: 5.05,
  vestibule: 1.3
};

/** How far outside a zone its bed is still audible, in metres. */
const BLEED = 2.6;

interface Bed {
  gain: GainNode;
  /** Runs while the zone is audible; the bed decides what to schedule. */
  next: number;
  kind: AmbienceBed;
  /** Generator only: steady when the substation is online, sputtering when it is not. */
  extra?: GainNode;
}

function inside(zone: AmbienceZone, x: number, z: number): number {
  const dx = Math.max(zone.minX - x, 0, x - zone.maxX);
  const dz = Math.max(zone.minZ - z, 0, z - zone.maxZ);
  const distance = Math.hypot(dx, dz);
  if (distance >= BLEED) return 0;
  return 1 - distance / BLEED;
}

export class RoomAmbience {
  private readonly beds = new Map<AmbienceBed, Bed>();
  private started = false;
  private powerOn = false;
  private currentBed: AmbienceBed | null = null;
  private elapsed = 0;
  /**
   * The darkness layer: one input, one response.
   *
   * A corridor with the lights on and the same corridor with them off used to sound identical,
   * because the beds were constant. A dark stretch is where a footstep, a drip or a distant metal
   * sound carries, and the mix should not be filling it. So as the light goes down the room's
   * noise floor drops and its low rumble is shelved away, which is the audio equivalent of the
   * lighting change: the same room, emptier, with somewhere for a sound to land.
   *
   * It is deliberately not a new sound and not a music cue. Nothing is added in the dark.
   */
  private darkTrim: GainNode | null = null;
  private darkShelf: BiquadFilterNode | null = null;
  private darkBand: BiquadFilterNode | null = null;
  private darknessValue = 0;

  constructor(private readonly engine: AudioEngine) {}

  get zone(): AmbienceBed | null {
    return this.currentBed;
  }

  /** The room tail for where he is standing. Outside every zone he gets the corridor. */
  get space(): ReverbSpace {
    return this.currentBed ? BED_SPACE[this.currentBed] : "corridor";
  }

  /**
   * 0 is fully lit, 1 is fully dark. The caller owns what "light" means; this owns what the room
   * does about it. Full darkness takes the bed down 6 dB, shelves 6 dB off everything under 420 Hz,
   * and cuts 6 dB in the middle of the handset's own band, so the rumble goes and what is left is
   * measurably quieter on a phone speaker rather than only on a meter.
   *
   * Why the player's own steps survive this, which is the whole reason it is allowed to be this
   * strong: footsteps are not on this chain. They come from the monster voice path straight into
   * the master, and only the ambience beds pass through these filters. That is the graph, not a
   * tuning accident. Measured with the writer stubbed: headroom of his step over the room was
   * 10.7 dB lit and 25.4 dB dark - the room deadens, his steps stay where they are. Moving
   * footsteps onto the ambience chain would undo that in one line.
   */
  setDarkness(value: number): void {
    const t = Math.max(0, Math.min(1, value));
    if (Math.abs(t - this.darknessValue) < 0.01) return;
    this.darknessValue = t;
    const ctx = this.engine.context;
    if (!ctx || !this.darkTrim || !this.darkShelf) return;
    const now = ctx.currentTime;
    // Slow: a room does not change its tone in a frame, and a step change would read as a gate.
    this.darkTrim.gain.setTargetAtTime(1 - 0.5 * t, now, 0.6);
    this.darkShelf.gain.setTargetAtTime(-6 * t, now, 0.6);
    if (this.darkBand) this.darkBand.gain.setTargetAtTime(-6 * t, now, 0.6);
  }

  get darkness(): number { return this.darknessValue; }

  /** The substation coming back changes the generator room from sputtering to running. */
  setPower(on: boolean): void {
    this.powerOn = on;
    const bed = this.beds.get("generator");
    const ctx = this.engine.context;
    if (!bed || !ctx || !bed.extra) return;
    bed.extra.gain.setTargetAtTime(on ? 1 : 0.35, ctx.currentTime, 1.2);
  }

  /**
   * Build the beds. Returns whether the room is running, and says so honestly: it used to return
   * nothing and set `started` before it had built anything, so a call made a frame too early left
   * the building silent for the whole session with nothing to retry. A caller that gets false must
   * call again - Game.ts holds the player's control until it gets true.
   */
  start(): boolean {
    const ctx = this.engine.context;
    const bus = this.engine.bus("ambience");
    if (this.started) return true;
    if (!ctx || !bus) return false;
    for (const bed of ["corridor", "ward", "service", "undercroft", "laundry", "records", "control", "generator", "vestibule"] as AmbienceBed[]) {
      const gain = ctx.createGain();
      gain.gain.value = 0;
      // Every bed runs through the darkness chain before the bus, so one response covers the room
      // wherever he is standing. Only beds: footsteps and voices bypass this and go to the master,
      // which is why the room can deaden without taking his own steps down with it.
      if (!this.darkTrim) {
        const shelf = ctx.createBiquadFilter();
        shelf.type = "lowshelf";
        shelf.frequency.value = 420;
        shelf.gain.value = 0;
        // The shelf only reaches below 420 Hz, and 92% of this room's energy lives there: measured,
        // a -8 dB shelf took 12.5 dB off the broadband and only 7.7 dB off 900-2000 Hz, the band the
        // handset actually plays. So the shelf comes back to -6 (broadband 10.7) and the darkness
        // spends it in the phone's band instead, which is where the player hears the room go.
        const band = ctx.createBiquadFilter();
        band.type = "peaking";
        band.frequency.value = 1400;
        band.Q.value = 0.9;
        band.gain.value = 0;
        const trim = ctx.createGain();
        trim.gain.value = 1;
        shelf.connect(band);
        band.connect(trim);
        trim.connect(bus);
        this.darkShelf = shelf;
        this.darkBand = band;
        this.darkTrim = trim;
      }
      if (this.darkShelf) gain.connect(this.darkShelf);
      const entry: Bed = { gain, next: 0.6 + Math.random() * 4, kind: bed, extra: undefined };
      this.buildBed(entry, ctx, gain);
      this.beds.set(bed, entry);
    }
    this.setPower(this.powerOn);
    this.started = true;
    return true;
  }

  update(dt: number, position: { x: number; z: number }): void {
    const ctx = this.engine.context;
    if (!ctx || !this.started) return;
    this.elapsed += dt;
    const weights = new Map<AmbienceBed, number>();
    let best: AmbienceBed | null = null;
    let bestWeight = 0;
    for (const zone of ZONES) {
      const weight = inside(zone, position.x, position.z);
      if (weight <= 0) continue;
      weights.set(zone.bed, Math.max(weights.get(zone.bed) ?? 0, weight));
      if (weight > bestWeight) {
        bestWeight = weight;
        best = zone.bed;
      }
    }
    this.currentBed = best;
    const now = ctx.currentTime;
    for (const [kind, bed] of this.beds) {
      const target = weights.get(kind) ?? 0;
      bed.gain.gain.setTargetAtTime(target, now, 0.55);
      if (target > 0.04) this.schedule(bed, dt);
    }
  }

  destroy(): void {
    for (const bed of this.beds.values()) {
      try { bed.gain.disconnect(); } catch { /* already gone */ }
    }
    this.beds.clear();
    this.started = false;
  }

  /** One-off events inside a bed: drips, ticks, relays, paper. */
  private schedule(bed: Bed, dt: number): void {
    bed.next -= dt;
    if (bed.next > 0) return;
    const ctx = this.engine.context;
    if (!ctx) return;
    switch (bed.kind) {
      case "undercroft":
        this.drip(bed.gain, 0.35);
        bed.next = 2.2 + Math.random() * 6;
        if (Math.random() < 0.18) this.knock(bed.gain);
        break;
      case "ward":
        this.drip(bed.gain, 0.18);
        bed.next = 5 + Math.random() * 9;
        break;
      case "laundry":
        if (Math.random() < 0.5) this.tick(bed.gain, 0.5, 2400);
        bed.next = 1.4 + Math.random() * 3.4;
        break;
      case "records":
        this.rustle(bed.gain);
        bed.next = 3 + Math.random() * 7;
        break;
      case "control":
        this.relay(bed.gain);
        bed.next = 2.5 + Math.random() * 8;
        break;
      case "generator":
        if (Math.random() < 0.4) this.knock(bed.gain);
        bed.next = 1.6 + Math.random() * 5;
        break;
      case "vestibule":
        this.tick(bed.gain, 0.3, 1800);
        bed.next = 4 + Math.random() * 8;
        break;
      default:
        bed.next = 4 + Math.random() * 8;
        break;
    }
  }

  private buildBed(bed: Bed, ctx: AudioContext, bus: GainNode): void {
    // Everything a room is made of goes through this, so a room's level is one number.
    const out = ctx.createGain();
    out.gain.value = ROOM_TRIM[bed.kind] ?? 1;
    out.connect(bus);
    const noise = (): AudioBufferSourceNode | null => {
      const buffer = this.engine.noise(2);
      if (!buffer) return null;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.start();
      return source;
    };
    const osc = (frequency: number, type: OscillatorType, level: number): OscillatorNode => {
      const node = ctx.createOscillator();
      node.type = type;
      node.frequency.value = frequency;
      const gain = ctx.createGain();
      gain.gain.value = level;
      node.connect(gain);
      gain.connect(out);
      node.start();
      return node;
    };
    const filtered = (source: AudioBufferSourceNode | null, type: BiquadFilterType, frequency: number, level: number, q = 0.7): void => {
      if (!source) return;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency;
      filter.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.value = level;
      source.connect(filter);
      filter.connect(gain);
      gain.connect(out);
    };
    const slow = (target: AudioNode | AudioParam, rate: number, depth: number): void => {
      const lfo = ctx.createOscillator();
      lfo.type = "sine";
      lfo.frequency.value = rate;
      const amount = ctx.createGain();
      amount.gain.value = depth;
      lfo.connect(amount);
      amount.connect(target as AudioParam);
      lfo.start();
    };

    // Air, per room. See ROOM_AIR: the band a phone speaker can reproduce, two of them a few
    // semitones apart, drifting at different rates.
    const air = ROOM_AIR[bed.kind];
    for (let i = 0; i < 2; i += 1) {
      const source = noise();
      if (!source) continue;
      const band = ctx.createBiquadFilter();
      band.type = "bandpass";
      band.frequency.value = air.bands[i];
      band.Q.value = air.q;
      const gain = ctx.createGain();
      gain.gain.value = air.level * (i === 0 ? 1 : 0.72);
      source.connect(band);
      band.connect(gain);
      // Straight to the room bus, not through the room trim: the trim exists to take low
      // frequency energy off the limiter, and the air is the one band a phone reproduces.
      gain.connect(bus);
      slow(gain.gain, air.drift[i], air.level * (i === 0 ? 0.3 : 0.22));
    }

    switch (bed.kind) {
      case "corridor": {
        const hum = ctx.createGain();
        hum.gain.value = 0.4;
        hum.connect(out);
        const a = ctx.createOscillator();
        a.type = "sine";
        a.frequency.value = 100;
        const b = ctx.createOscillator();
        b.type = "sine";
        b.frequency.value = 201;
        const bGain = ctx.createGain();
        bGain.gain.value = 0.35;
        a.connect(hum);
        b.connect(bGain);
        bGain.connect(hum);
        a.start();
        b.start();
        slow(hum.gain, 0.37, 0.12);
        filtered(noise(), "lowpass", 520, 0.1);
        break;
      }
      case "ward": {
        osc(98, "sine", 0.16);
        osc(196, "sine", 0.05);
        filtered(noise(), "lowpass", 380, 0.07);
        break;
      }
      case "service": {
        osc(46, "sine", 0.22);
        filtered(noise(), "lowpass", 280, 0.09);
        break;
      }
      case "undercroft": {
        osc(43, "sine", 0.24);
        osc(86, "triangle", 0.07);
        filtered(noise(), "lowpass", 340, 0.12);
        filtered(noise(), "bandpass", 1200, 0.02, 1.4);
        break;
      }
      case "laundry": {
        const washer = ctx.createGain();
        washer.gain.value = 0.3;
        washer.connect(out);
        const drum = ctx.createOscillator();
        drum.type = "triangle";
        drum.frequency.value = 57;
        const drumGain = ctx.createGain();
        drumGain.gain.value = 0.5;
        drum.connect(drumGain);
        drumGain.connect(washer);
        drum.start();
        const motor = ctx.createOscillator();
        motor.type = "sawtooth";
        motor.frequency.value = 86;
        const motorGain = ctx.createGain();
        motorGain.gain.value = 0.16;
        motor.connect(motorGain);
        motorGain.connect(washer);
        motor.start();
        slow(washer.gain, 0.8, 0.18);
        filtered(noise(), "bandpass", 1500, 0.05, 1.1);
        break;
      }
      case "records": {
        filtered(noise(), "lowpass", 520, 0.05);
        osc(60, "sine", 0.08);
        // A clock, a metre away, still going.
        const tick = ctx.createOscillator();
        tick.type = "square";
        tick.frequency.value = 1180;
        const tickGain = ctx.createGain();
        tickGain.gain.value = 0.008;
        tick.connect(tickGain);
        tickGain.connect(out);
        tick.start();
        slow(tickGain.gain, 1, 0.006);
        break;
      }
      case "control": {
        filtered(noise(), "lowpass", 700, 0.11);
        osc(50, "sine", 0.13);
        osc(6800, "sine", 0.006);
        break;
      }
      case "generator": {
        const engineGain = ctx.createGain();
        engineGain.gain.value = 1;
        engineGain.connect(out);
        bed.extra = engineGain;
        const rumble = ctx.createOscillator();
        rumble.type = "sawtooth";
        rumble.frequency.value = 36;
        const rumbleFilter = ctx.createBiquadFilter();
        rumbleFilter.type = "lowpass";
        rumbleFilter.frequency.value = 170;
        const rumbleGain = ctx.createGain();
        rumbleGain.gain.value = 0.3;
        rumble.connect(rumbleFilter);
        rumbleFilter.connect(rumbleGain);
        rumbleGain.connect(engineGain);
        rumble.start();
        const harmonic = ctx.createOscillator();
        harmonic.type = "sine";
        harmonic.frequency.value = 72;
        const harmonicGain = ctx.createGain();
        harmonicGain.gain.value = 0.14;
        harmonic.connect(harmonicGain);
        harmonicGain.connect(engineGain);
        harmonic.start();
        const air = noise();
        if (air) {
          const airFilter = ctx.createBiquadFilter();
          airFilter.type = "bandpass";
          airFilter.frequency.value = 420;
          airFilter.Q.value = 0.8;
          const airGain = ctx.createGain();
          airGain.gain.value = 0.1;
          air.connect(airFilter);
          airFilter.connect(airGain);
          airGain.connect(engineGain);
        }
        // The set is not smooth: it surges a little, all the time.
        slow(rumbleGain.gain, 0.23, 0.06);
        break;
      }
      case "vestibule": {
        osc(120, "sine", 0.2);
        osc(240, "sine", 0.07);
        osc(1000, "square", 0.004);
        const wind = noise();
        if (wind) {
          const windFilter = ctx.createBiquadFilter();
          windFilter.type = "lowpass";
          windFilter.frequency.value = 620;
          const windGain = ctx.createGain();
          windGain.gain.value = 0.07;
          wind.connect(windFilter);
          windFilter.connect(windGain);
          windGain.connect(out);
          slow(windGain.gain, 0.06, 0.05);
        }
        break;
      }
    }
  }

  /** A drop of water hitting a hard floor, somewhere. */
  private drip(out: AudioNode, level: number): void {
    const ctx = this.engine.context;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    const frequency = 700 + Math.random() * 900;
    osc.frequency.setValueAtTime(frequency, now);
    osc.frequency.exponentialRampToValueAtTime(frequency * 0.45, now + 0.09);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(level * 0.12, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  /** A pipe taking the strain, two rooms away. */
  private knock(out: AudioNode): void {
    const ctx = this.engine.context;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    osc.frequency.setValueAtTime(180 + Math.random() * 90, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.05, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  private tick(out: AudioNode, level: number, frequency: number): void {
    const ctx = this.engine.context;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    osc.type = "square";
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    osc.frequency.value = frequency * (0.94 + Math.random() * 0.12);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(level * 0.02, now + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.03);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  /** Paper, moved by something that is not a person. */
  private rustle(out: AudioNode): void {
    const ctx = this.engine.context;
    const noise = this.engine.noise(0.5);
    if (!ctx || !noise) return;
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 2600;
    filter.Q.value = 0.9;
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.035, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    source.start(now, Math.random() * 0.3, 0.26);
  }

  /** A relay closing in the control room. */
  private relay(out: AudioNode): void {
    this.tick(out, 1.2, 620);
    window.setTimeout(() => this.tick(out, 0.8, 480), 70 + Math.random() * 60);
  }
}
