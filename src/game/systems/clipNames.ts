/**
 * Clip resolution for swappable monster models.
 *
 * A replacement GLB rarely ships the exact clip names this game asks for, and an
 * unresolved name used to fall through to "play whichever clip is first", which looks
 * like a working creature that simply never moves right. Resolution is by meaning, and
 * anything that cannot be resolved is reported instead of hidden.
 */

/** Clip words that mean the same thing, grouped by the state they serve. */
const FAMILIES: Record<string, string[]> = {
  idle: ["idle", "stand", "breath", "breathe", "rest", "pose", "loop"],
  move: ["walk", "move", "crawl", "locomotion", "patrol", "stalk", "slither", "shamble"],
  hunt: ["chase", "hunt", "run", "jog", "pursue", "sprint", "charge", "lunge", "approach"],
  scare: ["scare", "scream", "shout", "roar", "strike", "grab", "kill", "hit", "attack"]
};

/** The family a requested clip name belongs to, whichever word the caller used. */
const familyOf = (wanted: string): string[] => {
  const key = normalize(wanted);
  for (const [state, words] of Object.entries(FAMILIES)) {
    if (state === key || words.includes(key)) return words;
  }
  return [];
};

const normalize = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, "");

export interface ClipResolution {
  /** The clip to play, or null when the model carries nothing that fits. */
  clip: string | null;
  /** How it was found, so the load log can say what it guessed. */
  via: "exact" | "normalized" | "synonym" | "partial" | "none";
}

/**
 * Find the clip that means `wanted` in a model that names its clips however it likes.
 *
 * Order is deliberate: an exact name always wins, then a name that differs only in
 * punctuation or case, then a synonym, then a name that merely contains one. Nothing is
 * picked when nothing fits, because a silent wrong pick is worse than a visible gap.
 */
export function resolveClipName(available: readonly string[], wanted: string): ClipResolution {
  if (!available.length) return { clip: null, via: "none" };
  if (available.includes(wanted)) return { clip: wanted, via: "exact" };

  const target = normalize(wanted);
  const sameName = available.find((clip) => normalize(clip) === target);
  if (sameName) return { clip: sameName, via: "normalized" };

  const family = familyOf(wanted);
  for (const word of family) {
    const hit = available.find((clip) => normalize(clip) === word);
    if (hit) return { clip: hit, via: "synonym" };
  }
  for (const word of family) {
    const hit = available.find((clip) => normalize(clip).includes(word));
    if (hit) return { clip: hit, via: "partial" };
  }
  return { clip: null, via: "none" };
}
