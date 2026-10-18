import { randomUUID } from 'node:crypto';
import {
  act, currentDecisionPhase, decide, forceFold, nextButtonSeat, startHand, timeoutAction, toView, EngineError,
  type HandState, type PlayerAction, type Step,
} from '@pokerverse/game-engine';
import {
  ACTION_TIMEOUT_MS, MAX_BUYIN_BB, MIN_BUYIN_BB, NEXT_HAND_DELAY_MS, RECONNECT_GRACE_MS, SHOWDOWN_EXTRA_MS, STAKES,
  type ChatMessage, type GameModeId, type Profile, type StakesId, type TableSummary, type TableView,
} from '@pokerverse/shared';
import type { Socket } from 'socket.io';
import type { Store } from '../store';
import { cleanText } from '../chat';

/** Disconnected players who were sat out are stood up (chips returned) after this. */
const AWAY_STAND_UP_MS = 5 * 60_000;
/** Consecutive timeouts before a player is sat out. */
const MAX_TIMEOUTS = 2;
const START_DELAY_MS = 1_500;

export class GameError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

interface Seat {
  userId: string;
  nickname: string;
  avatar: string;
  stack: number;
  sittingOut: boolean;
  disconnected: boolean;
  leaving: boolean;
  timeouts: number;
  graceTimer?: NodeJS.Timeout;
  awayTimer?: NodeJS.Timeout;
}

export interface RoomDeps {
  store: Store;
  onChange: () => void;
  emitBalance: (userId: string, chips: number) => void;
  isSeatedElsewhere: (userId: string, code: string) => boolean;
}

export interface RoomOptions {
  code: string;
  name: string;
  mode: GameModeId;
  stakes: StakesId;
  maxSeats: number;
  isPrivate: boolean;
  permanent: boolean;
}

export class TableRoom {
  readonly code: string;
  readonly name: string;
  readonly mode: GameModeId;
  readonly stakes: StakesId;
  readonly sb: number;
  readonly bb: number;
  readonly maxSeats: number;
  readonly isPrivate: boolean;
  readonly permanent: boolean;

  private seats: (Seat | null)[];
  private reserved = new Set<number>();
  private hand: HandState | null = null;
  private handNo = 0;
  private button = -1;
  private turnTimer: NodeJS.Timeout | null = null;
  private turnDeadline = 0;
  private turnTotal = 0;
  /** "handNo:seat" (or "handNo:d:hook:phase" for decisions) the running timer belongs to. */
  private turnKey = '';
  private nextHandTimer: NodeJS.Timeout | null = null;
  private nextHandAt = 0;
  private clients = new Map<string, Socket>();
  private chat: ChatMessage[] = [];
  lastActive = Date.now();

  constructor(opts: RoomOptions, private deps: RoomDeps) {
    this.code = opts.code;
    this.name = opts.name;
    this.mode = opts.mode;
    this.stakes = opts.stakes;
    this.sb = STAKES[opts.stakes].sb;
    this.bb = STAKES[opts.stakes].bb;
    this.maxSeats = opts.maxSeats;
    this.isPrivate = opts.isPrivate;
    this.permanent = opts.permanent;
    this.seats = Array.from({ length: opts.maxSeats }, () => null);
  }

  // ------------------------------------------------------------ queries

  seatOf(userId: string): number {
    return this.seats.findIndex((s) => s?.userId === userId);
  }

  get seatedCount() {
    return this.seats.filter(Boolean).length;
  }

  get isIdle() {
    return this.seatedCount === 0 && this.clients.size === 0;
  }

  private get handActive() {
    return !!this.hand && this.hand.phase !== 'complete';
  }

  private inHand(seat: number) {
    return this.handActive && !!this.hand!.players.find((p) => p.seat === seat && !p.folded);
  }

  summary(): TableSummary {
    return {
      code: this.code, name: this.name, mode: this.mode, stakes: this.stakes, sb: this.sb, bb: this.bb,
      maxSeats: this.maxSeats, players: this.seatedCount,
    };
  }

