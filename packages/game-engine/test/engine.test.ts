import { describe, expect, it } from 'vitest';
import {
  act, decide, forceFold, legalActions, nextButtonSeat, registerVariant, seededRng, startHand, timeoutAction, toView,
  holdem, type Card, type GameVariant, type HandState,
} from '../src';
import { play, rigDeck, start, totalChips } from './helpers';

const c = (s: string) => s.split(' ') as Card[];
const stackOf = (s: HandState, seat: number) => s.players.find((p) => p.seat === seat)!.stack;

describe('blinds and action order', () => {
  it('heads-up: button posts SB and acts first preflop, BB acts first postflop', () => {
    let s = start([1000, 1000], { button: 0 });
    expect(s.sbSeat).toBe(0);
    expect(s.bbSeat).toBe(1);
    expect(s.toAct).toBe(0);
    s = play(s, [[0, { type: 'call' }]]);
    expect(s.toAct).toBe(1); // BB option
    s = play(s, [[1, { type: 'check' }]]);
    expect(s.boards[0]).toHaveLength(3);
    expect(s.toAct).toBe(1);
    s = play(s, [[1, { type: 'check' }], [0, { type: 'check' }]]);
    expect(s.boards[0]).toHaveLength(4);
  });

  it('3+ players: SB and BB left of the button, UTG acts first', () => {
    const s = start([1000, 1000, 1000, 1000], { button: 2 });
    expect([s.sbSeat, s.bbSeat, s.toAct]).toEqual([3, 0, 1]);
    expect(s.players.find((p) => p.seat === 3)!.bet).toBe(10);
    expect(s.players.find((p) => p.seat === 0)!.bet).toBe(20);
  });

  it('gives the big blind the option when everyone limps', () => {
    let s = start([1000, 1000, 1000], { button: 0 });
    s = play(s, [[0, { type: 'call' }], [1, { type: 'call' }]]);
    expect(s.toAct).toBe(2);
    const legal = legalActions(s, 2)!;
    expect(legal.canCheck).toBe(true);
    expect(legal.canRaise).toBe(true);
    expect(legal.minRaiseTo).toBe(40);
  });

  it('a short-stacked blind posts all-in', () => {
    const s = start([1000, 5, 1000], { button: 0 });
    const sb = s.players[1];
    expect(sb.bet).toBe(5);
    expect(sb.allIn).toBe(true);
  });

  it('rotates the button clockwise and wraps around', () => {
    expect(nextButtonSeat([0, 2, 5], 2)).toBe(5);
    expect(nextButtonSeat([0, 2, 5], 5)).toBe(0);
    expect(nextButtonSeat([1, 3], -1)).toBe(1);
  });
});

