import type { Card } from '../cards';
import type { EvaluatedHand } from '../evaluator';
import type { HandState, PhaseHook, StreetName } from '../state';

export interface StreetDef {
  name: StreetName;
  /** Cards dealt to EACH board on this street. */
  cardsPerBoard: number;
}

/**
 * A simultaneous, non-betting decision every live player must make
 * (e.g. Pineapple discard, 3 Lines card assignment).
 */
export interface DecisionPhase<P = unknown> {
  id: string;
  timeoutMs: number;
  /** Return an error code, or null if valid. */
  validate(hand: Readonly<HandState>, seat: number, payload: unknown): string | null;
  /** Mutates `hand` (the engine passes a private clone). */
  apply(hand: HandState, seat: number, payload: P): void;
  /** Payload to use when the player times out. */
  autoResolve(hand: Readonly<HandState>, seat: number): P;
}

export interface Contender {
  seat: number;
  /** One result per board, as returned by `evaluate`. */
  hands: EvaluatedHand[];
}

export interface PotAward {
  /** seat -> chips (must sum to the pot amount). */
  shares: Map<number, number>;
  winners: number[];
  handName: string | null;
  lineWinners?: number[][];
  points?: Record<number, number>;
}

export interface GameVariant {
  id: string;
  name: string;
  holeCards: number;
  boards: number;
  minPlayers: number;
  maxPlayers: number;
  betting: 'no-limit' | 'pot-limit';
  /** Burn a card before each street on each board (default true). */
  burn?: boolean;
  streets: StreetDef[];
  /** Decision phases to run at a hook point, in order. Empty = none. */
  phasesAt(hook: PhaseHook): DecisionPhase[];
  /** Evaluate a player's hand: one result per board. */
  evaluate(hole: Card[], boards: Card[][]): EvaluatedHand[];
  /** Split one pot (main or side) among its eligible contenders. */
  awardPot(amount: number, contenders: Contender[], oddChipOrder: number[]): PotAward;
}

export const STANDARD_STREETS: StreetDef[] = [
  { name: 'flop', cardsPerBoard: 3 },
  { name: 'turn', cardsPerBoard: 1 },
  { name: 'river', cardsPerBoard: 1 },
];
