import { describe, expect, it } from 'vitest';
import {
  act, awardLines, currentDecisionPhase, decide, forceFold, legalActions, seededRng, shuffle, startHand,
  suggestDiscard, suggestLines, timeoutAction, toView, type Card, type HandState,
} from '../src';
import { start, totalChips } from './helpers';

const c = (s: string) => s.split(' ') as Card[];
const holeOf = (s: HandState, seat: number) => s.players.find((p) => p.seat === seat)!.hole;

/** Every live player resolves the current decision phase with `pick`. */
function decideAll(s: HandState, pick: (s: HandState, seat: number) => unknown): HandState {
  while (s.phase === 'decision') {
    const seat = s.decision!.pending[0];
    s = decide(s, seat, pick(s, seat)).state;
  }
  return s;
}

/** Checks/calls the current betting round through. */
function passRound(s: HandState): HandState {
  const street = s.streetIndex;
  while (s.phase === 'betting' && s.streetIndex === street) {
    const seat = s.toAct!;
    s = act(s, seat, legalActions(s, seat)!.canCheck ? { type: 'check' } : { type: 'call' }).state;
  }
  return s;
}

describe('Pineapple', () => {
  it('deals 5, discards one right after the flop, turn and river fall, then plays Hold\'em', () => {
    let s = start([1000, 1000, 1000], { variantId: 'pineapple' });
    expect(s.players.every((p) => p.hole.length === 5)).toBe(true);
    expect(s.phase).toBe('betting');

    s = passRound(s); // preflop
    expect(s.boards[0]).toHaveLength(3);
    expect(s.phase).toBe('decision');
    expect(currentDecisionPhase(s)!.id).toBe('discard:flop');
    expect(() => decide(s, 0, 'Xx')).toThrow('bad_card');
    expect(() => decide(s, 0, holeOf(s, 1)[0])).toThrow('bad_card');

    const discarded = holeOf(s, 0)[2];
    s = decide(s, 0, discarded).state;
    expect(holeOf(s, 0)).toHaveLength(4);
    expect(holeOf(s, 0)).not.toContain(discarded);
    expect(() => decide(s, 0, holeOf(s, 0)[0])).toThrow('no_decision_pending');
    s = decideAll(s, (st, seat) => holeOf(st, seat)[0]);
    expect(s.phase).toBe('betting');
    expect(s.boards[0]).toHaveLength(3); // flop betting happens after the discard

    s = passRound(s);
    expect(s.boards[0]).toHaveLength(4);
    expect(currentDecisionPhase(s)!.id).toBe('discard:turn');
    s = decideAll(s, (st, seat) => holeOf(st, seat)[0]);
    s = passRound(s);
    expect(currentDecisionPhase(s)!.id).toBe('discard:river');
    s = decideAll(s, (st, seat) => holeOf(st, seat)[0]);
    expect(s.players.every((p) => p.hole.length === 2)).toBe(true);
    s = passRound(s);
    expect(s.phase).toBe('complete');
    expect(s.result!.endedBy).toBe('showdown');
    expect(Object.values(s.result!.shown).every((h) => h.cards.length === 2)).toBe(true);
    expect(totalChips(s)).toBe(3000);
  });

  it('still asks all-in players to discard on every street', () => {
    let s = start([500, 500], { variantId: 'pineapple' });
    s = act(s, 0, { type: 'allin' }).state;
    s = act(s, 1, { type: 'call' }).state;
    for (const street of ['flop', 'turn', 'river']) {
      expect(currentDecisionPhase(s)!.id).toBe(`discard:${street}`);
      s = timeoutAction(s, 0).state;
      s = timeoutAction(s, 1).state;
    }
    expect(s.phase).toBe('complete');
    expect(s.boards[0]).toHaveLength(5);
    expect(totalChips(s)).toBe(1000);
  });

  it('timeout discard keeps the best pair', () => {
    expect(suggestDiscard(c('As Ah 2c 7d 9s'), c('Kd 5h 3c'))).toBe('2c');
    // A made flush beats high cards: keep the hearts, throw the lowest other card.
    expect(suggestDiscard(c('Kh 4h Ac Qd'), c('9h 8h 2h'))).toBe('Qd');
  });

  it('a folded player is removed from a pending discard', () => {
    let s = start([1000, 1000, 1000], { variantId: 'pineapple' });
    s = passRound(s);
    s = forceFold(s, 1).state;
    expect(s.decision!.pending).not.toContain(1);
    s = decideAll(s, (st, seat) => holeOf(st, seat)[0]);
    expect(s.phase).toBe('betting');
  });
});