describe('betting rules', () => {
  it('enforces the minimum raise as the size of the last full raise', () => {
    let s = start([1000, 1000, 1000], { button: 0 });
    s = play(s, [[0, { type: 'raise', amount: 60 }]]); // raise of 40
    expect(legalActions(s, 1)!.minRaiseTo).toBe(100);
    expect(() => act(s, 1, { type: 'raise', amount: 90 })).toThrow('bad_amount');
    s = play(s, [[1, { type: 'raise', amount: 200 }]]); // raise of 140
    expect(legalActions(s, 2)!.minRaiseTo).toBe(340);
  });

  it('minimum opening bet postflop is the big blind', () => {
    let s = start([1000, 1000], { button: 0 });
    s = play(s, [[0, { type: 'call' }], [1, { type: 'check' }]]);
    const legal = legalActions(s, 1)!;
    expect(legal.isBet).toBe(true);
    expect(legal.minRaiseTo).toBe(20);
    expect(() => act(s, 1, { type: 'bet', amount: 10 })).toThrow('bad_amount');
    s = play(s, [[1, { type: 'bet', amount: 20 }]]);
    expect(s.players[1].lastAction).toBe('Bet');
  });

  it('rejects illegal actions', () => {
    const s = start([1000, 1000, 1000], { button: 0 });
    expect(() => act(s, 1, { type: 'call' })).toThrow('not_your_turn');
    expect(() => act(s, 0, { type: 'check' })).toThrow('cannot_check');
    expect(() => act(s, 0, { type: 'raise', amount: 5000 })).toThrow('bad_amount');
    expect(() => act(s, 0, { type: 'raise', amount: 60.5 })).toThrow('bad_amount');
  });

  it('a short all-in raise does not re-open betting to players who already acted', () => {
    let s = start([1000, 80, 1000], { button: 0 }); // p1 = SB with 80
    s = play(s, [
      [0, { type: 'raise', amount: 60 }],
      [1, { type: 'allin' }], // to 80: only +20, less than the 40 min raise
    ]);
    expect(s.currentBet).toBe(80);
    expect(legalActions(s, 2)!.canRaise).toBe(true); // BB hasn't acted yet
    s = play(s, [[2, { type: 'call' }]]);
    const legal = legalActions(s, 0)!;
    expect(legal.canRaise).toBe(false);
    expect(legal.callAmount).toBe(20);
  });

  it('a full all-in raise does re-open betting', () => {
    let s = start([1000, 110, 1000], { button: 0 });
    s = play(s, [[0, { type: 'raise', amount: 60 }], [1, { type: 'allin' }], [2, { type: 'call' }]]);
    expect(legalActions(s, 0)!.canRaise).toBe(true);
  });

  it('cannot raise when every opponent is all-in', () => {
    let s = start([1000, 300], { button: 0 });
    s = play(s, [[0, { type: 'raise', amount: 100 }], [1, { type: 'allin' }]]);
    const legal = legalActions(s, 0)!;
    expect(legal.canRaise).toBe(false);
    expect(legal.canCall).toBe(true);
  });

  it('timeout checks when possible, otherwise folds', () => {
    let s = start([1000, 1000, 1000], { button: 0 });
    s = timeoutAction(s, 0).state;
    expect(s.players[0].folded).toBe(true);
    s = play(s, [[1, { type: 'call' }]]);
    s = timeoutAction(s, 2).state;
    expect(s.players[2].folded).toBe(false);
    expect(s.players[2].lastAction).toBe(null); // checked; new street cleared the label
    expect(s.boards[0]).toHaveLength(3);
  });
});

describe('hand endings', () => {
  it('fold to win: no showdown, uncalled bet returned, no cards revealed', () => {
    let s = start([1000, 1000, 1000], { button: 0 });
    s = play(s, [[0, { type: 'raise', amount: 60 }], [1, { type: 'fold' }], [2, { type: 'fold' }]]);
    expect(s.phase).toBe('complete');
    expect(s.result!.endedBy).toBe('fold');
    expect(s.result!.refunds).toEqual({ 0: 40 });
    expect(s.result!.payouts).toEqual({ 0: 50 });
    expect(s.result!.shown).toEqual({});
    expect([stackOf(s, 0), stackOf(s, 1), stackOf(s, 2)]).toEqual([1030, 990, 980]);
    const view = toView(s, 1);
    expect(view.players[0].cards).toEqual([null, null]);
  });

  it('folding out of turn (leaving) works and can end the hand', () => {
    let s = start([1000, 1000, 1000], { button: 0 });
    s = forceFold(s, 2).state;
    expect(s.toAct).toBe(0);
    s = play(s, [[0, { type: 'fold' }]]);
    expect(s.phase).toBe('complete');
    expect(s.result!.payouts).toEqual({ 1: 30 });
  });

  it('runs out the board when players are all-in', () => {
    let s = start([500, 500], { button: 0 });
    s = play(s, [[0, { type: 'allin' }], [1, { type: 'call' }]]);
    expect(s.phase).toBe('complete');
    expect(s.boards[0]).toHaveLength(5);
    expect(s.result!.endedBy).toBe('showdown');
    expect(stackOf(s, 0) + stackOf(s, 1)).toBe(1000);
  });

  it('shows the winning 5 cards and hand name at showdown', () => {
    const deck = rigDeck([0, 1], 0, { 0: c('Ah Kh'), 1: c('2c 7d') }, c('Qh Jh Th 3s 4d'));
    let s = start([1000, 1000], { button: 0, deck });
    s = play(s, [[0, { type: 'call' }], [1, { type: 'check' }]]);
    for (let i = 0; i < 3; i++) s = play(s, [[1, { type: 'check' }], [0, { type: 'check' }]]);
    expect(s.result!.pots[0].winners).toEqual([0]);
    expect(s.result!.pots[0].handName).toBe('Royal Flush');
    expect(s.result!.shown[0].hands[0].cards.sort()).toEqual(c('Ah Kh Qh Jh Th').sort());
    expect(stackOf(s, 0)).toBe(1020);
  });
});