  view(userId: string): TableView {
    const mySeat = this.seatOf(userId);
    const h = this.hand;
    const inThisHand = h && mySeat >= 0 && h.players.some((p) => p.seat === mySeat && p.id === userId);
    const now = Date.now();
    return {
      code: this.code,
      name: this.name,
      isPrivate: this.isPrivate,
      mode: this.mode,
      stakes: this.stakes,
      sb: this.sb,
      bb: this.bb,
      maxSeats: this.maxSeats,
      seats: this.seats.map((s, i) =>
        s && {
          seat: i, userId: s.userId, nickname: s.nickname, avatar: s.avatar, stack: s.stack,
          sittingOut: s.sittingOut, disconnected: s.disconnected, leaving: s.leaving,
        },
      ),
      mySeat: mySeat >= 0 ? mySeat : null,
      hand: h ? toView(h, inThisHand ? mySeat : null) : null,
      turn:
        h && h.phase === 'betting' && h.toAct !== null && this.turnDeadline
          ? { seat: h.toAct, msLeft: Math.max(0, this.turnDeadline - now), msTotal: this.turnTotal }
          : null,
      decision:
        h && h.phase === 'decision' && this.turnDeadline
          ? { id: currentDecisionPhase(h)!.id, msLeft: Math.max(0, this.turnDeadline - now), msTotal: this.turnTotal }
          : null,
      nextHandInMs: this.nextHandAt ? Math.max(0, this.nextHandAt - now) : null,
    };
  }

  chatHistory() {
    return this.chat.slice(-30);
  }

  // ------------------------------------------------------------ clients

  addClient(socket: Socket) {
    const user = socket.data.user as Profile;
    this.clients.set(socket.id, socket);
    this.lastActive = Date.now();
    const idx = this.seatOf(user.id);
    if (idx >= 0) {
      const seat = this.seats[idx]!;
      seat.nickname = user.nickname;
      seat.avatar = user.avatar;
      if (seat.disconnected) {
        seat.disconnected = false;
        clearTimeout(seat.graceTimer);
        clearTimeout(seat.awayTimer);
        this.broadcast();
      }
    }
  }

  removeClient(socket: Socket) {
    if (!this.clients.delete(socket.id)) return;
    this.lastActive = Date.now();
    const userId = (socket.data.user as Profile).id;
    const stillHere = [...this.clients.values()].some((s) => (s.data.user as Profile).id === userId);
    const idx = this.seatOf(userId);
    if (!stillHere && idx >= 0) this.markDisconnected(idx);
  }

  private markDisconnected(idx: number) {
    const seat = this.seats[idx]!;
    seat.disconnected = true;
    clearTimeout(seat.graceTimer);
    seat.graceTimer = setTimeout(() => {
      if (this.seats[idx] !== seat || !seat.disconnected) return;
      seat.sittingOut = true;
      if (this.inHand(idx)) this.apply(forceFold(this.hand!, idx), false);
      else this.broadcast();
      seat.awayTimer = setTimeout(() => {
        if (this.seats[idx] === seat && seat.disconnected) this.leave(seat.userId);
      }, AWAY_STAND_UP_MS);
    }, RECONNECT_GRACE_MS);
    this.broadcast();
  }

  // ------------------------------------------------------------ player commands

  async sit(user: Profile, seatIdx: number, buyIn: number) {
    if (seatIdx < 0 || seatIdx >= this.maxSeats) throw new GameError('invalid_input');
    if (this.seatOf(user.id) >= 0 || this.deps.isSeatedElsewhere(user.id, this.code)) throw new GameError('already_seated');
    if (this.seats[seatIdx] || this.reserved.has(seatIdx)) throw new GameError('seat_taken');
    if (buyIn < MIN_BUYIN_BB * this.bb || buyIn > MAX_BUYIN_BB * this.bb) throw new GameError('bad_amount');

    this.reserved.add(seatIdx);
    try {
      const balance = await this.deps.store.buyIn(user.id, this.code, buyIn);
      this.seats[seatIdx] = {
        userId: user.id, nickname: user.nickname, avatar: user.avatar, stack: buyIn,
        sittingOut: false, disconnected: false, leaving: false, timeouts: 0,
      };
      this.deps.emitBalance(user.id, balance);
    } finally {
      this.reserved.delete(seatIdx);
    }
    this.lastActive = Date.now();
    this.broadcast();
    this.deps.onChange();
    this.maybeStartHand();
  }

  handleAction(userId: string, handNo: number, action: PlayerAction) {
    const idx = this.seatOf(userId);
    if (idx < 0) throw new GameError('not_seated');
    if (!this.handActive || this.hand!.handNo !== handNo) throw new GameError('stale_hand');
    const step = act(this.hand!, idx, action);
    this.seats[idx]!.timeouts = 0;
    this.apply(step, true);
  }

