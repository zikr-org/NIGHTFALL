import { bidiNumber } from "./bidiNumber";
export class PlayerHealthSystem {
  private health = 100;
  private invulnerabilityRemaining = 0;
  private dead = false;
  private readonly fill = document.querySelector<HTMLElement>("#health-fill");
  private readonly value = document.querySelector<HTMLElement>("#health-value");
  private readonly track = document.querySelector<HTMLElement>("#health-track");
  private readonly gameOver = document.querySelector<HTMLElement>("#game-over");
  private readonly restartButton = document.querySelector<HTMLButtonElement>("#restart-game");

  private readonly handleRestart = (): void => { window.location.reload(); };

  constructor() {
    this.restartButton?.addEventListener("click", this.handleRestart);
    this.refreshHud();
  }

  get currentHealth(): number { return this.health; }
  get isDead(): boolean { return this.dead; }
  get isInvulnerable(): boolean { return this.invulnerabilityRemaining > 0; }

  /** Applies one hit. Repeated contacts are ignored during the brief recovery window. */
  takeDamage(amount: number): boolean {
    if (this.dead || this.invulnerabilityRemaining > 0 || !Number.isFinite(amount) || amount <= 0) return false;
    this.health = Math.max(0, this.health - amount);
    this.invulnerabilityRemaining = 1.15;
    this.refreshHud();
    if (this.health <= 0) {
      this.dead = true;
      if (this.gameOver) this.gameOver.hidden = false;
    }
    return true;
  }

  /** Restores health without exceeding the maximum; dead runs cannot be revived. */
  heal(amount: number): number {
    if (this.dead || !Number.isFinite(amount) || amount <= 0) return 0;
    const previous = this.health;
    this.health = Math.min(100, this.health + amount);
    const restored = this.health - previous;
    if (restored > 0) this.refreshHud();
    return restored;
  }

  /** Restores a checkpoint health value and clears the death state for a fresh attempt. */
  restoreHealth(value: number): void {
    if (!Number.isFinite(value)) return;
    this.health = Math.max(1, Math.min(100, Math.round(value)));
    this.dead = false;
    this.invulnerabilityRemaining = 0;
    this.refreshHud();
  }

  update(dt: number): void {
    this.invulnerabilityRemaining = Math.max(0, this.invulnerabilityRemaining - dt);
  }

  destroy(): void {
    this.restartButton?.removeEventListener("click", this.handleRestart);
  }

  private refreshHud(): void {
    if (this.fill) this.fill.style.width = this.health + "%";
    if (this.value) {
      this.value.innerHTML = bidiNumber(this.health) + " من " + bidiNumber(100);
    }
    if (this.track) this.track.setAttribute("aria-valuenow", String(this.health));
    if (this.gameOver) this.gameOver.hidden = !this.dead;
  }
}