describe('side pots', () => {
  it('awards main and side pots to the right players', () => {
    // p0 best, p1 second, p2 worst; all-in for 100 / 300 / 500.
    const deck = rigDeck([0, 1, 2], 0, { 0: c('As Ad'), 1: c('Ks Kd'), 2: c('Qs Qd') }, c('2c 7h 9d Jc 3s'));
    let s = start([100, 300, 500], { button: 0, deck });
    s = play(s, [[0, { type: 'allin' }], [1, { type: 'allin' }], [2, { type: 'allin' }]]);
    expect(s.phase).toBe('complete');
    expect(s.result!.pots.map((p) => [p.amount, p.winners])).toEqual([[300, [0]], [400, [1]]]);
    expect([stackOf(s, 0), stackOf(s, 1), stackOf(s, 2)]).toEqual([300, 400, 200]);
  });

  it('a short stack can win only the main pot while the side pot goes elsewhere', () => {
    const deck = rigDeck([0, 1, 2], 0, { 0: c('As Ad'), 1: c('2s 3d'), 2: c('Ks Kd') }, c('2c 7h 9d Jc 4s'));
    let s = start([50, 1000, 1000], { button: 0, deck });
    s = play(s, [[0, { type: 'allin' }], [1, { type: 'call' }], [2, { type: 'raise', amount: 200 }], [1, { type: 'call' }]]);
    for (let i = 0; i < 3; i++) s = play(s, [[1, { type: 'check' }], [2, { type: 'check' }]]);
    expect(s.result!.pots.map((p) => [p.amount, p.winners])).toEqual([[150, [0]], [300, [2]]]);
    expect(stackOf(s, 0)).toBe(150);
    expect(stackOf(s, 2)).toBe(1100);
  });
});

describe('odd chip', () => {
  it('goes to the first winner left of the button', () => {
    // Everyone plays the board (royal flush). Pot = 25 (dead SB of 5).
    const deck = rigDeck([0, 1, 2], 0, { 0: c('2c 3d'), 1: c('4c 5d'), 2: c('2d 3c') }, c('As Ks Qs Js Ts'));
    let s = start([1000, 1000, 1000], { button: 0, sb: 5, bb: 10, deck });
    s = play(s, [[0, { type: 'call' }], [1, { type: 'fold' }], [2, { type: 'check' }]]);
    for (let i = 0; i < 3; i++) s = play(s, [[2, { type: 'check' }], [0, { type: 'check' }]]);
    expect(s.result!.pots[0].amount).toBe(25);
    expect(s.result!.pots[0].shares).toEqual({ 2: 13, 0: 12 });
  });
});

