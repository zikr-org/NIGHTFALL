export class PlayerHealthSystem {
  private health = 100;
  private invulnerabilityRemaining = 0;
  private dead = false;

  private readonly fill = document.querySelector<HTMLElement>("#health-fill");
  private readonly value = document.querySelector<HTMLElement>("#health-value");
  private readonly track = document.querySelector<HTMLElement>("#health-track");
  private readonly gameOver = document.querySelector<HTMLElement>("#game-over");
  private readonly restartButton = document.querySelector<HTMLButtonElement>("#restart-game");

  private readonly handleRestart = (): void => {
    window.location.reload();
  };

  constructor() {
    this.restartButton?.addEventListener("click", this.handleRestart);
    this.refreshHud();
  }

  get currentHealth(): number {
    return this.health;
  }

  get isDead(): boolean {
    return this.dead;
  }

  get isInvulnerable(): boolean {
    return this.invulnerabilityRemaining > 0;
  }

  /** Applies one hit. Repeated contacts are ignored during the brief recovery window. */
  takeDamage(amount: number): boolean {
    if (this.dead || this.invulnerabilityRemaining > 0 || !Number.isFinite(amount) || amount <= 0) {
      return false;
    }

    this.health = Math.max(0, this.health - amount);
    this.invulnerabilityRemaining = 1.15;
    this.refreshHud();

    if (this.health <= 0) {
      this.dead = true;
      if (this.gameOver) this.gameOver.hidden = false;
    }

    return true;
  }

  update(dt: number): void {
    this.invulnerabilityRemaining = Math.max(0, this.invulnerabilityRemaining - dt);
  }

  destroy(): void {
    this.restartButton?.removeEventListener("click", this.handleRestart);
  }

  private refreshHud(): void {
    if (this.fill) this.fill.style.width = `${this.health}%`;
    if (this.value) this.value.textContent = `${this.health} / 100`;
    if (this.track) this.track.setAttribute("aria-valuenow", String(this.health));
    if (this.gameOver) this.gameOver.hidden = !this.dead;
  }
}
