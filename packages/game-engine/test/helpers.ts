import { fullDeck, startHand, type Card, type HandState, type PlayerAction, act } from '../src';

/**
 * Builds a deck so seats receive the given hole cards and the board comes out as given.
 * Deal order: one card at a time, clockwise starting left of the button. Burns come from the rest.
 */
export function rigDeck(seats: number[], button: number, holes: Record<number, Card[]>, board: Card[]): Card[] {
  const sorted = [...seats].sort((a, b) => a - b);
  const order = [...sorted.filter((s) => s > button), ...sorted.filter((s) => s <= button)];
  const used = new Set<Card>([...Object.values(holes).flat(), ...board]);
  const rest = fullDeck().filter((c) => !used.has(c));
  const deck: Card[] = [];
  const holeCount = Object.values(holes)[0].length;
  for (let r = 0; r < holeCount; r++) for (const s of order) deck.push(holes[s][r]);
  const burn = () => deck.push(rest.shift()!);
  burn(); deck.push(board[0], board[1], board[2]);
  burn(); deck.push(board[3]);
  burn(); deck.push(board[4]);
  deck.push(...rest);
  return deck;
}

export function start(stacks: number[], opts: { button?: number; sb?: number; bb?: number; deck?: Card[]; variantId?: string } = {}) {
  const players = stacks.map((stack, seat) => ({ seat, id: `p${seat}`, stack }));
  return startHand({
    variantId: opts.variantId ?? 'holdem',
    handNo: 1,
    sb: opts.sb ?? 10,
    bb: opts.bb ?? 20,
    button: opts.button ?? 0,
    players,
    deck: opts.deck,
  }).state;
}

/** Applies a list of [seat, action] pairs, asserting each is the actor in turn. */
export function play(s: HandState, moves: [number, PlayerAction][]): HandState {
  for (const [seat, a] of moves) {
    if (s.toAct !== seat) throw new Error(`expected seat ${s.toAct} to act, got ${seat}`);
    s = act(s, seat, a).state;
  }
  return s;
}

/** Chips in play: stacks plus chips committed (committed chips are paid out on completion). */
export const totalChips = (s: HandState) =>
  s.players.reduce((a, p) => a + p.stack + (s.phase === 'complete' ? 0 : p.total), 0);
