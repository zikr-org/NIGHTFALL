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
  idle: ["idle", "stand", "breath", "breathe", "rest", "pose", "loop", "still", "hover", "wait", "sway"],
  // Per-creature gaits are arriving as their own clips on the shared rig, and they will be named
  // for the way the body moves rather than for the state it is in - a crawl, a stride, a shuffle,
  // a glide. Every one of those has to resolve to "move" or the new clip loads and is never played.
  move: [
    // "stalk" was in this list and had to come out: the stalker's own clip is Stalker_Prowl_Loop,
    // "stalk" is a substring of "stalker", and so the own-clip preference claimed his prowl for his
    // MOVE the moment it landed - his walk replaced by his hunt gait, the opposite of the tell. A
    // word that is a substring of a creature's name cannot live in a family list.
    "walk", "move", "crawl", "locomotion", "patrol", "slither", "shamble", "stride",
    "shuffle", "limp", "drag", "creep", "scuttle", "gallop", "lurch", "glide", "drift", "float",
    "gait", "step"
  ],
  hunt: ["chase", "hunt", "run", "jog", "pursue", "sprint", "charge", "lunge", "approach", "rush", "bolt", "dart", "sprintloop", "prowl", "stalk"],
  scare: ["scare", "scream", "shout", "roar", "strike", "grab", "kill", "hit", "attack", "bite", "lash", "swipe", "slam"]
};

/** The family a requested clip name belongs to, whichever word the caller used. */
const GENERIC = new Set(["loop", "pose", "rest", "still", "wait", "sway", "breath", "breathe", "step", "move", "walk"]);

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
  via: "loop" | "exact" | "normalized" | "synonym" | "partial" | "none";
}

/**
 * Find the clip that means `wanted` in a model that names its clips however it likes.
 *
 * Order is deliberate: an exact name always wins, then a name that differs only in
 * punctuation or case, then a synonym, then a name that merely contains one. Nothing is
 * picked when nothing fits, because a silent wrong pick is worse than a visible gap.
 */
export function resolveClipName(available: readonly string[], wanted: string, prefer?: string): ClipResolution {
  if (!available.length) return { clip: null, via: "none" };

  // Per-creature clips are arriving alongside the four originals, so a finished creature carries
  // eight: Attack, Drag, Idle, Shamble plus its own four. Both "Shamble" and "Warden_Stride_Loop"
  // mean "move", and picking whichever comes first in the file is how a creature ends up holding a
  // pose that looks exactly like broken AI. A clip carrying the creature's own name always wins.
  const own = prefer ? available.filter((clip) => normalize(clip).includes(normalize(prefer))) : [];
  if (own.length) {
    const resolved = resolveOne(own, wanted);
    if (resolved.clip) return resolved;
  }
  return resolveOne(available, wanted);
}

function resolveOne(available: readonly string[], wanted: string): ClipResolution {

  const target = normalize(wanted);

  // A clip named exactly "idle" is not always the animation. The survivor ships a crouched pose
  // called "idle" beside the real standing loop, "Idle_Loop", and the exact match won: measured,
  // the pose called idle puts his head at 0.76 m and his hands at 0.87 m, i.e. hunched with his
  // hands over his head, which is the first frame of the game. When the file carries the loop of
  // the same word, the loop is the animation and the bare name is a still, so the loop wins.
  const looping = available.find((clip) => normalize(clip) === `${target}loop`);
  if (looping) return { clip: looping, via: "loop" };

  if (available.includes(wanted)) return { clip: wanted, via: "exact" };
  const sameName = available.find((clip) => normalize(clip) === target);
  if (sameName) return { clip: sameName, via: "normalized" };

  const family = familyOf(wanted);
  for (const word of family) {
    const hit = available.find((clip) => normalize(clip) === word);
    if (hit) return { clip: hit, via: "synonym" };
  }
  for (const word of family) {
    // Generic state words are only meaningful as a whole name: "loop" as a substring
    // matches Crawler_Crawl_Loop for the idle state and every creature ends up idling
    // in its own gait clip. The specific words still match as substrings.
    if (GENERIC.has(word)) continue;
    const hit = available.find((clip) => normalize(clip).includes(word));
    if (hit) return { clip: hit, via: "partial" };
  }
  return { clip: null, via: "none" };
}
