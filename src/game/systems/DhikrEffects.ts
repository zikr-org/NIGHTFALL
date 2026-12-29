/**
 * What being still and reciting actually changes, in numbers.
 *
 * The mechanic is only worth having if it measurably changes the world: if the torch does not
 * settle, the footsteps are not quieter and the creatures do not notice him less, then it is
 * atmosphere and it should be cut rather than shipped. Every value here is a multiplier on a
 * number that already exists, so the effect can be read back at runtime and measured the way
 * the rest of this project measures things - see sample().
 *
 * THE HARD RULE, and it is the reason this file has no audio in it at all: the recitation is
 * never processed into horror audio. It is not pitched, reverbed, stretched or mixed into the
 * monster bus, and no creature's design may sit under it and win. This module only ever makes
 * the player quieter.
 */
import type { RecitationReason } from "./DhikrRecitation";

export interface DhikrEffectValues {
  /** Multiplier on every creature's notice radius. Below 1 means he is harder to notice. */
  noticeScale: number;
  /** Multiplier on the noise the creatures hear from him. Below 1 means quieter. */
  noise: number;
  /** Multiplier on how fast the breathing pulse runs. Below 1 means slower. */
  breathRate: number;
  /** Multiplier on the torch's aim wander. Below 1 means steadier. */
  torchSway: number;
}

/**
 * The four reasons, strongest first. A creature close and unseen is the moment the mechanic
 * exists for, so it carries the strongest effect; a long quiet stretch is the weakest because
 * there is nothing to hide from.
 *
 * Deliberately modest. "Safe by being quiet" has to be felt and must not become a way to walk
 * past a creature: a halved noise radius and a notice radius four fifths of its size change
 * the odds without changing what the creature is.
 */
export const DHIKR_EFFECTS: Record<RecitationReason, DhikrEffectValues> = {
  "close-unseen": { noticeScale: 0.8, noise: 0.5, breathRate: 0.62, torchSway: 0.35 },
  "after-a-scare": { noticeScale: 0.85, noise: 0.6, breathRate: 0.7, torchSway: 0.5 },
  "still-and-dark": { noticeScale: 0.85, noise: 0.55, breathRate: 0.65, torchSway: 0.4 },
  "long-quiet": { noticeScale: 0.9, noise: 0.7, breathRate: 0.8, torchSway: 0.6 }
};

/** Nothing is reciting: every multiplier is 1 and the world is exactly as it was. */
export const DHIKR_NEUTRAL: DhikrEffectValues = { noticeScale: 1, noise: 1, breathRate: 1, torchSway: 1 };

/** The values for a reason, or the neutral set when he is not reciting. */
export function dhikrEffectsFor(reason: RecitationReason | null): DhikrEffectValues {
  return reason ? DHIKR_EFFECTS[reason] : DHIKR_NEUTRAL;
}
