export type Suit = 's' | 'h' | 'd' | 'c';
export type Rank = '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'T' | 'J' | 'Q' | 'K' | 'A';
/** A card is a 2-char string: rank + suit, e.g. "As", "Td", "7c". */
export type Card = `${Rank}${Suit}`;

export const RANKS = '23456789TJQKA';
export const SUITS: readonly Suit[] = ['s', 'h', 'd', 'c'];

/** 2..14 (Ace high). */
export function rankValue(card: Card): number {
  return RANKS.indexOf(card[0]) + 2;
}

export function suitOf(card: Card): Suit {
  return card[1] as Suit;
}

export function fullDeck(): Card[] {
  const deck: Card[] = [];
  for (const s of SUITS) for (const r of RANKS) deck.push(`${r}${s}` as Card);
  return deck;
}

export function isCard(value: unknown): value is Card {
  return typeof value === 'string' && value.length === 2 && RANKS.includes(value[0]) && 'shdc'.includes(value[1]);
}