  /** Pineapple discard / 3 Lines arrangement. Doesn't restart the shared decision timer. */
  handleDecision(userId: string, handNo: number, payload: unknown) {
    const idx = this.seatOf(userId);
    if (idx < 0) throw new GameError('not_seated');
    if (!this.handActive || this.hand!.handNo !== handNo) throw new GameError('stale_hand');
    this.apply(decide(this.hand!, idx, payload), false);
  }

  sitOut(userId: string) {
    const idx = this.seatOf(userId);
    if (idx < 0) throw new GameError('not_seated');
    this.seats[idx]!.sittingOut = true; // takes effect from the next hand
    this.broadcast();
  }

  sitIn(userId: string) {
    const idx = this.seatOf(userId);
    if (idx < 0) throw new GameError('not_seated');
    const seat = this.seats[idx]!;
    seat.sittingOut = false;
    seat.timeouts = 0;
    this.broadcast();
    this.maybeStartHand();
  }

  /** Leaving mid-hand folds; the seat (and chips) are released when the hand ends. */
  leave(userId: string) {
    const idx = this.seatOf(userId);
    if (idx < 0) return;
    const seat = this.seats[idx]!;
    seat.leaving = true;
    const inActiveHand = this.handActive && this.hand!.players.some((p) => p.seat === idx);
    if (!inActiveHand) {
      this.standUp(idx);
      this.broadcast();
      return;
    }
    if (this.inHand(idx)) this.apply(forceFold(this.hand!, idx), false);
    else this.broadcast();
  }

  sendChat(user: Profile, text: string) {
    const msg: ChatMessage = {
      id: randomUUID(), userId: user.id, nickname: user.nickname, avatar: user.avatar,
      text: cleanText(text), ts: Date.now(),
    };
    this.chat.push(msg);
    if (this.chat.length > 50) this.chat.shift();
    for (const s of this.clients.values()) s.emit('chat:message', { ...msg, code: this.code });
  }

  // ------------------------------------------------------------ hand lifecycle

  private eligibleSeats(): number[] {
    return this.seats.flatMap((s, i) => (s && !s.sittingOut && !s.leaving && s.stack > 0 ? [i] : []));
  }

  private maybeStartHand() {
    if (this.handActive || this.nextHandTimer) return;
    if (this.eligibleSeats().length < 2) return;
    this.scheduleNextHand(START_DELAY_MS);
  }

  private scheduleNextHand(delay: number) {
    this.nextHandAt = Date.now() + delay;
    this.nextHandTimer = setTimeout(() => {
      this.nextHandTimer = null;
      this.nextHandAt = 0;
      const eligible = this.eligibleSeats();
      if (eligible.length < 2) {
        this.hand = null;
        this.broadcast();
        return;
      }
      this.button = nextButtonSeat(eligible, this.button);
      this.handNo++;
      const step = startHand({
        variantId: this.mode,
        handNo: this.handNo,
        sb: this.sb,
        bb: this.bb,
        button: this.button,
        players: eligible.map((i) => ({ seat: i, id: this.seats[i]!.userId, stack: this.seats[i]!.stack })),
      });
      this.lastActive = Date.now();
      this.apply(step, true);
    }, delay);
  }

  private apply(step: Step, resetTimer: boolean) {
    this.hand = step.state;
    if (this.hand.phase === 'complete') {
      this.onHandEnd();
      return;
    }
    if (resetTimer || timerKey(this.hand) !== this.turnKey) this.startTurnTimer();
    this.broadcast();
  }

  private startTurnTimer() {
    if (this.turnTimer) clearTimeout(this.turnTimer);
    this.turnTimer = null;
    this.turnDeadline = 0;
    const h = this.hand;
    this.turnKey = h ? timerKey(h) : '';
    if (h?.phase === 'decision') return this.startDecisionTimer(h);
    if (!h || h.phase !== 'betting' || h.toAct === null) return;
    const seatIdx = h.toAct;
    const handNo = h.handNo;
    this.turnDeadline = Date.now() + ACTION_TIMEOUT_MS;
    this.turnTotal = ACTION_TIMEOUT_MS;
    this.turnTimer = setTimeout(() => {
      this.turnTimer = null;
      if (!this.hand || this.hand.handNo !== handNo || this.hand.toAct !== seatIdx) return;
      const seat = this.seats[seatIdx];
      if (seat && ++seat.timeouts >= MAX_TIMEOUTS) seat.sittingOut = true;
      this.apply(timeoutAction(this.hand, seatIdx), true);
    }, ACTION_TIMEOUT_MS);
  }

