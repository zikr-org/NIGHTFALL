import * as pc from "playcanvas";

/**
 * Give every material a name.
 *
 * Measured at e4f6e73: 174 meshes wore a material called "Untitled" and 61 wore one with no name at
 * all. That is 235 surfaces you cannot identify from a frame or from a probe - the same blindness that
 * let a shelf tint be read as an albedo, a metal tint be read as paper, and a step render six times
 * too bright because it was wearing a material nobody could name. A material's name is what tells you
 * which object you measured.
 *
 * Named by role, not by place: "wardCurtain" stays true if the ward moves, "ward3_curtain_7" does not.
 * Nothing here touches a colour, a texture or an id - names only, and the proof that it changed
 * nothing is a before-and-after of the scene's material ids, tints, draw calls and material count.
 */
const RULES: Array<[RegExp, string]> = [
  // The player rig.
  [/^Player_Jacket/i, "playerJacket"],
  [/^Player_(Shirt|Collar)/i, "playerShirt"],
  [/^Player_(Belt|Hair|Eye)/i, "playerDetail"],
  [/^Player_(Face|Nose)/i, "playerSkin"],
  [/^Player_.*(hand|joint|Arm)/i, "playerSkin"],
  // The companion.
  [/^Companion_Vest|Companion_.*Socket/i, "companionVest"],
  [/^Companion_Overalls|Companion_(Left|Right)_(Arm|Hip)/i, "companionOveralls"],
  [/^Companion_(Belt|Boot)/i, "companionLeather"],
  [/^Companion_.*Band/i, "companionBand"],
  [/^Companion_(Face|Hand)/i, "companionSkin"],
  [/^Companion_Hair/i, "companionHair"],
  [/^Companion_Eye/i, "companionEye"],
  // Beds: the frame is painted metal, the mattress and pillow are ticking.
  [/^Bed_(Frame|Leg|Headboard)/i, "bedFrame"],
  [/^Laundry_Bed_.*_(frame|leg|headboard)/i, "bedFrame"],
  [/^Laundry_Bed_.*_(linen|mattress|pillow)/i, "bedLinen"],
  [/^Bed_(Mattress|Pillow)/i, "bedLinen"],
  // Ward dressing.
  [/^Ward_Curtain/i, "wardCurtain"],
  [/^Nurse_Stool_Seat/i, "stoolSeat"],
  [/^Nurse_Keyboard|^Wall_Utility_Panel/i, "utilityPanel"],
  [/^Nurse_Monitor_inset/i, "monitorInset"],
  [/^Desk_Monitor_Screen/i, "monitorScreen"],
  [/^Desk_Monitor/i, "monitorBody"],
  [/^Cart_Body/i, "cartBody"],
  [/^Cart_Handle/i, "cartHandle"],
  [/^Waste_Bag/i, "wasteBag"],
  [/^Sign_Plate/i, "signPlate"],
  [/^Sign_/i, "signFace"],
  [/^Light_Fixture/i, "lightFixture"],
  // Props, named for the thing they are.
  [/^Prop_gurney/i, "gurney"],
  [/^Prop_trolley/i, "trolley"],
  [/^Prop_flashlight/i, "flashlight"],
  [/^Prop_battery/i, "batteryProp"],
  [/^Prop_flare/i, "flare"],
  [/^Prop_medkit/i, "medkit"],
  [/^Prop_utility-key/i, "utilityKey"],
  [/^Prop_WasteBin/i, "wasteBin"],
  [/^Prop_checkpoint/i, "checkpoint"],
  // Creature primitives.
  [/^(stalker)_primitive/i, "stalkerSkin"],
  [/^(stalker)_eye/i, "stalkerEye"],
  [/^(crawler)_primitive/i, "crawlerSkin"],
  [/^(presence)_primitive/i, "presenceSkin"],
  [/^(presence)_eye/i, "presenceEye"],
  [/^(nurse)_primitive/i, "nurseSkin"],
  [/^(nurse)_eye/i, "nurseEye"],
  [/^(patient)_primitive/i, "patientSkin"],
  [/^(warden)_primitive/i, "wardenSkin"],
  [/^(zombie)_primitive/i, "zombieSkin"],
  // Level dressing and interactables.
  [/^Floor_Main/i, "floorVinyl"],
  [/^.*WarningStripe|_Stripe_/i, "warningStripe"],
  [/^ExitVestibule_ExitSign/i, "exitSign"],
  [/^.*Door_Leaf|^.*DoorLeaf/i, "doorLeaf"],
  [/^LinenStore_Collapsed_Shelf/i, "collapsedShelf"],
  [/^Corridor_Handrail/i, "handrail"],
  [/^Corridor_Ceiling_Conduit/i, "conduit"],
  [/^Pickup_/i, "pickupBody"],
  [/^Checkpoint_/i, "checkpointBody"],
  [/^Story_/i, "storyPaper"],
  [/^Hospital_ExitSwitch/i, "exitSwitch"],
  [/^Station_Records/i, "stationLedger"],
  [/^CircuitSwitch_/i, "circuitSwitch"],
  [/^Generator_Console/i, "consoleBody"],
  // THE LAST 109 UNNAMED SURFACES IN THE BUILD, named 30 Dec from a census rather than from memory.
  // Sixty of them are the corridor's floor wear, which is the largest single group and the one that
  // matters most for batching: thirty patches a side, all wearing the same unnamed material, so they
  // were identifiable neither in a frame nor in a probe. The rest are small props that were given a
  // mesh and never a role. Named by role, not by place, like every rule above.
  [/^Wear_TileBase/i, "floorWear"],
  [/^Wear_DadoChip/i, "wallWear"],
  [/^Prop_power-/i, "powerCell"],
  [/^Prop_hospital-exit/i, "exitSign"],
  [/^Corridor_HoseReel/i, "hoseReel"],
  [/^Corridor_AED_Status/i, "aedStatus"],
  [/^Generator_Extinguisher/i, "extinguisher"],
  [/^WardC_Door_Handle/i, "doorHandle"],
  [/^FarEnd_(Panel|Fill)_Housing/i, "lightHousing"]
];

/** The role name for a material on an entity called `entityName`, or null when no rule matches. */
export function materialNameFor(entityName: string): string | null {
  for (const [pattern, name] of RULES) if (pattern.test(entityName)) return name;
  return null;
}

/**
 * Names every unnamed material in the scene from the entity that wears it.
 *
 * Returns the names it could not classify, so a build can say out loud how many it left behind
 * rather than looking complete because it ran.
 */
export function nameMaterials(app: pc.Application): string[] {
  const done = new Set<pc.StandardMaterial>();
  const unclassified: string[] = [];
  app.root.forEach((node) => {
    const entity = node as pc.Entity;
    const instances = entity.render?.meshInstances;
    if (!instances) return;
    for (const instance of instances) {
      const material = instance.material;
      if (!(material instanceof pc.StandardMaterial)) continue;
      if (material.name && material.name !== "Untitled") continue;
      if (done.has(material)) continue;
      const name = materialNameFor(entity.name);
      if (!name) {
        if (unclassified.length < 40 && !unclassified.includes(entity.name)) unclassified.push(entity.name);
        continue;
      }
      material.name = name;
      done.add(material);
    }
  });
  if (unclassified.length) console.warn(`[naming] no role rule for: ${unclassified.join(", ")}`);
  return unclassified;
}
