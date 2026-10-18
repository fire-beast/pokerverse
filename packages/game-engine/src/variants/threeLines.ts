import { isCard, rankValue, suitOf, type Card } from '../cards';
import { bestHand } from '../evaluator';
import { splitEvenly } from '../pots';
import type { HandState } from '../state';
import { STANDARD_STREETS, type DecisionPhase, type GameVariant, type PotAward } from './types';

export const LINES = 3;
/** Line points are counted in 60ths so 2- to 6-way ties split exactly. */
const UNIT = 60;

/** Rough preflop strength of a 2-card line, for the timeout auto-arrangement. */
function pairStrength(a: Card, b: Card): number {
  const [hi, lo] = [rankValue(a), rankValue(b)].sort((x, y) => y - x);
  if (hi === lo) return 100 + hi * 4;
  const gap = hi - lo;
  return hi * 2 + lo + (suitOf(a) === suitOf(b) ? 6 : 0) + (gap === 1 ? 4 : gap === 2 ? 2 : 0);
}

/** All ways to split 6 cards into 3 unordered pairs (15 of them). */
function* splits(cards: Card[]): Generator<[Card, Card][]> {
  if (cards.length === 0) {
    yield [];
    return;
  }
  const [first, ...rest] = cards;
  for (let i = 0; i < rest.length; i++) {
    const others = rest.filter((_, j) => j !== i);
    for (const tail of splits(others)) yield [[first, rest[i]], ...tail];
  }
}

/** Timeout choice: the split with the highest total strength, strongest line first. */
export function suggestLines(hole: Card[]): Card[] {
  let best: [Card, Card][] = [];
  let bestScore = -1;
  for (const split of splits(hole)) {
    const score = split.reduce((a, [x, y]) => a + pairStrength(x, y), 0);
    if (score > bestScore) [bestScore, best] = [score, split];
  }
  return best.sort((p, q) => pairStrength(q[0], q[1]) - pairStrength(p[0], p[1])).flat();
}

const holeOf = (h: Readonly<HandState>, seat: number) => h.players.find((p) => p.seat === seat)!.hole;

/** Payload: the player's 6 cards in line order (cards 0-1 = line 1, 2-3 = line 2, 4-5 = line 3). */
const arrange: DecisionPhase<Card[]> = {
  id: 'arrange',
  timeoutMs: 30_000,
  validate: (h, seat, payload) => {
    const hole = holeOf(h, seat);
    if (!Array.isArray(payload) || payload.length !== hole.length || !payload.every(isCard)) return 'bad_arrangement';
    if (new Set(payload).size !== hole.length || !payload.every((c) => hole.includes(c))) return 'bad_arrangement';
    return null;
  },
  apply: (h, seat, cards) => {
    h.players.find((p) => p.seat === seat)!.hole = [...cards];
  },
  autoResolve: (h, seat) => suggestLines(holeOf(h, seat)),
};

function formatPoints(units: number): string {
  const whole = Math.floor(units / UNIT);
  const frac = { 0: '', 30: '½', 20: '⅓', 40: '⅔', 15: '¼', 45: '¾' }[units % UNIT] ?? `.${Math.round(((units % UNIT) / UNIT) * 10)}`;
  return whole === 0 && frac ? frac : `${whole}${frac}`;
}

/** Each line is won by its best hand (ties share the point); most lines takes the pot, equal lines split it. */
export function awardLines(amount: number, contenders: { seat: number; hands: { score: number }[] }[], oddChipOrder: number[]): PotAward {
  if (contenders.length === 0) return { shares: new Map(), winners: [], handName: null };
  const units = new Map(contenders.map((c) => [c.seat, 0]));
  const lineWinners: number[][] = [];
  for (let line = 0; line < LINES; line++) {
    const top = Math.max(...contenders.map((c) => c.hands[line].score));
    const winners = contenders.filter((c) => c.hands[line].score === top).map((c) => c.seat);
    for (const w of winners) units.set(w, units.get(w)! + UNIT / winners.length);
    lineWinners.push(winners);
  }
  const most = Math.max(...units.values());
  const winners = contenders.filter((c) => units.get(c.seat) === most).map((c) => c.seat);
  return {
    shares: splitEvenly(amount, winners, oddChipOrder),
    winners,
    handName: winners.length > 1 ? `${formatPoints(most)} lines each` : `${formatPoints(most)} of ${LINES} lines`,
    lineWinners,
    points: Object.fromEntries([...units].map(([seat, u]) => [seat, u / UNIT])),
  };
}

/**
 * 3 Lines: 6 hole cards, split into 3 two-card lines before the flop. Three boards
 * run (3 flops, 3 turns, 3 rivers; no burns so 6 players fit in one deck). Line N
 * plays as Hold'em on board N. Win the most lines to take the pot.
 */
export const threeLines: GameVariant = {
  id: 'three-lines',
  name: '3 Lines',
  holeCards: 6,
  boards: LINES,
  minPlayers: 2,
  maxPlayers: 6,
  betting: 'no-limit',
  burn: false,
  streets: STANDARD_STREETS,
  phasesAt: (hook) => (hook === 'afterDeal' ? [arrange] : []),
  evaluate: (hole, boards) => boards.map((b, i) => bestHand([hole[i * 2], hole[i * 2 + 1], ...b])),
  awardPot: awardLines,
};
