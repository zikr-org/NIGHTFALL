import * as pc from "playcanvas";

/**
 * THE OPAQUE ALPHA PASS, ONE RULE FOR EVERY RIG.
 *
 * MakeHuman and most asset stores export every material as BLEND and double-sided. That is wrong
 * for a body made of opaque cloth and skin, and it is not cosmetic: a garment drawn in the
 * transparent pass has no depth write, so the skin behind it can win the sort and show through.
 * Measured on an earlier survivor build as a pale patch across the upper back with the shoulders
 * reading as bare skin.
 *
 * The first fix forced BLEND_NONE with alphaTest 0 on everything that was not named "short", and
 * that is what made Layl's eyes two white dots: her cornea samples a pale corner of the eye atlas
 * at alpha 25, and with the alpha test off that corner drew OPAQUE in front of the iris. No gloss,
 * exposure or light value could recover an iris that was never drawn.
 *
 * So the rule is keyed on WHAT THE MATERIAL DECLARES, not on whether its map happens to have alpha:
 *
 *   declared BLEND  -> BLEND_NONE + alphaTest 0.5   (cutout: transparent texels are discarded)
 *   declared OPAQUE -> BLEND_NONE + alphaTest 0     (no change to the image)
 *   declared MASK   -> BLEND_NONE + alphaTest 0.5   (keeps the authored cutout)
 *
 * "Does the map have alpha" is the wrong test, because the hair maps are exactly the ones that
 * have it: that rule sends the hair back to BLEND_NORMAL and brings back the pale back patch this
 * pass exists to remove. Cutout never blends, so the sort fault cannot come back either.
 *
 * Measured across the roster: only five BLEND materials have any texel below alpha 128 - survivor
 * Human.short02, stalker Human.short04, patient Human.short01, survivor Human.high-poly (the
 * corner the eye fix deleted) and presence Human.ears.001, whose mesh only samples alpha >= 222 so
 * a 0.5 cutout discards nothing. Every other BLEND material in the roster has a fully opaque map,
 * which makes the cutout a no-op on it.
 *
 * Idempotent: a material that has already been through the pass reads back as MASK and stays at
 * alphaTest 0.5.
 */
export function applyOpaqueAlphaPass(material: pc.StandardMaterial): void {
  const declaresBlend = material.blendType !== pc.BLEND_NONE;
  const declaresMask = material.alphaTest > 0;
  material.blendType = pc.BLEND_NONE;
  material.alphaTest = declaresBlend || declaresMask ? 0.5 : 0;
  material.opacity = 1;
  material.depthWrite = true;
  material.update();
}

/** The same rule over every mesh instance of a loaded model. */
export function applyOpaqueAlphaPassTo(instances: pc.MeshInstance[]): number {
  let touched = 0;
  for (const instance of instances) {
    const material = instance.material;
    if (!(material instanceof pc.StandardMaterial)) continue;
    applyOpaqueAlphaPass(material);
    touched += 1;
  }
  return touched;
}