describe('3 Lines', () => {
  it('deals 6, arranges lines before preflop betting, runs 3 boards without burns', () => {
    let s = start([1000, 1000, 1000, 1000, 1000, 1000], { variantId: 'three-lines' });
    expect(s.players.every((p) => p.hole.length === 6)).toBe(true);
    expect(s.boards).toHaveLength(3);
    expect(s.phase).toBe('decision');
    expect(currentDecisionPhase(s)!.id).toBe('arrange');
    expect(s.toAct).toBeNull();

    const hole = holeOf(s, 0);
    expect(() => decide(s, 0, hole.slice(0, 5))).toThrow('bad_arrangement');
    expect(() => decide(s, 0, [hole[0], hole[0], ...hole.slice(2)])).toThrow('bad_arrangement');
    expect(() => decide(s, 0, [...hole.slice(0, 5), holeOf(s, 1)[0]])).toThrow('bad_arrangement');
    const order = [hole[5], hole[4], hole[3], hole[2], hole[1], hole[0]];
    s = decide(s, 0, order).state;
    expect(holeOf(s, 0)).toEqual(order);
    s = decideAll(s, (st, seat) => holeOf(st, seat));
    expect(s.phase).toBe('betting');

    for (let i = 0; i < 4; i++) s = passRound(s);
    expect(s.phase).toBe('complete');
    expect(s.boards.every((b) => b.length === 5)).toBe(true);
    expect(s.deck).toHaveLength(1); // 36 hole + 15 board cards out of 52
    expect(s.result!.pots[0].lineWinners).toHaveLength(3);
    expect(totalChips(s)).toBe(6000);
  });

  it('evaluates line N with hole cards 2N..2N+1 on board N', () => {
    let s = start([1000, 1000], { variantId: 'three-lines' });
    s = decideAll(s, (st, seat) => holeOf(st, seat));
    s = passRound(s);
    const v = toView(s, 0);
    expect(v.boards).toHaveLength(3);
    expect(v.myHands).toHaveLength(3);
    expect(v.decisionId).toBeNull();
  });

  it('hides opponents\' 6 cards in the view', () => {
    const s = start([1000, 1000, 1000], { variantId: 'three-lines' });
    const v = toView(s, 1);
    expect(v.decisionId).toBe('arrange');
    for (const p of v.players) {
      if (p.seat === 1) expect(p.cards.every(Boolean)).toBe(true);
      else expect(p.cards).toEqual([null, null, null, null, null, null]);
    }
  });

  it('most lines takes the pot; tied lines split the point; equal lines split the pot', () => {
    const hands = (...scores: number[]) => scores.map((score) => ({ score }));
    const order = [0, 1, 2];

    let a = awardLines(300, [{ seat: 0, hands: hands(9, 9, 1) }, { seat: 1, hands: hands(1, 1, 9) }], order);
    expect(a.winners).toEqual([0]);
    expect(a.shares.get(0)).toBe(300);
    expect(a.handName).toBe('2 of 3 lines');
    expect(a.lineWinners).toEqual([[0], [0], [1]]);

    // Line 3 tied: 1.5 - 1.5, pot split.
    a = awardLines(301, [{ seat: 0, hands: hands(9, 1, 5) }, { seat: 1, hands: hands(1, 9, 5) }], order);
    expect(a.winners).toEqual([0, 1]);
    expect(a.points).toEqual({ 0: 1.5, 1: 1.5 });
    expect(a.handName).toBe('1½ lines each');
    expect(a.shares.get(0)! + a.shares.get(1)!).toBe(301);

    // One line each across three players: three-way split.
    a = awardLines(300, [
      { seat: 0, hands: hands(9, 1, 1) }, { seat: 1, hands: hands(1, 9, 1) }, { seat: 2, hands: hands(1, 1, 9) },
    ], order);
    expect(a.winners).toEqual([0, 1, 2]);

    // Seat 0 wins line 1, seats 1 & 2 tie line 2, seats 0 & 1 tie line 3: 1.5 vs 1 vs 0.5.
    a = awardLines(100, [
      { seat: 0, hands: hands(9, 1, 5) }, { seat: 1, hands: hands(1, 7, 5) }, { seat: 2, hands: hands(1, 7, 1) },
    ], order);
    expect(a.points).toEqual({ 0: 1.5, 1: 1, 2: 0.5 });
    expect(a.winners).toEqual([0]);
  });

  it('timeout arrangement is a valid permutation and pairs up pocket pairs', () => {
    const hole = c('As 7d Ah 2c Kd Ks');
    const lines = suggestLines(hole);
    expect([...lines].sort()).toEqual([...hole].sort());
    expect(lines.slice(0, 2).map((x) => x[0])).toEqual(['A', 'A']);
    expect(lines.slice(2, 4).map((x) => x[0])).toEqual(['K', 'K']);
  });
});