  /** One shared clock for a decision phase; whoever hasn't decided when it runs out gets the auto choice. */
  private startDecisionTimer(h: HandState) {
    const ms = currentDecisionPhase(h)!.timeoutMs;
    const key = this.turnKey;
    this.turnDeadline = Date.now() + ms;
    this.turnTotal = ms;
    this.turnTimer = setTimeout(() => {
      this.turnTimer = null;
      let s = this.hand;
      if (!s || timerKey(s) !== key) return;
      while (s.phase === 'decision' && timerKey(s) === key) s = timeoutAction(s, s.decision!.pending[0]).state;
      this.apply({ state: s, events: [] }, true);
    }, ms);
  }

  private onHandEnd() {
    if (this.turnTimer) clearTimeout(this.turnTimer);
    this.turnTimer = null;
    this.turnDeadline = 0;
    this.turnKey = '';
    const h = this.hand!;
    const result = h.result!;

    for (const p of h.players) {
      const seat = this.seats[p.seat];
      if (seat?.userId === p.id) seat.stack = p.stack;
    }

    const nick = (userId: string) => this.seats.find((s) => s?.userId === userId)?.nickname ?? '?';
    this.deps.store
      .recordHand({
        tableCode: this.code,
        mode: this.mode,
        handNo: h.handNo,
        board: h.boards.flat(),
        pot: h.players.reduce((a, p) => a + p.total, 0),
        winners: Object.entries(result.payouts).map(([seat, amount]) => {
          const p = h.players.find((x) => x.seat === Number(seat))!;
          return {
            userId: p.id, nickname: nick(p.id), amount,
            handName: result.pots.find((pot) => pot.winners.includes(p.seat))?.handName ?? null,
          };
        }),
        players: h.players.map((p) => ({
          userId: p.id, nickname: nick(p.id), seat: p.seat,
          net: (result.payouts[p.seat] ?? 0) - p.total,
          shown: result.shown[p.seat]?.cards ?? null,
        })),
      })
      .catch((e) => console.error('recordHand failed', e));

    // Stand up leavers and busted players; persist everyone else's stack.
    this.seats.forEach((s, i) => {
      if (s && (s.leaving || s.stack === 0)) this.standUp(i);
    });
    const stacks = this.seats.flatMap((s) => (s ? [{ userId: s.userId, stack: s.stack }] : []));
    if (stacks.length) this.deps.store.syncStacks(this.code, stacks).catch((e) => console.error('syncStacks failed', e));

    this.scheduleNextHand(NEXT_HAND_DELAY_MS + (result.endedBy === 'showdown' ? SHOWDOWN_EXTRA_MS : 0));
    this.broadcast();
    this.deps.onChange();
  }

  private standUp(idx: number) {
    const seat = this.seats[idx];
    if (!seat) return;
    clearTimeout(seat.graceTimer);
    clearTimeout(seat.awayTimer);
    this.seats[idx] = null;
    this.deps.store
      .cashOut(seat.userId, seat.stack)
      .then((balance) => this.deps.emitBalance(seat.userId, balance))
      .catch((e) => console.error('cashOut failed (will be recovered on restart)', e));
    this.deps.onChange();
  }

  /** Server shutdown: return every stack (committed chips of an unfinished hand are refunded). */
  async shutdown() {
    if (this.turnTimer) clearTimeout(this.turnTimer);
    if (this.nextHandTimer) clearTimeout(this.nextHandTimer);
    const jobs = this.seats.map((s, i) => {
      if (!s) return null;
      const p = this.handActive ? this.hand!.players.find((x) => x.seat === i && x.id === s.userId) : undefined;
      const stack = p ? p.stack + p.total : s.stack;
      return this.deps.store.cashOut(s.userId, stack).catch((e) => console.error('shutdown cashOut', e));
    });
    await Promise.all(jobs);
  }

  broadcast() {
    for (const s of this.clients.values()) s.emit('table:state', this.view((s.data.user as Profile).id));
  }
}

function timerKey(h: HandState): string {
  return h.phase === 'decision' ? `${h.handNo}:d:${h.decision!.hook}:${h.decision!.phaseIndex}` : `${h.handNo}:${h.toAct}`;
}

export function toErrorCode(e: unknown): string {
  if (e instanceof GameError || e instanceof EngineError) return e.code;
  if (e && typeof e === 'object' && 'code' in e && typeof (e as { code: unknown }).code === 'string') {
    return (e as { code: string }).code;
  }
  console.error(e);
  return 'server_error';
}
