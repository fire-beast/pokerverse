import { randomInt } from 'node:crypto';
import { MAX_SEATS, MIN_BUYIN_BB, STAKES, type StakesId } from '@pokerverse/shared';
import type { Server } from 'socket.io';
import type { Store } from '../store';
import { GameError, TableRoom } from './TableRoom';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
const PRIVATE_IDLE_MS = 10 * 60_000;
const PUBLIC_IDLE_MS = 2 * 60_000;

const PERMANENT: { name: string; stakes: StakesId }[] = [
  { name: 'Emerald Lounge', stakes: '10/20' },
  { name: 'Golden Room', stakes: '50/100' },
  { name: 'High Rollers', stakes: '100/200' },
];

export class TableManager {
  private rooms = new Map<string, TableRoom>();
  private lobbyTimer: NodeJS.Timeout | null = null;
  private publicCounter = 0;

  constructor(private io: Server, private store: Store) {
    for (const t of PERMANENT) this.create({ ...t, maxSeats: MAX_SEATS, isPrivate: false, permanent: true });
    setInterval(() => this.cleanup(), 30_000).unref();
  }

  private newCode(): string {
    for (;;) {
      let code = '';
      for (let i = 0; i < 6; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
      if (!this.rooms.has(code)) return code;
    }
  }

  create(opts: { name?: string; stakes: StakesId; maxSeats: number; isPrivate: boolean; permanent?: boolean }): TableRoom {
    const code = this.newCode();
    const room = new TableRoom(
      {
        code,
        name: opts.name ?? (opts.isPrivate ? `Private ${code}` : `Table ${++this.publicCounter + PERMANENT.length}`),
        stakes: opts.stakes,
        maxSeats: opts.maxSeats,
        isPrivate: opts.isPrivate,
        permanent: !!opts.permanent,
      },
      {
        store: this.store,
        onChange: () => this.notifyLobby(),
        emitBalance: (userId, chips) => this.io.to(`user:${userId}`).emit('wallet:balance', { chips }),
        isSeatedElsewhere: (userId, code) => this.seatedAt(userId) !== null && this.seatedAt(userId) !== code,
      },
    );
    this.rooms.set(code, room);
    this.notifyLobby();
    return room;
  }

  get(code: string): TableRoom {
    const room = this.rooms.get(code.toUpperCase());
    if (!room) throw new GameError('table_not_found');
    return room;
  }

  seatedAt(userId: string): string | null {
    for (const room of this.rooms.values()) if (room.seatOf(userId) >= 0) return room.code;
    return null;
  }

  summaries() {
    return [...this.rooms.values()]
      .filter((r) => !r.isPrivate)
      .map((r) => r.summary())
      .sort((a, b) => a.bb - b.bb || b.players - a.players);
  }

  /** Best public table with a free seat the player can afford; creates one if none. */
  quickPlay(balance: number): string {
    const affordable = (bb: number) => balance >= MIN_BUYIN_BB * bb;
    const candidates = [...this.rooms.values()]
      .filter((r) => !r.isPrivate && r.seatedCount < r.maxSeats && affordable(r.bb))
      .sort((a, b) => b.seatedCount - a.seatedCount || a.bb - b.bb);
    if (candidates[0]) return candidates[0].code;
    if (!affordable(STAKES['10/20'].bb)) throw new GameError('insufficient_chips');
    return this.create({ stakes: '10/20', maxSeats: MAX_SEATS, isPrivate: false }).code;
  }

  notifyLobby() {
    if (this.lobbyTimer) return;
    this.lobbyTimer = setTimeout(() => {
      this.lobbyTimer = null;
      this.io.to('lobby').emit('lobby:tables', this.summaries());
    }, 250);
  }

  private cleanup() {
    const now = Date.now();
    for (const room of this.rooms.values()) {
      if (room.permanent || !room.isIdle) continue;
      if (now - room.lastActive > (room.isPrivate ? PRIVATE_IDLE_MS : PUBLIC_IDLE_MS)) {
        this.rooms.delete(room.code);
        this.notifyLobby();
      }
    }
  }

  async shutdown() {
    await Promise.all([...this.rooms.values()].map((r) => r.shutdown()));
  }
}
