/**
 * The HUD layer the gameplay systems do not own.
 *
 * Gameplay systems keep writing to their own elements; this system decides what the
 * player actually sees and for how long:
 *  - status lines that used to sit on screen forever become short toasts when they change
 *  - threat alerts (which are never dismissed by their authors) fade out on their own
 *  - the threat chip is coloured from the Stalker's state, the vitals are flagged low/high
 *  - the status drawer opens with Tab or its button, and never at the same time as the
 *    accessibility panel
 *  - the boot card steps aside once the player has control
 *
 * Nothing here reads gameplay state directly; it observes the DOM the systems already
 * write to, so it cannot drift out of sync with them.
 */

const TOAST_SECONDS = 3.8;
const TOAST_FADE_SECONDS = 0.45;
const ALERT_SECONDS = 5.5;
const ALERT_FADE_SECONDS = 0.6;
const LOW_HEALTH = 35;
const HIGH_FEAR = 70;

interface WatchRule {
  el: HTMLElement;
  last: string;
  accept: (text: string) => boolean;
}

const THREAT_STATES: Array<[string, string]> = [
  ["بيجري وراك", "chase"],
  ["بيدوّر", "investigate"],
  ["بيفتّش", "search"],
  ["مصدوم", "stunned"],
  ["بيلف", "patrol"],
  ["ساكن", "dormant"]
];

export class HudSystem {
  private readonly hud = document.querySelector<HTMLElement>("#hud");
  private readonly intro = document.querySelector<HTMLElement>("#intro");
  private readonly status = document.querySelector<HTMLElement>("#status");
  private readonly toast = document.querySelector<HTMLElement>("#hud-toast");
  private readonly alert = document.querySelector<HTMLElement>("#threat-warning");
  private readonly threatChip = document.querySelector<HTMLElement>("#threat-chip");
  private readonly enemyState = document.querySelector<HTMLElement>("#enemy-state");
  private readonly vitals = document.querySelector<HTMLElement>("#vitals");
  private readonly healthValue = document.querySelector<HTMLElement>("#health-value");
  private readonly fearValue = document.querySelector<HTMLElement>("#fear-value");
  private readonly puzzleHint = document.querySelector<HTMLElement>("#puzzle-hint");
  private readonly audioButton = document.querySelector<HTMLButtonElement>("#audio-action");
  private readonly settingsButton = document.querySelector<HTMLButtonElement>("#settings-action");
  private readonly settingsPanel = document.querySelector<HTMLElement>("#settings-panel");
  private readonly drawer = document.querySelector<HTMLElement>("#inventory-panel");
  private readonly drawerButton = document.querySelector<HTMLButtonElement>("#inventory-action");
  private readonly drawerClose = document.querySelector<HTMLButtonElement>("#inventory-close");
  private readonly gameOver = document.querySelector<HTMLElement>("#game-over");
  private readonly victory = document.querySelector<HTMLElement>("#victory");
  private readonly interactButton = document.querySelector<HTMLButtonElement>("#interact-action");
  private readonly pauseStatus = document.querySelector<HTMLButtonElement>("#pause-status");
  private readonly pauseResume = document.querySelector<HTMLButtonElement>("#pause-resume");
  // One element, one role: the prompt is the control, so it is queried as the button it is.
  private readonly promptElement = document.querySelector<HTMLButtonElement>("#interaction-prompt");

  private readonly watched: WatchRule[] = [];
  private toastUntil = 0;
  private alertUntil = 0;
  private alertText = "";
  private alertVisible = false;
  private hintVisible = false;
  private threatState = "";
  private healthBand = "";
  private fearBand = "";
  private paused = false;
  private drawerOpen = false;
  private introHidden = false;
  private syncingPanels = false;

