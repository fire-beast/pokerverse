import { bestHand } from '../evaluator';
import { splitEvenly } from '../pots';
import { STANDARD_STREETS, type Contender, type GameVariant, type PotAward } from './types';

/** Single-board award: best score on board 0 wins, ties split. Reusable by Omaha/Pineapple. */
export function awardSingleBoard(amount: number, contenders: Contender[], oddChipOrder: number[]): PotAward {
  if (contenders.length === 0) return { shares: new Map(), winners: [], handName: null };
  const top = Math.max(...contenders.map((c) => c.hands[0].score));
  const winners = contenders.filter((c) => c.hands[0].score === top).map((c) => c.seat);
  const handName = contenders.find((c) => c.hands[0].score === top)!.hands[0].name;
  return { shares: splitEvenly(amount, winners, oddChipOrder), winners, handName };
}

export const holdem: GameVariant = {
  id: 'holdem',
  name: "Texas Hold'em",
  holeCards: 2,
  boards: 1,
  minPlayers: 2,
  maxPlayers: 10,
  betting: 'no-limit',
  streets: STANDARD_STREETS,
  phasesAt: () => [],
  evaluate: (hole, boards) => [bestHand([...hole, ...boards[0]])],
  awardPot: awardSingleBoard,
};
