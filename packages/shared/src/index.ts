import { z } from 'zod';
import type { HandView } from '@pokerverse/game-engine';

export type {
  Card, HandView, PlayerView, HandResultView, LegalActions, PlayerAction, Street,
} from '@pokerverse/game-engine';

// ---------------------------------------------------------------- constants

export const STAKES = {
  '10/20': { sb: 10, bb: 20 },
  '50/100': { sb: 50, bb: 100 },
  '100/200': { sb: 100, bb: 200 },
} as const;
export type StakesId = keyof typeof STAKES;
export const STAKES_IDS = Object.keys(STAKES) as StakesId[];

export const GAME_MODES = {
  holdem: {
    name: "Texas Hold'em",
    short: "Hold'em",
    icon: '♠',
    tagline: '2 cards, 1 board. The classic.',
    rules: ['You get 2 hole cards.', 'Make the best 5-card hand with the 5 board cards.'],
  },
  pineapple: {
    name: 'Pineapple',
    short: 'Pineapple',
    icon: '🍍',
    tagline: 'Start with 5, end with 2.',
    rules: [
      'You get 5 hole cards.',
      'Discard 1 right after the flop, 1 after the turn and 1 after the river.',
      "Then it's Texas Hold'em with your last 2.",
    ],
  },
  'three-lines': {
    name: '3 Lines',
    short: '3 Lines',
    icon: '☰',
    tagline: '6 cards, 3 boards, win the most lines.',
    rules: [
      'You get 6 hole cards. Before the flop, split them into 3 pairs: one per line.',
      'Three boards run together: 3 flops, 3 turns, 3 rivers.',
      "Each line plays as Hold'em on its own board. Win the most lines to take the pot; equal lines split it.",
    ],
  },
} as const;
export type GameModeId = keyof typeof GAME_MODES;
export const GAME_MODE_IDS = Object.keys(GAME_MODES) as GameModeId[];
export const gameModeSchema = z.enum(['holdem', 'pineapple', 'three-lines']);

export const STARTING_CHIPS = 10_000;
export const REFILL_BELOW = 500;
export const REFILL_TO = 10_000;
export const MIN_BUYIN_BB = 20;
export const MAX_BUYIN_BB = 100;
export const MIN_SEATS = 2;
export const MAX_SEATS = 6;
export const ACTION_TIMEOUT_MS = 20_000;
export const NEXT_HAND_DELAY_MS = 4_000;
/** Extra time to look at a showdown before the next hand. */
export const SHOWDOWN_EXTRA_MS = 2_000;
export const RECONNECT_GRACE_MS = 60_000;
export const CHAT_MAX_LEN = 200;

export const AVATARS = [
  '😎', '🦊', '🐼', '🐯', '🦁', '🐸', '🐵', '🦄', '🐙', '🤠', '👽', '🤖', '🐲', '🦉', '🐺', '🐨', '🐧', '🦈', '🍀', '🔥',
] as const;

// ---------------------------------------------------------------- schemas (validated on the server)

export const nicknameSchema = z
  .string()
  .trim()
  .min(2, 'Nickname must be 2–16 characters')
  .max(16, 'Nickname must be 2–16 characters')
  .regex(/^[\p{L}\p{N} _.\-]+$/u, 'Letters, numbers, spaces and _ . - only');
export const avatarSchema = z.enum(AVATARS);
export const profileInputSchema = z.object({ nickname: nicknameSchema, avatar: avatarSchema });

export const codeSchema = z.string().trim().toUpperCase().regex(/^[A-Z0-9]{6}$/, 'Invalid table code');
export const codeOnlySchema = z.object({ code: codeSchema });
export const createTableSchema = z.object({
  mode: gameModeSchema.default('holdem'),
  stakes: z.enum(['10/20', '50/100', '100/200']),
  maxSeats: z.number().int().min(MIN_SEATS).max(MAX_SEATS),
});
export const sitSchema = z.object({
  code: codeSchema,
  seat: z.number().int().min(0).max(MAX_SEATS - 1),
  buyIn: z.number().int().positive(),
});
export const actionSchema = z.object({
  code: codeSchema,
  handNo: z.number().int(),
  action: z.discriminatedUnion('type', [
    z.object({ type: z.literal('fold') }),
    z.object({ type: z.literal('check') }),
    z.object({ type: z.literal('call') }),
    z.object({ type: z.literal('bet'), amount: z.number().int().positive() }),
    z.object({ type: z.literal('raise'), amount: z.number().int().positive() }),
    z.object({ type: z.literal('allin') }),
  ]),
});
const cardSchema = z.string().regex(/^[2-9TJQKA][shdc]$/);
export const decideSchema = z.object({
  code: codeSchema,
  handNo: z.number().int(),
  /** Pineapple: the card to discard. 3 Lines: all 6 cards in line order. */
  payload: z.union([cardSchema, z.array(cardSchema).max(6)]),
});
export const quickPlaySchema = z.object({ mode: gameModeSchema.default('holdem') });
export const chatSchema = z.object({
  code: codeSchema,
  text: z.string().trim().min(1).max(CHAT_MAX_LEN),
});

