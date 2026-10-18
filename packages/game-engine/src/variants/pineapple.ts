import { isCard, rankValue, type Card } from '../cards';
import { bestHand } from '../evaluator';
import type { HandState, StreetName } from '../state';
import { awardSingleBoard } from './holdem';
import { STANDARD_STREETS, type DecisionPhase, type GameVariant } from './types';

const holeOf = (h: Readonly<HandState>, seat: number) => h.players.find((p) => p.seat === seat)!.hole;

function* pairs(cards: Card[]): Generator<[Card, Card]> {
  for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) yield [cards[i], cards[j]];
}

/**
 * Timeout choice: keep the two hole cards that make the best Hold'em hand with
 * the board, and throw away the lowest card that isn't part of that pair.
 */
export function suggestDiscard(hole: Card[], board: Card[]): Card {
  let keep: [Card, Card] = [hole[0], hole[1]];
  let best = -1;
  for (const pair of pairs(hole)) {
    const score = bestHand([...pair, ...board]).score;
    if (score > best) [best, keep] = [score, pair];
  }
  return hole.filter((c) => !keep.includes(c)).sort((a, b) => rankValue(a) - rankValue(b))[0];
}

function discardPhase(street: StreetName): DecisionPhase<Card> {
  return {
    id: `discard:${street}`,
    timeoutMs: 15_000,
    validate: (h, seat, payload) => (isCard(payload) && holeOf(h, seat).includes(payload) ? null : 'bad_card'),
    apply: (h, seat, card) => {
      const p = h.players.find((x) => x.seat === seat)!;
      p.hole = p.hole.filter((c) => c !== card);
    },
    autoResolve: (h, seat) => suggestDiscard(holeOf(h, seat), h.boards[0]),
  };
}

const PHASES = {
  'dealt:flop': [discardPhase('flop')],
  'dealt:turn': [discardPhase('turn')],
  'dealt:river': [discardPhase('river')],
} as Record<string, DecisionPhase[]>;

/**
 * Pineapple (5-card start): dealt 5 hole cards, discard one right after the flop,
 * the turn and the river are dealt (before that street's betting), then it plays
 * as Texas Hold'em with the last 2.
 */
export const pineapple: GameVariant = {
  id: 'pineapple',
  name: 'Pineapple',
  holeCards: 5,
  boards: 1,
  minPlayers: 2,
  maxPlayers: 8,
  betting: 'no-limit',
  streets: STANDARD_STREETS,
  phasesAt: (hook) => PHASES[hook] ?? [],
  // Mid-hand (more than 2 cards left) this is the best hand the player could still keep.
  evaluate: (hole, boards) => {
    if (hole.length <= 2) return [bestHand([...hole, ...boards[0]])];
    let best = bestHand([hole[0], hole[1], ...boards[0]]);
    for (const pair of pairs(hole)) {
      const h = bestHand([...pair, ...boards[0]]);
      if (h.score > best.score) best = h;
    }
    return [best];
  },
  awardPot: awardSingleBoard,
};
