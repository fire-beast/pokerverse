import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Profile } from '@pokerverse/shared';
import { StoreError, type HandRecord, type Store } from './types';

const KNOWN_ERRORS = ['insufficient_chips', 'already_seated', 'not_eligible', 'user_not_found', 'invalid_amount'];

function fail(error: { message: string } | null): never {
  const code = KNOWN_ERRORS.find((c) => error?.message?.includes(c));
  if (code) throw new StoreError(code);
  throw new Error(`Supabase error: ${error?.message ?? 'unknown'}`);
}

const toProfile = (r: { id: string; nickname: string; avatar: string; chips: number | string }): Profile => ({
  id: r.id,
  nickname: r.nickname,
  avatar: r.avatar,
  chips: Number(r.chips),
});

/**
 * Production store. Uses the service-role key (server only), which bypasses RLS.
 * All chip changes go through the atomic Postgres functions in supabase/migrations.
 */
export class SupabaseStore implements Store {
  readonly kind = 'supabase';
  private db: SupabaseClient;

  constructor(url: string, serviceKey: string) {
    this.db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  }

  private async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const { data, error } = await this.db.rpc(fn, args);
    if (error) fail(error);
    return data as T;
  }

  async createGuest(nickname: string, avatar: string) {
    const row = await this.rpc<Parameters<typeof toProfile>[0]>('create_guest', { p_nickname: nickname, p_avatar: avatar });
    return toProfile(row);
  }

  async getProfile(userId: string) {
    const { data, error } = await this.db.from('profiles').select('id,nickname,avatar,chips').eq('id', userId).maybeSingle();
    if (error) {
      if (error.code === '22P02') return null; // not a uuid
      fail(error);
    }
    return data ? toProfile(data) : null;
  }

  async updateProfile(userId: string, nickname: string, avatar: string) {
    const { data, error } = await this.db
      .from('profiles')
      .update({ nickname, avatar, updated_at: new Date().toISOString() })
      .eq('id', userId)
      .select('id,nickname,avatar,chips')
      .single();
    if (error) fail(error);
    return toProfile(data);
  }

  async buyIn(userId: string, tableCode: string, amount: number) {
    return Number(await this.rpc('buy_in', { p_user: userId, p_table: tableCode, p_amount: amount }));
  }

  async cashOut(userId: string, stack: number) {
    return Number(await this.rpc('cash_out', { p_user: userId, p_stack: stack }));
  }

  async syncStacks(tableCode: string, stacks: { userId: string; stack: number }[]) {
    await this.rpc('sync_stacks', {
      p_table: tableCode,
      p_stacks: stacks.map((s) => ({ user_id: s.userId, stack: s.stack })),
    });
  }

  async refill(userId: string) {
    return Number(await this.rpc('refill', { p_user: userId }));
  }

  async recoverOrphans() {
    return Number(await this.rpc('recover_orphans', {}));
  }

  async recordHand(h: HandRecord) {
    const { error } = await this.db.from('hands').insert({
      table_code: h.tableCode,
      variant: h.mode,
      hand_no: h.handNo,
      board: h.board,
      pot: h.pot,
      winners: h.winners,
      players: h.players,
    });
    if (error) fail(error);
  }
}