// ---------------------------------------------------------------- views

export interface Profile {
  id: string;
  nickname: string;
  avatar: string;
  chips: number;
}

export interface SeatView {
  seat: number;
  userId: string;
  nickname: string;
  avatar: string;
  /** Stack shown when not in a hand (in-hand stacks are in hand.players). */
  stack: number;
  sittingOut: boolean;
  disconnected: boolean;
  leaving: boolean;
}

export interface TableView {
  code: string;
  name: string;
  isPrivate: boolean;
  mode: GameModeId;
  stakes: StakesId;
  sb: number;
  bb: number;
  maxSeats: number;
  seats: (SeatView | null)[];
  mySeat: number | null;
  hand: HandView | null;
  /** Countdown for the player to act (relative ms to avoid clock skew). */
  turn: { seat: number; msLeft: number; msTotal: number } | null;
  /** Countdown for the running decision phase (discard / arrange lines). */
  decision: { id: string; msLeft: number; msTotal: number } | null;
  nextHandInMs: number | null;
}

export interface TableSummary {
  code: string;
  name: string;
  mode: GameModeId;
  stakes: StakesId;
  sb: number;
  bb: number;
  maxSeats: number;
  players: number;
}

export interface ChatMessage {
  id: string;
  userId: string;
  nickname: string;
  avatar: string;
  text: string;
  ts: number;
}

// ---------------------------------------------------------------- socket contract

export type Ack<T = null> = { ok: true; data: T } | { ok: false; error: string };
type Cb<T = null> = (res: Ack<T>) => void;

export interface ClientToServerEvents {
  me: (cb: Cb<{ profile: Profile; seatedAt: string | null }>) => void;
  'me:update': (payload: z.input<typeof profileInputSchema>, cb: Cb<Profile>) => void;
  'wallet:refill': (cb: Cb<{ chips: number }>) => void;
  'lobby:subscribe': (cb: Cb<TableSummary[]>) => void;
  'lobby:unsubscribe': () => void;
  'table:quickPlay': (payload: z.input<typeof quickPlaySchema>, cb: Cb<{ code: string }>) => void;
  'table:create': (payload: z.input<typeof createTableSchema>, cb: Cb<{ code: string }>) => void;
  'table:join': (payload: { code: string }, cb: Cb<{ view: TableView; chat: ChatMessage[] }>) => void;
  /** Stop receiving updates for a table (navigating away). Seated players are treated as disconnected. */
  'table:unwatch': (payload: { code: string }) => void;
  'table:sit': (payload: z.input<typeof sitSchema>, cb: Cb) => void;
  'table:action': (payload: z.input<typeof actionSchema>, cb: Cb) => void;
  'table:decide': (payload: z.input<typeof decideSchema>, cb: Cb) => void;
  'table:sitOut': (payload: { code: string }, cb: Cb) => void;
  'table:sitIn': (payload: { code: string }, cb: Cb) => void;
  'table:leave': (payload: { code: string }, cb: Cb) => void;
  'chat:send': (payload: z.input<typeof chatSchema>, cb: Cb) => void;
}

export interface ServerToClientEvents {
  'lobby:tables': (tables: TableSummary[]) => void;
  'table:state': (view: TableView) => void;
  'chat:message': (msg: ChatMessage & { code: string }) => void;
  'wallet:balance': (data: { chips: number }) => void;
}

/** Human-readable messages for server error codes. */
export const ERROR_MESSAGES: Record<string, string> = {
  not_your_turn: "It's not your turn",
  bad_amount: 'Invalid bet amount',
  cannot_check: "You can't check",
  cannot_raise: "You can't raise right now",
  insufficient_chips: "You don't have enough chips",
  already_seated: "You're already seated at a table",
  seat_taken: 'That seat is taken',
  table_not_found: 'Table not found',
  table_full: 'Table is full',
  not_seated: "You're not seated",
  not_eligible: `Refill is available below ${REFILL_BELOW.toLocaleString()} chips when you're not seated`,
  rate_limited: 'Slow down a little',
  invalid_input: 'Invalid input',
  stale_hand: 'That hand is over',
  bad_card: 'Pick one of your cards',
  bad_arrangement: 'Use each of your 6 cards once',
  no_decision_pending: 'Already locked in',
};
