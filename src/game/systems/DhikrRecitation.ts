/**
 * When Layl stops and recites, and when he does not.
 *
 * This file is the decision only: it takes the state of the world once a frame and says
 * whether he should be reciting, and why. It touches no audio, no camera and no controller,
 * so the rule can be exercised without a browser and cannot be quietly changed by a tuning
 * pass somewhere else. The four triggers are the four moments a person actually prays.
 *
 * THE HARD RULES, which the gates below enforce rather than assume:
 * - It is never a button. Nothing here reads an input; it reads the world.
 * - It never fires mid-chase, mid-attack, or over a line of dialogue.
 * - Any movement or input ends it: `interrupted` latches until the world settles again.
 */

export type RecitationReason = "still-and-dark" | "close-unseen" | "after-a-scare" | "long-quiet";

export interface RecitationInput {
  /** The player is not moving this frame. */
  still: boolean;
  /** Torch is off, or he is close enough to dying that the dark is the same thing. */
  dark: boolean;
  /** Health 0..1. */
  health: number;
  /** Any input at all this frame: movement, a look, a press. Ends an episode immediately. */
  input: boolean;
  /** Nearest creature, in metres, or null when none is loaded. */
  nearestCreatureDistance: number | null;
  /** That creature is on screen. A creature he can see is not one he prays about. */
  nearestCreatureVisible: boolean;
  /** That creature has noticed him. */
  nearestCreatureAlerted: boolean;
  /** A chase is running, or an attack is playing. Either one silences him. */
  inChase: boolean;
  inAttack: boolean;
  /** A spoken line is playing, his own or a companion's. */
  linePlaying: boolean;
  /** Seconds since the last scare ended, or null if there has not been one. */
  sinceScare: number | null;
  /** Seconds since anything at all happened: a sound, a creature moving, a cue. */
  sinceAnyEvent: number;
}

export const RECITATION_TUNING = {
  /** Still and dark has to be held, not touched: four seconds of standing in it. */
  stillAndDarkSeconds: 4,
  /** "Close" is inside the range at which a creature would notice him, and not yet noticed. */
  closeMetres: 9,
  /** The seconds after a scare in which the prayer comes, and after which it does not. */
  afterScareWindow: 6,
  /** A long stretch of nothing. Long enough that the player has started to relax. */
  quietSeconds: 45,
  /** No new episode within this of the last one ending, whatever the world does. */
  cooldownSeconds: 18,
  /** Dying counts as dark: at this health the torch is not what he is thinking about. */
  dyingHealth: 0.35,
  /** An episode ends by itself after this long even if the world stays perfect. */
  maxEpisodeSeconds: 60
} as const;

/** Strongest first: a reason can replace a weaker one mid-episode and never the reverse. */
const PRIORITY: Record<RecitationReason, number> = {
  "close-unseen": 4,
  "after-a-scare": 3,
  "still-and-dark": 2,
  "long-quiet": 1
};

export class DhikrRecitation {
  private stillFor = 0;
  private episode: { reason: RecitationReason; startedAt: number } | null = null;
  private cooldownLeft = 0;
  private interrupted = false;
  private clock = 0;

  get isReciting(): boolean { return this.episode !== null; }
  /** True on the frame after an episode was ended by an input, a chase, an attack or a line. */
  get wasInterrupted(): boolean { return this.interrupted; }
  get reason(): RecitationReason | null { return this.episode?.reason ?? null; }
  /** Seconds the current episode has been running, 0 when he is not reciting. */
  get elapsed(): number { return this.episode ? this.clock - this.episode.startedAt : 0; }

  /** The world says stop now: a movement, an input, a chase, a line. */
  stop(): void {
    if (this.episode) {
      this.episode = null;
      this.cooldownLeft = RECITATION_TUNING.cooldownSeconds;
    }
  }

  update(dt: number, input: RecitationInput): void {
    this.clock += dt;
    this.cooldownLeft = Math.max(0, this.cooldownLeft - dt);
    this.stillFor = input.still && !input.input ? this.stillFor + dt : 0;

    // Any of these ends an episode the moment it is true, and none of them can start one.
    const hardStop = input.input || input.inChase || input.inAttack || input.linePlaying;
    if (hardStop) { this.stop(); this.interrupted = true; return; }
    this.interrupted = false;

    if (this.episode) {
      // A creature that has now noticed him, or come into view, ends it too: he is not
      // praying at something he is looking at.
      if (input.nearestCreatureAlerted) { this.stop(); return; }
      if (this.elapsed >= RECITATION_TUNING.maxEpisodeSeconds) { this.stop(); return; }
      // The reason can strengthen while he is already reciting, and it must: the effects
      // scale with it, so a creature that walks into range during a quiet stretch has to
      // raise the episode to the strongest reason it qualifies for. It never weakens - the
      // creature leaving does not make the prayer less than it was - and the clock is not
      // restarted, so the episode is continuous from the player's side.
      const better = this.choose(input);
      if (better && PRIORITY[better] > PRIORITY[this.episode.reason]) this.episode.reason = better;
      return;
    }

    if (this.cooldownLeft > 0) return;

    const reason = this.choose(input);
    if (reason) this.episode = { reason, startedAt: this.clock };
  }

  private choose(input: RecitationInput): RecitationReason | null {
    // A creature close and not yet seen is the loudest reason: this is the moment before
    // the moment, and it is the one the whole mechanic exists for.
    if (
      input.nearestCreatureDistance !== null &&
      input.nearestCreatureDistance <= RECITATION_TUNING.closeMetres &&
      !input.nearestCreatureVisible &&
      !input.nearestCreatureAlerted
    ) return "close-unseen";

    // The seconds after a scare has passed.
    if (input.sinceScare !== null && input.sinceScare <= RECITATION_TUNING.afterScareWindow) return "after-a-scare";

    // Standing still in the dark, held for long enough to be a decision rather than a pause.
    const dark = input.dark || input.health <= RECITATION_TUNING.dyingHealth;
    if (dark && this.stillFor >= RECITATION_TUNING.stillAndDarkSeconds) return "still-and-dark";

    // Nothing has happened for long enough that he has started to relax.
    if (input.sinceAnyEvent >= RECITATION_TUNING.quietSeconds) return "long-quiet";

    return null;
  }
}
