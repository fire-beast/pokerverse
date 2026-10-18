import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { REFILL_BELOW, REFILL_TO, STARTING_CHIPS, type Profile } from '@pokerverse/shared';
import { StoreError, type HandRecord, type Store } from './types';

interface Data {
  profiles: Record<string, Profile & { createdAt: number }>;
  ledger: { userId: string; delta: number; balanceAfter: number; reason: string; tableCode: string | null; at: number }[];
  seats: Record<string, { tableCode: string; stack: number }>;
  hands: (HandRecord & { at: number })[];
}

/**
 * Zero-setup store for local development: a JSON file mirroring the Supabase schema.
 * Node is single-threaded and every method mutates synchronously, so each one is atomic.
 */
export class FileStore implements Store {
  readonly kind = 'file';
  private data: Data = { profiles: {}, ledger: [], seats: {}, hands: [] };
  private file: string;
  private saveTimer: NodeJS.Timeout | null = null;

  constructor(dir: string) {
    mkdirSync(dir, { recursive: true });
    this.file = join(dir, 'dev-db.json');
    try {
      this.data = { ...this.data, ...JSON.parse(readFileSync(this.file, 'utf8')) };
    } catch {
      /* first run */
    }
  }

  private save() {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => this.flush(), 200);
  }

  flush() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    writeFileSync(`${this.file}.tmp`, JSON.stringify(this.data));
    renameSync(`${this.file}.tmp`, this.file);
  }

  private move(userId: string, delta: number, reason: string, tableCode: string | null): number {
    const p = this.data.profiles[userId];
    if (!p) throw new StoreError('user_not_found');
    if (p.chips + delta < 0) throw new StoreError('insufficient_chips');
    p.chips += delta;
    this.data.ledger.push({ userId, delta, balanceAfter: p.chips, reason, tableCode, at: Date.now() });
    this.save();
    return p.chips;
  }

  private pub(p: Profile): Profile {
    return { id: p.id, nickname: p.nickname, avatar: p.avatar, chips: p.chips };
  }

  async createGuest(nickname: string, avatar: string) {
    const id = randomUUID();
    this.data.profiles[id] = { id, nickname, avatar, chips: 0, createdAt: Date.now() };
    this.move(id, STARTING_CHIPS, 'signup', null);
    return this.pub(this.data.profiles[id]);
  }

  async getProfile(userId: string) {
    const p = this.data.profiles[userId];
    return p ? this.pub(p) : null;
  }

  async updateProfile(userId: string, nickname: string, avatar: string) {
    const p = this.data.profiles[userId];
    if (!p) throw new StoreError('user_not_found');
    p.nickname = nickname;
    p.avatar = avatar;
    this.save();
    return this.pub(p);
  }

  async buyIn(userId: string, tableCode: string, amount: number) {
    if (this.data.seats[userId]) throw new StoreError('already_seated');
    const balance = this.move(userId, -amount, 'buy_in', tableCode);
    this.data.seats[userId] = { tableCode, stack: amount };
    return balance;
  }

  async cashOut(userId: string, stack: number) {
    const seat = this.data.seats[userId];
    if (!seat) return this.data.profiles[userId]?.chips ?? 0;
    delete this.data.seats[userId];
    this.save();
    return this.move(userId, stack, 'cash_out', seat.tableCode);
  }

  async syncStacks(tableCode: string, stacks: { userId: string; stack: number }[]) {
    for (const { userId, stack } of stacks) {
      const seat = this.data.seats[userId];
      if (seat && seat.tableCode === tableCode) seat.stack = stack;
    }
    this.save();
  }

  async refill(userId: string) {
    const p = this.data.profiles[userId];
    if (!p) throw new StoreError('user_not_found');
    if (p.chips >= REFILL_BELOW || this.data.seats[userId]) throw new StoreError('not_eligible');
    return this.move(userId, REFILL_TO - p.chips, 'refill', null);
  }

  async recoverOrphans() {
    const entries = Object.entries(this.data.seats);
    for (const [userId, seat] of entries) {
      delete this.data.seats[userId];
      if (this.data.profiles[userId]) this.move(userId, seat.stack, 'recovery', seat.tableCode);
    }
    this.save();
    return entries.length;
  }

  async recordHand(hand: HandRecord) {
    this.data.hands.push({ ...hand, at: Date.now() });
    if (this.data.hands.length > 1000) this.data.hands.splice(0, this.data.hands.length - 1000);
    this.save();
  }
}
