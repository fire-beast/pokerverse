import type { Card } from './cards';
import type { EvaluatedHand } from './evaluator';

export type StreetName = 'flop' | 'turn' | 'river';
export type Street = 'preflop' | StreetName;
/**
 * Where decision phases can run:
 * - `afterDeal`: hole cards dealt, before preflop betting.
 * - `dealt:<street>`: that street's cards are out, before its betting.
 * - `afterBetting:<street>`: that street's betting is closed, before the next cards.
 */
export type PhaseHook = 'afterDeal' | `dealt:${StreetName}` | `afterBetting:${Street}`;

export interface EnginePlayer {
  seat: number;
  id: string;
  /** Chips behind (not yet committed). */
  stack: number;
  hole: Card[];
  /** Chips committed on the current street. */
  bet: number;
  /** Chips committed over the whole hand (includes `bet`). */
  total: number;
  folded: boolean;
  allIn: boolean;
  /** Has voluntarily acted on this street. */
  acted: boolean;
  /** `raiseLevel` at the time of this player's last action (-1 = not yet on this street). */
  seenLevel: number;
  lastAction: string | null;
}

export interface PotResult {
  amount: number;
  eligible: number[];
  winners: number[];
  shares: Record<number, number>;
  handName: string | null;
  /** Multi-board variants: winner seats of each board/line. */
  lineWinners?: number[][];
  /** Multi-board variants: seat -> lines won (ties split, e.g. 1.5). */
  points?: Record<number, number>;
}

export interface ShownHand {
  cards: Card[];
  /** One evaluated hand per board. */
  hands: EvaluatedHand[];
}

export interface HandResult {
  endedBy: 'fold' | 'showdown';
  pots: PotResult[];
  /** seat -> total chips won from pots */
  payouts: Record<number, number>;
  /** seat -> uncalled chips returned */
  refunds: Record<number, number>;
  /** Only populated at showdown. Folded hands are never revealed. */
  shown: Record<number, ShownHand>;
}

export interface DecisionState {
  hook: PhaseHook;
  phaseIndex: number;
  pending: number[];
}

export interface HandState {
  variantId: string;
  handNo: number;
  sb: number;
  bb: number;
  button: number;
  sbSeat: number;
  bbSeat: number;
  deck: Card[];
  boards: Card[][];
  /** Always sorted by seat ascending; clockwise = increasing seat (wrapping). */
  players: EnginePlayer[];
  /** 0 = preflop, i>0 = variant.streets[i-1]. */
  streetIndex: number;
  phase: 'betting' | 'decision' | 'complete';
  toAct: number | null;
  currentBet: number;
  /** Size of the last full bet/raise on this street (min increment for the next raise). */
  minRaise: number;
  /** Increments on every full bet/raise; used to decide if betting is re-opened to a player. */
  raiseLevel: number;
  decision: DecisionState | null;
  /** Scratch space for variants (e.g. discards, line assignments). Never sent to clients. */
  variantData: Record<string, unknown>;
  /** seat -> uncalled chips returned so far this hand */
  refunds: Record<number, number>;
  result: HandResult | null;
}

export type PlayerAction =
  | { type: 'fold' }
  | { type: 'check' }
  | { type: 'call' }
  | { type: 'bet'; amount: number }
  | { type: 'raise'; amount: number }
  | { type: 'allin' };

export interface LegalActions {
  canFold: boolean;
  canCheck: boolean;
  canCall: boolean;
  callAmount: number;
  canRaise: boolean;
  /** "Raise to" totals for this street. */
  minRaiseTo: number;
  maxRaiseTo: number;
  /** true when no one has bet yet on this street (button should read "Bet"). */
  isBet: boolean;
}

export type EngineEvent =
  | { type: 'handStart'; handNo: number; button: number; sbSeat: number; bbSeat: number }
  | { type: 'blind'; seat: number; amount: number }
  | { type: 'action'; seat: number; action: string; amount: number }
  | { type: 'refund'; seat: number; amount: number }
  | { type: 'street'; street: StreetName; boards: Card[][] }
  | { type: 'decisionStart'; phaseId: string }
  | { type: 'decided'; seat: number; phaseId: string }
  | { type: 'handEnd'; result: HandResult };

export interface Step {
  state: HandState;
  events: EngineEvent[];
}
