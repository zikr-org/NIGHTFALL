import * as pc from "playcanvas";

export interface CheckpointState {
  health: number;
  hasUtilityKey: boolean;
  batteriesCollected: number;
  flashlightOwned: boolean;
  flashlightCharge: number;
  flashCharges: number;
  collectedPickupIds: string[];
  powerRestored: boolean;
  doorOpen: boolean;
  hasGeneratorFuse?: boolean;
  /** The main breaker in the control sublevel has been pulled. Optional: older saves predate it. */
  breakerThrown?: boolean;
  substationOnline?: boolean;
  /** Lilian: whether she was met, and whether this run lost her. Optional so v1 saves stay valid. */
  companionMet?: boolean;
  companionDead?: boolean;
}

export interface CheckpointRecord extends CheckpointState {
  version: 1;
  checkpointId: string;
  savedAt: number;
  player: { x: number; y: number; z: number };
}

/** Versioned local save data. Invalid or inaccessible storage is treated as an empty save. */
export class CheckpointSystem {
  private static readonly STORAGE_KEY = "nightfall.checkpoint.v1";
  private readonly status = document.querySelector<HTMLElement>("#save-status");

  constructor(private readonly player: pc.Entity) {
    this.setStatus("نقطة الحفظ: مفيش حفظ لسه");
  }

  load(): CheckpointRecord | null {
    try {
      const raw = window.localStorage.getItem(CheckpointSystem.STORAGE_KEY);
      if (!raw) return null;
      const value: unknown = JSON.parse(raw);
      if (!this.isRecord(value)) {
        this.setStatus("الحفظ بايظ — هتبدأ من الأول");
        return null;
      }
      this.setStatus("رجعت للحفظ — " + this.formatCheckpoint(value.checkpointId));
      return value;
    } catch {
      this.setStatus("الحفظ مش متاح");
      return null;
    }
  }

  save(checkpointId: string, state: CheckpointState): boolean {
    const position = this.player.getPosition();
    const record: CheckpointRecord = {
      version: 1,
      checkpointId,
      savedAt: Date.now(),
      player: { x: position.x, y: position.y, z: position.z },
      health: Math.max(1, Math.min(100, state.health)),
      hasUtilityKey: state.hasUtilityKey,
      batteriesCollected: Math.max(0, Math.floor(state.batteriesCollected)),
      flashlightOwned: state.flashlightOwned,
      flashlightCharge: Math.max(0, Math.min(100, state.flashlightCharge)),
      flashCharges: Math.max(0, Math.min(2, Math.floor(state.flashCharges))),
      collectedPickupIds: [...new Set(state.collectedPickupIds)],
      powerRestored: state.powerRestored,
      doorOpen: state.doorOpen,
      hasGeneratorFuse: state.hasGeneratorFuse ?? false,
      breakerThrown: state.breakerThrown ?? false,
      substationOnline: state.substationOnline ?? false,
      companionMet: state.companionMet ?? false,
      companionDead: state.companionDead ?? false
    };

    try {
      window.localStorage.setItem(CheckpointSystem.STORAGE_KEY, JSON.stringify(record));
      this.setStatus("اتحفظ — " + this.formatCheckpoint(checkpointId));
      return true;
    } catch {
      this.setStatus("الحفظ فشل — المتصفح مش مسموح له");
      return false;
    }
  }

  restorePlayer(record: CheckpointRecord): void {
    this.player.setPosition(record.player.x, record.player.y, record.player.z);
  }

  clear(): void {
    try {
      window.localStorage.removeItem(CheckpointSystem.STORAGE_KEY);
      this.setStatus("الحفظ اتشال");
    } catch {
      this.setStatus("مش قادر أحفظ");
    }
  }

  destroy(): void {
    if (this.status) this.status.textContent = "";
  }

  private isRecord(value: unknown): value is CheckpointRecord {
    if (!value || typeof value !== "object") return false;
    const data = value as Partial<CheckpointRecord>;
    const player = data.player;
    return data.version === 1 &&
      typeof data.checkpointId === "string" &&
      typeof data.savedAt === "number" && Number.isFinite(data.savedAt) &&
      Boolean(player) &&
      typeof player?.x === "number" && Number.isFinite(player.x) &&
      typeof player?.y === "number" && Number.isFinite(player.y) &&
      typeof player?.z === "number" && Number.isFinite(player.z) &&
      typeof data.health === "number" && Number.isFinite(data.health) &&
      typeof data.hasUtilityKey === "boolean" &&
      typeof data.batteriesCollected === "number" && Number.isFinite(data.batteriesCollected) &&
      typeof data.flashlightOwned === "boolean" &&
      typeof data.flashlightCharge === "number" && Number.isFinite(data.flashlightCharge) &&
      typeof data.flashCharges === "number" && Number.isFinite(data.flashCharges) &&
      Array.isArray(data.collectedPickupIds) &&
      data.collectedPickupIds.every((item) => typeof item === "string") &&
      typeof data.powerRestored === "boolean" &&
      typeof data.doorOpen === "boolean" &&
      (data.hasGeneratorFuse === undefined || typeof data.hasGeneratorFuse === "boolean") &&
      (data.breakerThrown === undefined || typeof data.breakerThrown === "boolean") &&
      (data.substationOnline === undefined || typeof data.substationOnline === "boolean") &&
      (data.companionMet === undefined || typeof data.companionMet === "boolean") &&
      (data.companionDead === undefined || typeof data.companionDead === "boolean");
  }

  private formatCheckpoint(id: string): string {
    const labels: Record<string, string> = {
      "checkpoint-start": "عنبر التمريض",
      // Do not "single-source" this from strings-ar.json: scripts/check-strings.mjs requires
      // every Arabic literal in src to have a register entry, so this stays a literal here.
      // Reading it from the register would need the check taught to skip register-only
      // strings, which is a hole in the guard, not a refactor.
      "checkpoint-security": "بوابة الأمن",
      "checkpoint-service": "ممر الخدمة",
      "checkpoint-undercroft": "غرفة المولّد"
    };
    return labels[id] ?? "المستشفى";
  }

  private setStatus(message: string): void {
    if (this.status) this.status.textContent = message;
  }
}