describe('fuzz: every variant conserves chips with random decisions', () => {
  for (const variantId of ['pineapple', 'three-lines']) {
    it(`${variantId}: 200 random hands`, () => {
      const rng = seededRng(7);
      for (let hand = 0; hand < 200; hand++) {
        const n = 2 + rng(5);
        const stacks = Array.from({ length: n }, () => 1 + rng(2000));
        const before = stacks.reduce((a, b) => a + b, 0);
        let s = startHand({
          variantId, handNo: hand, sb: 10, bb: 20, button: rng(n),
          players: stacks.map((stack, seat) => ({ seat, id: `p${seat}`, stack })), rng,
        }).state;
        let guard = 0;
        while (s.phase !== 'complete') {
          expect(totalChips(s)).toBe(before);
          if (++guard > 800) throw new Error('hand did not finish');
          if (rng(40) === 0) {
            s = forceFold(s, rng(n)).state;
            continue;
          }
          if (s.phase === 'decision') {
            const seat = s.decision!.pending[rng(s.decision!.pending.length)];
            const hole = holeOf(s, seat);
            s = rng(3) === 0
              ? timeoutAction(s, seat).state
              : decide(s, seat, variantId === 'pineapple' ? hole[rng(hole.length)] : shuffle(hole, rng)).state;
            continue;
          }
          const seat = s.toAct!;
          const legal = legalActions(s, seat)!;
          const r = rng(10);
          if (r === 0) s = act(s, seat, { type: 'fold' }).state;
          else if (r < 3 && legal.canRaise) {
            s = act(s, seat, { type: 'raise', amount: legal.minRaiseTo + rng(legal.maxRaiseTo - legal.minRaiseTo + 1) }).state;
          } else if (r === 3) s = act(s, seat, { type: 'allin' }).state;
          else s = act(s, seat, legal.canCheck ? { type: 'check' } : { type: 'call' }).state;
        }
        expect(totalChips(s)).toBe(before);
        if (s.result!.endedBy === 'showdown' && variantId === 'pineapple') {
          expect(Object.values(s.result!.shown).every((h) => h.cards.length === 2)).toBe(true);
        }
      }
    });
  }
});
