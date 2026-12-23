import type * as pc from "playcanvas";

/**
 * The generator cut's blackout.
 *
 * The cut used to be an audio duck: RoomAmbience.setPower only drops the generator bed's gain to
 * 0.35 and drives no light at all, and the atmosphere's flicker runs its own fitting UP rather than
 * down. So the beat the whole set-piece exists for - the substation comes up, he says something, and
 * the floor dies - was never wired to anything anyone could see.
 *
 * Whole-building, and that is a decision with a reason. The ceiling diffusers are one baked mesh in
 * one draw call after the material collapse, so they cannot be darkened per room without splitting
 * that mesh and paying a draw call per room for the privilege. The draw call budget on the target
 * phone outranks the size of the beat, and a floor dying at once is the better beat anyway.
 *
 * The torch stays lit. That is the point: alone in the dark with the one thing he is holding.
 *
 * Everything restores itself on a timer, because a scripted beat must never leave him in a dark room.
 */
export class BlackoutSystem {
  private readonly lights: { component: pc.LightComponent; intensity: number }[] = [];
  private readonly diffusers: { material: pc.StandardMaterial; emissiveIntensity: number }[] = [];
  private remaining = 0;
  private primed = false;

  constructor(private readonly app: pc.Application, private readonly keepLit: string) {}

  /** True while the room is dark. The creatures are held for exactly this long. */
  get active(): boolean {
    return this.remaining > 0;
  }

  /** Seconds of blackout left, for probes and for anything that wants to fade back in. */
  get remainingSeconds(): number {
    return this.remaining;
  }

  begin(duration: number): void {
    if (!this.primed) this.prime();
    this.remaining = Math.max(this.remaining, duration);
  }

  update(dt: number): void {
    if (this.remaining <= 0) return;
    this.remaining -= dt;
    if (this.remaining > 0) {
      // Re-applied every frame rather than once: the atmosphere writes its flicker light's
      // intensity in its own update, so a single write would be undone a frame later.
      this.apply(0);
      return;
    }
    this.remaining = 0;
    this.apply(null);
  }

  /** `null` restores what was there before the cut; a number sets every kept-out light to it. */
  private apply(dark: number | null): void {
    for (const entry of this.lights) {
      const light = entry.component.light;
      if (!light) continue;
      light.intensity = dark === null ? entry.intensity : dark;
      light.enabled = dark === null;
    }
    for (const entry of this.diffusers) entry.material.emissiveIntensity = dark === null ? entry.emissiveIntensity : 0;
  }

  private prime(): void {
    this.primed = true;
    const components = this.app.root.findComponents("light") as pc.LightComponent[];
    for (const component of components) {
      const entity = component.entity;
      if (entity.name === this.keepLit) continue;
      if (!component.light) continue;
      this.lights.push({ component, intensity: component.light.intensity });
    }
    const seen = new Set<pc.StandardMaterial>();
    for (const render of this.app.root.findComponents("render") as pc.RenderComponent[]) {
      for (const instance of render.meshInstances) {
        const material = instance.material as pc.StandardMaterial;
        // The diffuser is the one appearance the luminaires share; darkening it darkens every
        // ceiling panel in the building, which is the shape this beat wants.
        if (material?.name !== "diffuser" || seen.has(material)) continue;
        seen.add(material);
        this.diffusers.push({ material, emissiveIntensity: material.emissiveIntensity });
      }
    }
  }
}
