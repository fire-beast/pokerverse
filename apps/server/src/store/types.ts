import type { Profile } from '@pokerverse/shared';

export class StoreError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

export interface HandRecord {
  tableCode: string;
  mode: string;
  handNo: number;
  board: string[];
  pot: number;
  winners: { userId: string; nickname: string; amount: number; handName: string | null }[];
  players: { userId: string; nickname: string; seat: number; net: number; shown: string[] | null }[];
}

/**
 * Everything persistent. All chip changes are atomic and write a ledger row.
 * Implementations: FileStore (local dev, no setup) and SupabaseStore (production).
 */
export interface Store {
  readonly kind: string;
  createGuest(nickname: string, avatar: string): Promise<Profile>;
  getProfile(userId: string): Promise<Profile | null>;
  updateProfile(userId: string, nickname: string, avatar: string): Promise<Profile>;
  /** Moves chips from balance to a table. Throws insufficient_chips / already_seated. Returns new balance. */
  buyIn(userId: string, tableCode: string, amount: number): Promise<number>;
  /** Returns the final stack to the balance and frees the seat. Idempotent. Returns new balance. */
  cashOut(userId: string, stack: number): Promise<number>;
  /** Persists live stacks after each hand (for crash recovery). */
  syncStacks(tableCode: string, stacks: { userId: string; stack: number }[]): Promise<void>;
  /** Tops the balance up to REFILL_TO. Throws not_eligible. Returns new balance. */
  refill(userId: string): Promise<number>;
  /** On boot: returns chips of any seats left over from a crash/restart. Returns count. */
  recoverOrphans(): Promise<number>;
  recordHand(hand: HandRecord): Promise<void>;
}