  private readonly handleTab = (event: KeyboardEvent): void => {
    if (event.key !== "Tab" || event.metaKey || event.ctrlKey || event.altKey) return;
    const active = document.activeElement as HTMLElement | null;
    // Leave Tab alone while a panel has focus, so keyboard users can still reach the
    // accessibility checkboxes.
    if (active && active.closest("#settings-panel, #inventory-panel, #story-note, #game-over, #victory")) return;
    event.preventDefault();
    this.drawerButton?.click();
  };
  private readonly handleDrawerClose = (): void => { this.drawerButton?.click(); };
  private readonly handleSettingsClick = (): void => { this.closeOtherPanel(this.drawer, this.drawerButton); };
  private readonly handleDrawerClick = (): void => { this.closeOtherPanel(this.settingsPanel, this.settingsButton); };
  private readonly dismissIntro = (): void => this.hideIntro();

  constructor() {
    const watch = (id: string, accept: (text: string) => boolean): void => {
      const el = document.querySelector<HTMLElement>(`#${id}`);
      if (el) this.watched.push({ el, last: el.textContent ?? "", accept });
    };
    // Only what the player must act on becomes a toast; the rest just updates in the drawer.
    watch("save-status", (text) => !/مفيش حفظ/.test(text));
    watch("undercroft-status", (text) => text.length > 0);
    watch("puzzle-status", (text) => text.length > 0);
    watch("defense-status", (text) => text.length > 0);
    watch("hide-status", (text) => /^مستخبي/.test(text));
    watch("flashlight-status", (text) => /البطارية 0%/.test(text));

    if (this.puzzleHint) this.hintVisible = !this.puzzleHint.hidden;
    window.addEventListener("keydown", this.handleTab);
    // The boot card goes away on the first real input. No timer: on a slow device the
    // load itself can outlast any clock started at module evaluation.
    window.addEventListener("pointerdown", this.dismissIntro, { once: true, capture: true });
    window.addEventListener("keydown", this.dismissIntro, { once: true, capture: true });
    this.drawerClose?.addEventListener("click", this.handleDrawerClose);
    // The prompt is the interaction button: the labelled thing he can see is the control, and the
    // dock button it stands in for is the same click the E key makes.
    this.promptElement?.addEventListener("click", (event) => {
      event.stopPropagation();
      this.interactButton?.click();
    });
    // The status drawer from inside the pause menu: close the menu first, or the drawer opens
    // behind it (the menu is z-index 9, the drawer 7).
    this.pauseStatus?.addEventListener("click", () => {
      this.pauseResume?.click();
      window.setTimeout(() => this.drawerButton?.click(), 0);
    });
    this.settingsButton?.addEventListener("click", this.handleSettingsClick);
    this.drawerButton?.addEventListener("click", this.handleDrawerClick);
    this.drawer?.addEventListener("pointerdown", (event) => event.stopPropagation());


  }

  update(): void {
    const now = performance.now() / 1000;
    this.refreshWatched(now);
    this.refreshAlert(now);
    this.refreshThreat();
    // The crosshair is a mouse idea: on a touch build it marks the thing a tap would land on, and
    // is not on screen when there is nothing to tap.
    if (this.promptElement) {
      document.documentElement.dataset.canInteract = String(!this.promptElement.hidden);
    }
    this.refreshVitals();
    this.refreshAudio();
    this.refreshPaused();
    this.refreshDrawer();
    if (this.toast && !this.toast.hidden) {
      if (now >= this.toastUntil) this.toast.hidden = true;
      else if (now >= this.toastUntil - TOAST_FADE_SECONDS) this.toast.classList.add("is-fading");
    }
  }

  destroy(): void {
    window.removeEventListener("keydown", this.handleTab);
    window.removeEventListener("pointerdown", this.dismissIntro, { capture: true } as EventListenerOptions);
    window.removeEventListener("keydown", this.dismissIntro, { capture: true } as EventListenerOptions);
    this.drawerClose?.removeEventListener("click", this.handleDrawerClose);
    this.settingsButton?.removeEventListener("click", this.handleSettingsClick);
    this.drawerButton?.removeEventListener("click", this.handleDrawerClick);
    if (this.toast) this.toast.hidden = true;
  }

  private hideIntro(): void {
    if (this.introHidden || !this.intro) return;
    // A boot failure must stay on screen: the game never starts to replace it.
    if (this.status && /مشتغلتش|FAILED|ERROR/i.test(this.status.textContent ?? "")) return;
    this.introHidden = true;
    this.intro.classList.add("is-gone");
    window.setTimeout(() => { if (this.intro) this.intro.hidden = true; }, 900);
  }

