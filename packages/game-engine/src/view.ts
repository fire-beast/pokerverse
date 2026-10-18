import type { Card } from './cards';
import { currentDecisionPhase, currentStreet, getVariant, legalActions } from './engine';
import type { HandState, LegalActions, Street } from './state';

export interface PlayerView {
  seat: number;
  id: string;
  stack: number;
  bet: number;
  folded: boolean;
  allIn: boolean;
  lastAction: string | null;
  /** Own cards / shown cards as Card; hidden cards as null; [] when folded. */
  cards: (Card | null)[];
}

export interface HandResultView {
  endedBy: 'fold' | 'showdown';
  pots: {
    amount: number;
    winners: number[];
    handName: string | null;
    lineWinners?: number[][];
    points?: Record<number, number>;
  }[];
  payouts: Record<number, number>;
  shown: Record<number, { cards: Card[]; hands: { name: string; cards: Card[] }[] }>;
}

export interface HandView {
  variantId: string;
  handNo: number;
  street: Street | 'showdown';
  phase: HandState['phase'];
  boards: Card[][];
  /** Chips already collected in the middle (excludes current-street bets). */
  pot: number;
  button: number;
  sbSeat: number;
  bbSeat: number;
  toAct: number | null;
  currentBet: number;
  bb: number;
  players: PlayerView[];
  decisionPending: number[] | null;
  /** Id of the running decision phase, e.g. "discard:flop" or "arrange". */
  decisionId: string | null;
  result: HandResultView | null;
  /** Only for the viewer, only when it's their turn. */
  legal: LegalActions | null;
  /** Viewer's current made hand per board (hand-strength helper), once a board has 3+ cards. */
  myHands: string[] | null;
}

/**
 * Builds the view of a hand for one viewer. Never includes the deck, other
 * players' hidden hole cards, or folded hands.
 */
export function toView(s: HandState, viewerSeat: number | null): HandView {
  const variant = getVariant(s.variantId);
  const shown = s.result?.shown ?? {};
  const players: PlayerView[] = s.players.map((p) => ({
    seat: p.seat,
    id: p.id,
    stack: p.stack,
    bet: p.bet,
    folded: p.folded,
    allIn: p.allIn,
    lastAction: p.lastAction,
    cards:
      p.seat === viewerSeat ? [...p.hole]
      : shown[p.seat] ? [...shown[p.seat].cards]
      : p.folded ? []
      : p.hole.map(() => null),
  }));

  const me = viewerSeat === null ? undefined : s.players.find((p) => p.seat === viewerSeat);
  let myHands: string[] | null = null;
  if (me && !me.folded && s.boards.every((b) => b.length >= 3)) {
    try {
      myHands = variant.evaluate(me.hole, s.boards).map((h) => h.name);
    } catch {
      myHands = null;
    }
  }

  return {
    variantId: s.variantId,
    handNo: s.handNo,
    street: s.result?.endedBy === 'showdown' ? 'showdown' : currentStreet(s),
    phase: s.phase,
    boards: s.boards.map((b) => [...b]),
    pot: s.players.reduce((a, p) => a + p.total - p.bet, 0),
    button: s.button,
    sbSeat: s.sbSeat,
    bbSeat: s.bbSeat,
    toAct: s.toAct,
    currentBet: s.currentBet,
    bb: s.bb,
    players,
    decisionPending: s.decision ? [...s.decision.pending] : null,
    decisionId: currentDecisionPhase(s)?.id ?? null,
    result: s.result && {
      endedBy: s.result.endedBy,
      pots: s.result.pots.map((p) => ({
        amount: p.amount, winners: p.winners, handName: p.handName,
        ...(p.lineWinners && { lineWinners: p.lineWinners, points: p.points }),
      })),
      payouts: { ...s.result.payouts },
      shown: Object.fromEntries(
        Object.entries(s.result.shown).map(([seat, sh]) => [
          seat,
          { cards: sh.cards, hands: sh.hands.map((h) => ({ name: h.name, cards: h.cards })) },
        ]),
      ),
    },
    legal: viewerSeat === null ? null : legalActions(s, viewerSeat),
    myHands,
  };
}
