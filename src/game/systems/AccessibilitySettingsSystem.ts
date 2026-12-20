const STORAGE_KEY = "nightfall.accessibility.v1";

interface AccessibilityPreferences {
  reducedMotion: boolean;
  highContrast: boolean;
}

/** Small, persistent accessibility controls; reduced motion defaults to the OS preference. */
export class AccessibilitySettingsSystem {
  private readonly toggle = document.querySelector<HTMLButtonElement>("#settings-action");
  private readonly panel = document.querySelector<HTMLElement>("#settings-panel");
  private readonly motion = document.querySelector<HTMLInputElement>("#setting-reduced-motion");
  private readonly contrast = document.querySelector<HTMLInputElement>("#setting-high-contrast");
  private preferences: AccessibilityPreferences = {
    reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    highContrast: false
  };

  private readonly handleToggle = (): void => {
    if (!this.panel) return;
    this.panel.hidden = !this.panel.hidden;
    this.toggle?.setAttribute("aria-expanded", String(!this.panel.hidden));
  };
  private readonly handleMotion = (): void => {
    this.preferences.reducedMotion = Boolean(this.motion?.checked);
    this.apply();
  };
  private readonly handleContrast = (): void => {
    this.preferences.highContrast = Boolean(this.contrast?.checked);
    this.apply();
  };
  private readonly handleKey = (event: KeyboardEvent): void => {
    if (event.key === "Escape" && this.panel && !this.panel.hidden) {
      this.panel.hidden = true;
      this.toggle?.setAttribute("aria-expanded", "false");
    }
  };

  constructor() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const value: unknown = JSON.parse(raw);
        if (value && typeof value === "object") {
          const candidate = value as Partial<AccessibilityPreferences>;
          if (typeof candidate.reducedMotion === "boolean") this.preferences.reducedMotion = candidate.reducedMotion;
          if (typeof candidate.highContrast === "boolean") this.preferences.highContrast = candidate.highContrast;
        }
      }
    } catch {
      // Settings remain usable for this session when browser storage is unavailable.
    }
    this.toggle?.addEventListener("click", this.handleToggle);
    this.motion?.addEventListener("change", this.handleMotion);
    this.contrast?.addEventListener("change", this.handleContrast);
    window.addEventListener("keydown", this.handleKey);
    this.apply();
  }

  destroy(): void {
    this.toggle?.removeEventListener("click", this.handleToggle);
    this.motion?.removeEventListener("change", this.handleMotion);
    this.contrast?.removeEventListener("change", this.handleContrast);
    window.removeEventListener("keydown", this.handleKey);
  }

  private apply(): void {
    document.documentElement.dataset.reducedMotion = String(this.preferences.reducedMotion);
    document.documentElement.dataset.highContrast = String(this.preferences.highContrast);
    if (this.motion) this.motion.checked = this.preferences.reducedMotion;
    if (this.contrast) this.contrast.checked = this.preferences.highContrast;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.preferences));
    } catch {
      // Persistence is optional; the active preferences still apply.
    }
  }
}
