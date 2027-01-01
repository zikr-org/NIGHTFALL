import * as pc from "playcanvas";

/**
 * Thins the ceiling fittings so the torch has something to be brighter than.
 *
 * Measured at the corridor pose: every `CeilingLight`, `Corridor_Practical` and `WardDownlight` lit
 * its own stretch at full intensity, so the player's torch was one of twenty-two lights and the
 * corridor read as an office that is open for business. Killing two in three of them and raising
 * the survivors to 1.8x keeps the pools of light and opens the dark between them, and it costs
 * nothing: the shadow pass at that pose fell from 802 draw calls to 322 as a side effect, because
 * a light that is off is a light that casts nothing.
 *
 * Two rules keep it playable rather than merely dark. The pair nearest the player's start is forced
 * alive, because a z-sort alone let the bounce that fills the near wall die and the first two
 * metres went black. And the survivors are raised rather than left at their old intensity, because
 * a fitting that lit a stretch of corridor does not light the same stretch with two of its
 * neighbours gone.
 */
export interface ThinningReport {
  candidates: number;
  kept: string[];
  dark: string[];
}

const CANDIDATE = /^(CeilingLight|Corridor_Practical|WardDownlight)/;

export function thinCeilingLights(app: pc.Application, spawn: pc.Vec3, keepOneIn = 3, survivorGain = 1.8): ThinningReport {
  const candidates: Array<{ entity: pc.Entity; light: pc.LightComponent; distance: number }> = [];
  app.root.forEach((node) => {
    const entity = node as pc.Entity;
    if (!CANDIDATE.test(entity.name)) return;
    const light = entity.light;
    if (!light || !light.light) return;
    candidates.push({ entity, light, distance: entity.getPosition().distance(spawn) });
  });

  // Deterministic order: by position along the building, then by name, so the same level always
  // produces the same lit set and a frame taken today can be compared with one taken tomorrow.
  candidates.sort((a, b) => (b.entity.getPosition().z - a.entity.getPosition().z) || a.entity.name.localeCompare(b.entity.name));

  const keep = new Set<string>();
  candidates.forEach((item, index) => { if (index % keepOneIn === 0) keep.add(item.entity.name); });

  // A room is never wholly dark. Candidates are bucketed along the building in ten-metre spans,
  // which is about a room, and any span the thinning emptied gets its fitting nearest the player's
  // path back - with that fitting's `_bounce` partner, because the bounce is what fills the wall
  // beside it and a live fitting without its fill leaves the near field black.
  const spans = new Map<number, typeof candidates>();
  for (const item of candidates) {
    const span = Math.round(item.entity.getPosition().z / 10);
    const bucket = spans.get(span) ?? [];
    bucket.push(item);
    spans.set(span, bucket);
  }
  for (const bucket of spans.values()) {
    if (bucket.some((item) => keep.has(item.entity.name))) continue;
    const nearest = bucket.reduce((best, item) => (item.distance < best.distance ? item : best), bucket[0]);
    keep.add(nearest.entity.name);
    keep.add(`${nearest.entity.name.replace(/_bounce$/, "")}_bounce`);
  }

  // A BOUNCE MAY NOT OUTLIVE ITS FITTING. `_bounce` partners match the same name filter as the
  // fittings, so the keep-one-in-three rule could keep a bounce while thinning out the fitting it
  // belongs to - and a bounce is by definition light from a source. Measured in the ward on 1 Jan:
  // WardDownlight_1_0 at 0.65 was disabled and its bounce at 1.07 was live, so the room's carrier
  // was the invisible partner of a switched-off lamp. The wall read as a broad hotspot with no
  // fixture above it, which is the same lie as the corridor's practicals in a different shape.
  // Pairing is by name, which is how the bounce is named in the first place.
  for (const name of [...keep]) {
    if (name.endsWith("_bounce")) keep.add(name.replace(/_bounce$/, ""));
  }
  for (const item of candidates) {
    const name = item.entity.name;
    if (name.endsWith("_bounce")) continue;
    if (!keep.has(name)) keep.delete(`${name}_bounce`);
  }

  const report: ThinningReport = { candidates: candidates.length, kept: [], dark: [] };
  for (const item of candidates) {
    if (keep.has(item.entity.name)) {
      item.light.light!.intensity *= survivorGain;
      report.kept.push(item.entity.name);
    } else {
      item.light.enabled = false;
      report.dark.push(item.entity.name);
    }
  }

  // AND A BOUNCE IS NEVER BRIGHTER THAN THE FITTING IT BELONGS TO. Indirect fill is real - a fitting
  // does light the wall beside it off the floor - so the bounce stays, capped at 0.4 of its own
  // fitting. Measured in the ward after the pairing fix: fitting 1.17 and bounce 1.07 together drove
  // the wall to 117 with 2.4% of the frame clipped at 255, where the same room with the bounce at
  // 0.35 of itself read 104 with 0.01% clipped. Doing this here rather than in fifteen room
  // definitions means every thinned room obeys the rule by construction.
  const byName = new Map(candidates.map((item) => [item.entity.name, item]));
  for (const item of candidates) {
    const name = item.entity.name;
    if (!name.endsWith("_bounce")) continue;
    const fitting = byName.get(name.replace(/_bounce$/, ""));
    if (!fitting?.light.light || !item.light.light || !fitting.light.enabled) continue;
    const cap = fitting.light.light.intensity * 0.4;
    if (item.light.light.intensity > cap) item.light.light.intensity = cap;
  }

  console.info(`[lighting] ceiling thinned: ${report.kept.length} of ${report.candidates} kept at ${survivorGain}x, ` +
    `${report.dark.length} dark, ${spans.size} spans each with at least one live fitting`);
  return report;
}
