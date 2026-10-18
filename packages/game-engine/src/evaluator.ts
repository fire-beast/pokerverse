import { rankValue, suitOf, type Card } from './cards';

export const CATEGORY_NAMES = [
  'High Card',
  'Pair',
  'Two Pair',
  'Three of a Kind',
  'Straight',
  'Flush',
  'Full House',
  'Four of a Kind',
  'Straight Flush',
] as const;

export interface EvaluatedHand {
  /** Higher is better; comparable across any two 5-card hands. */
  score: number;
  /** 0 (High Card) .. 8 (Straight Flush). */
  category: number;
  /** Human readable, e.g. "Full House, Kings over Tens". */
  name: string;
  /** The 5 cards forming the hand. */
  cards: Card[];
}

const RANK_NAMES: Record<number, string> = {
  2: 'Two', 3: 'Three', 4: 'Four', 5: 'Five', 6: 'Six', 7: 'Seven', 8: 'Eight',
  9: 'Nine', 10: 'Ten', 11: 'Jack', 12: 'Queen', 13: 'King', 14: 'Ace',
};
const plural = (r: number) => (r === 6 ? 'Sixes' : `${RANK_NAMES[r]}s`);

function describe(category: number, t: number[]): string {
  switch (category) {
    case 8: return t[0] === 14 ? 'Royal Flush' : `Straight Flush, ${RANK_NAMES[t[0]]} high`;
    case 7: return `Four of a Kind, ${plural(t[0])}`;
    case 6: return `Full House, ${plural(t[0])} over ${plural(t[1])}`;
    case 5: return `Flush, ${RANK_NAMES[t[0]]} high`;
    case 4: return `Straight, ${RANK_NAMES[t[0]]} high`;
    case 3: return `Three of a Kind, ${plural(t[0])}`;
    case 2: return `Two Pair, ${plural(t[0])} and ${plural(t[1])}`;
    case 1: return `Pair of ${plural(t[0])}`;
    default: return `High Card, ${RANK_NAMES[t[0]]}`;
  }
}

/** Evaluates exactly 5 cards. */
export function evaluate5(cards: Card[]): EvaluatedHand {
  if (cards.length !== 5) throw new Error('evaluate5 needs exactly 5 cards');
  const values = cards.map(rankValue).sort((a, b) => b - a);
  const flush = cards.every((c) => suitOf(c) === suitOf(cards[0]));

  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  // groups sorted by count desc, then rank desc
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);

  let straightHigh = 0;
  if (counts.size === 5) {
    if (values[0] - values[4] === 4) straightHigh = values[0];
    else if (values[0] === 14 && values[1] === 5) straightHigh = 5; // wheel A-2-3-4-5
  }

  let category: number;
  let tiebreak: number[];
  if (straightHigh && flush) { category = 8; tiebreak = [straightHigh]; }
  else if (groups[0][1] === 4) { category = 7; tiebreak = [groups[0][0], groups[1][0]]; }
  else if (groups[0][1] === 3 && groups[1][1] === 2) { category = 6; tiebreak = [groups[0][0], groups[1][0]]; }
  else if (flush) { category = 5; tiebreak = values; }
  else if (straightHigh) { category = 4; tiebreak = [straightHigh]; }
  else if (groups[0][1] === 3) { category = 3; tiebreak = groups.map((g) => g[0]); }
  else if (groups[0][1] === 2 && groups[1][1] === 2) { category = 2; tiebreak = groups.map((g) => g[0]); }
  else if (groups[0][1] === 2) { category = 1; tiebreak = groups.map((g) => g[0]); }
  else { category = 0; tiebreak = values; }

  let score = category;
  for (let i = 0; i < 5; i++) score = score * 16 + (tiebreak[i] ?? 0);
  return { score, category, name: describe(category, tiebreak), cards: sortForDisplay(cards, category, straightHigh) };
}

/** Orders the 5 cards so the "important" ones come first (e.g. trips before kickers). */
function sortForDisplay(cards: Card[], category: number, straightHigh: number): Card[] {
  if ((category === 4 || category === 8) && straightHigh === 5) {
    return [...cards].sort((a, b) => (rankValue(b) % 14) - (rankValue(a) % 14));
  }
  const count = (c: Card) => cards.filter((x) => rankValue(x) === rankValue(c)).length;
  return [...cards].sort((a, b) => count(b) - count(a) || rankValue(b) - rankValue(a));
}

function* combinations<T>(items: T[], k: number, start = 0, acc: T[] = []): Generator<T[]> {
  if (acc.length === k) { yield acc.slice(); return; }
  for (let i = start; i <= items.length - (k - acc.length); i++) {
    acc.push(items[i]);
    yield* combinations(items, k, i + 1, acc);
    acc.pop();
  }
}

/** Best 5-card hand from any 5..7 cards (Hold'em style). */
export function bestHand(cards: Card[]): EvaluatedHand {
  if (cards.length < 5) throw new Error('need at least 5 cards');
  let best: EvaluatedHand | null = null;
  for (const combo of combinations(cards, 5)) {
    const h = evaluate5(combo);
    if (!best || h.score > best.score) best = h;
  }
  return best!;
}

/**
 * Best hand using exactly `fromHole` hole cards and exactly `fromBoard` board cards.
 * Omaha = (hole, board, 2, 3). Ready for future variants.
 */
export function bestHandExactly(hole: Card[], board: Card[], fromHole: number, fromBoard: number): EvaluatedHand {
  let best: EvaluatedHand | null = null;
  for (const h of combinations(hole, fromHole)) {
    for (const b of combinations(board, fromBoard)) {
      const e = evaluate5([...h, ...b]);
      if (!best || e.score > best.score) best = e;
    }
  }
  if (!best) throw new Error('not enough cards');
  return best;
}