describe('view redaction', () => {
  it('never exposes the deck or other players\' hole cards', () => {
    const s = start([1000, 1000, 1000], { button: 0 });
    const view = toView(s, 0);
    const json = JSON.stringify(view);
    for (const p of s.players.slice(1)) for (const card of p.hole) expect(json).not.toContain(`"${card}"`);
    for (const card of s.deck) expect(json).not.toContain(`"${card}"`);
    expect(view.players[0].cards).toEqual(s.players[0].hole);
    expect(view.legal).not.toBeNull();
    expect(toView(s, 1).legal).toBeNull();
    expect(toView(s, null).players.every((p) => p.cards.every((x) => x === null))).toBe(true);
  });
});

describe('fuzz: random legal play conserves chips', () => {
  it('plays 400 random hands without errors', () => {
    const rng = seededRng(42);
    for (let hand = 0; hand < 400; hand++) {
      const n = 2 + rng(5);
      const stacks = Array.from({ length: n }, () => 1 + rng(2000));
      const before = stacks.reduce((a, b) => a + b, 0);
      let s = startHand({
        variantId: 'holdem', handNo: hand, sb: 10, bb: 20, button: rng(n),
        players: stacks.map((stack, seat) => ({ seat, id: `p${seat}`, stack })), rng,
      }).state;
      let guard = 0;
      while (s.phase !== 'complete') {
        expect(totalChips(s)).toBe(before);
        if (rng(25) === 0) {
          s = forceFold(s, rng(n)).state; // someone leaves the table
          continue;
        }
        const seat = s.toAct!;
        const legal = legalActions(s, seat)!;
        const r = rng(10);
        if (r === 0) s = act(s, seat, { type: 'fold' }).state;
        else if (r < 3 && legal.canRaise) {
          const amt = legal.minRaiseTo + rng(legal.maxRaiseTo - legal.minRaiseTo + 1);
          s = act(s, seat, { type: 'raise', amount: amt }).state;
        } else if (r === 3) s = act(s, seat, { type: 'allin' }).state;
        else s = act(s, seat, legal.canCheck ? { type: 'check' } : { type: 'call' }).state;
        if (++guard > 500) throw new Error('hand did not finish');
      }
      expect(totalChips(s)).toBe(before);
      expect(s.players.every((p) => p.stack >= 0)).toBe(true);
    }
  });
});

describe('GameVariant hooks', () => {
  it('runs decision phases between streets without touching the core (Pineapple-style discard)', () => {
    const discard = {
      id: 'discard',
      timeoutMs: 15000,
      validate: (h: HandState, seat: number, payload: unknown) =>
        h.players.find((p) => p.seat === seat)!.hole.includes(payload as Card) ? null : 'bad_card',
      apply: (h: HandState, seat: number, payload: unknown) => {
        const p = h.players.find((x) => x.seat === seat)!;
        p.hole = p.hole.filter((x) => x !== payload);
      },
      autoResolve: (h: HandState, seat: number) => h.players.find((p) => p.seat === seat)!.hole[0],
    };
    const testVariant: GameVariant = {
      ...holdem,
      id: 'test-discard',
      holeCards: 3,
      phasesAt: (hook) => (hook === 'afterBetting:flop' ? [discard] : []),
      evaluate: (hole, boards) => holdem.evaluate(hole.slice(0, 2), boards),
    };
    registerVariant(testVariant);

    let s = start([1000, 1000], { variantId: 'test-discard' });
    expect(s.players[0].hole).toHaveLength(3);
    s = play(s, [[0, { type: 'call' }], [1, { type: 'check' }], [1, { type: 'check' }], [0, { type: 'check' }]]);
    expect(s.phase).toBe('decision');
    expect(s.boards[0]).toHaveLength(3);
    expect(() => decide(s, 0, 'Xx')).toThrow('bad_card');
    s = decide(s, 0, s.players[0].hole[1]).state;
    expect(s.phase).toBe('decision');
    s = timeoutAction(s, 1).state;
    expect(s.phase).toBe('betting');
    expect(s.boards[0]).toHaveLength(4);
    expect(s.players.every((p) => p.hole.length === 2)).toBe(true);
  });
});
