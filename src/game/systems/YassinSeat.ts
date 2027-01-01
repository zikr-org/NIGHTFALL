import * as pc from "playcanvas";

import { YASSIN_CLIPS, YASSIN_IDLE_CLIP, YASSIN_MODEL_URL, yassinSeatY } from "./YassinRig";
import { assetUrl } from "../assetUrl";

/**
 * Yassin, seated on the one made-up bed in the lower store.
 *
 * The room the story describes has had nobody in it: the door is disabled and its collider
 * parked outside the level, so the player never sees the man Lilian speaks to by name. This puts
 * the body in the room. It opens no door and changes no objective - whether the door opens is a
 * decision above this file.
 *
 * The bed is LowerStore_Bed_MadeUp at (-6.8, -52.3): the only one in the store with a sheet and
 * a pillow, which is what makes the note's "the last bed" literally true. Its mattress is a
 * 0.94 x 0.14 x 1.95 box centred at y 0.57 above the store floor, so its top is 0.64 and its +X
 * face is at x -6.33. He sits on that edge, facing the door at (-2.52, -50.8).
 */

/** The made-up bed's mattress, in the store's own coordinates, before the storey cursor. */
const BED = { edgeX: -6.33, z: -52.3, mattressTop: 0.64 };

/** The door he faces, so the yaw is computed from the geometry rather than typed in. */
const DOOR = { x: -2.52, z: -50.8 };

export interface YassinSeat {
  root: pc.Entity | null;
  /**
   * Where he sits, as a point in the room that exists whether or not his model ever loads.
   *
   * The body is a model and the model is a fetch; a pickup target needs a position from the first
   * frame, so the interaction that lifts him is anchored here and not to the model.
   */
  anchor: pc.Entity;
}

export function placeYassin(app: pc.Application, floorY: number): YassinSeat {
  const anchor = new pc.Entity("Yassin_Anchor");
  // Chest height, not the floor. The reticle picks what is nearest the view axis as well as what
  // is near, and an interaction point on the floor 0.9 m below the eye at a metre away sits about
  // 42 degrees under the crosshair - far enough that a pickup across the room outranked it.
  anchor.setPosition(BED.edgeX, floorY + 1.0, BED.z);
  app.root.addChild(anchor);
  const seat: YassinSeat = { root: null, anchor };
  if (!YASSIN_MODEL_URL) return seat;

  const root = new pc.Entity("Yassin");
  app.root.addChild(root);

  // A light that travels with him. Measured in the lower store on 1 Jan, seated, face box red over
  // green: 12.69 with the room as it was, 19.68 with the bedside lamp and the ceiling fitting
  // lifted, 20.05 with this light as well (the player's own neck reads 27.78). Neutral was tried
  // first at 0.35 and moved the number by nothing, because a neutral light adds brightness and not
  // red-green separation - so it is warm, toward the room's own lamps, and it is the colour doing
  // the work rather than the intensity. He is the man the player lifts and carries out of that
  // room, and a lit room cannot follow a man down a corridor, so he carries his own. Local -Z is
  // forward (the rig convention the model is reconciled to below), so it lights his face, not his back.
  const fill = new pc.Entity("Yassin_FillLight");
  fill.addComponent("light", {
    type: "point",
    color: new pc.Color(1, 0.72, 0.45),
    intensity: 0.6,
    range: 1.8,
    castShadows: false
  });
  fill.setLocalPosition(0, 0.75, -0.4);
  root.addChild(fill);

  app.assets.loadFromUrl(assetUrl(YASSIN_MODEL_URL), "container", (error, asset) => {
    if (error || !asset?.resource) {
      console.warn(`[yassin] ${YASSIN_MODEL_URL} failed to load; the room stays empty`, error);
      return;
    }
    const container = asset.resource as pc.ContainerResource;
    const model = container.instantiateRenderEntity();
    model.name = "Yassin_Model";
    root.addChild(model);
    // The imported body faces +Z; the rig convention is -Z, so the model is reconciled here.
    model.setLocalEulerAngles(0, 180, 0);

    const dx = DOOR.x - BED.edgeX;
    const dz = DOOR.z - BED.z;
    // A node faces -Z, so the yaw that turns -Z onto (dx, dz) is atan2(-dx, -dz).
    const yaw = (Math.atan2(-dx, -dz) * 180) / Math.PI;
    root.setPosition(BED.edgeX, floorY + yassinSeatY(BED.mattressTop), BED.z);
    root.setEulerAngles(0, yaw, 0);

    model.addComponent("anim", { activate: true });
    const anim = model.anim as pc.AnimComponent;
    const names: string[] = [];
    for (const clip of container.animations) {
      const track = clip.resource as pc.AnimTrack;
      const name = track?.name || clip.name;
      anim.assignAnimation(name, track);
      names.push(name);
    }
    for (const required of YASSIN_CLIPS) {
      if (!names.includes(required)) console.warn(`[yassin] ${YASSIN_MODEL_URL} has no "${required}" clip; names: ${names.join(", ") || "none"}`);
    }
    if (names.includes(YASSIN_IDLE_CLIP)) anim.baseLayer?.play(YASSIN_IDLE_CLIP);

    let instances = 0;
    model.forEach((node) => {
      const entity = node as pc.Entity;
      if (entity.render?.meshInstances) instances += entity.render.meshInstances.length;
    });
    seat.root = root;
    console.info(
      `[yassin] seated at (${BED.edgeX.toFixed(2)}, ${(floorY + yassinSeatY(BED.mattressTop)).toFixed(3)}, ${BED.z}) ` +
        `yaw ${yaw.toFixed(1)} deg, ${instances} mesh instance(s), clips ${names.join(", ") || "none"}`
    );
  });

  return seat;
}