  private closeOtherPanel(panel: HTMLElement | null, button: HTMLButtonElement | null): void {
    if (this.syncingPanels || !panel || !button || panel.hidden) return;
    this.syncingPanels = true;
    button.click();
    this.syncingPanels = false;
  }

  private refreshWatched(now: number): void {
    for (const rule of this.watched) {
      const text = rule.el.textContent ?? "";
      if (text === rule.last) continue;
      rule.last = text;
      if (text && rule.accept(text)) this.showToast(text, now);
    }
    if (this.puzzleHint) {
      const visible = !this.puzzleHint.hidden;
      if (visible && !this.hintVisible) this.showToast(this.puzzleHint.textContent ?? "", now);
      this.hintVisible = visible;
    }
  }

  private showToast(text: string, now: number): void {
    if (!this.toast) return;
    this.toast.textContent = text;
    this.toast.classList.remove("is-fading");
    this.toast.hidden = false;
    this.toastUntil = now + TOAST_SECONDS;
  }

  private refreshAlert(now: number): void {
    const el = this.alert;
    if (!el) return;
    const visible = !el.hidden;
    const text = el.textContent ?? "";
    if (!visible) {
      this.alertUntil = 0;
      this.alertVisible = false;
      this.alertText = text;
      return;
    }
    if (text !== this.alertText || !this.alertVisible) {
      this.alertText = text;
      this.alertUntil = now + ALERT_SECONDS;
      el.classList.remove("is-fading");
    }
    this.alertVisible = true;
    if (now >= this.alertUntil - ALERT_FADE_SECONDS) el.classList.add("is-fading");
    if (now >= this.alertUntil) {
      el.hidden = true;
      el.classList.remove("is-fading");
      this.alertUntil = 0;
      this.alertVisible = false;
    }
  }

  private refreshThreat(): void {
    if (!this.threatChip || !this.enemyState) return;
    const text = (this.enemyState.textContent ?? "").toUpperCase();
    const match = THREAT_STATES.find(([label]) => text.includes(label));
    const state = match ? match[1] : "dormant";
    if (state === this.threatState) return;
    this.threatState = state;
    this.threatChip.dataset.threat = state;
    // On the root too, so the two panic controls can be styled by whether there is a creature to
    // panic about: the flash burst and the held breath are not permanent furniture.
    document.documentElement.dataset.threat = state;
  }

  private refreshVitals(): void {
    if (!this.vitals) return;
    const health = Number.parseInt(this.healthValue?.textContent ?? "", 10);
    const fear = Number.parseInt(this.fearValue?.textContent ?? "", 10);
    const healthBand = Number.isFinite(health) && health <= LOW_HEALTH ? "critical" : "ok";
    const fearBand = Number.isFinite(fear) && fear >= HIGH_FEAR ? "high" : "ok";
    if (healthBand !== this.healthBand) {
      this.healthBand = healthBand;
      this.vitals.dataset.health = healthBand;
    }
    // Full health is not information: the bar is on screen only while he is hurt.
    if (Number.isFinite(health)) this.vitals.dataset.hurt = String(health < 100);
    if (fearBand !== this.fearBand) {
      this.fearBand = fearBand;
      this.vitals.dataset.fear = fearBand;
    }
  }

  private refreshAudio(): void {
    const label = this.audioButton?.textContent ?? "";
    this.audioButton?.classList.toggle("needs-tap", /شغّل الصوت/.test(label));
    this.audioButton?.classList.toggle("is-quiet", /الصوت: شغال/.test(label));
  }

  private refreshDrawer(): void {
    if (!this.hud || !this.drawer) return;
    const open = !this.drawer.hidden;
    if (open === this.drawerOpen) return;
    this.drawerOpen = open;
    this.hud.classList.toggle("is-drawer-open", open);
  }

  private refreshPaused(): void {
    if (!this.hud) return;
    const over = Boolean((this.gameOver && !this.gameOver.hidden) || (this.victory && !this.victory.hidden));
    if (over === this.paused) return;
    this.paused = over;
    this.hud.classList.toggle("is-paused", over);
  }
}
