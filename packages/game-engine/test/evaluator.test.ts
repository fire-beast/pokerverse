import { describe, expect, it } from 'vitest';
import { bestHand, bestHandExactly, evaluate5, type Card } from '../src';

const h = (s: string) => s.split(' ') as Card[];
const ev = (s: string) => evaluate5(h(s));

describe('evaluate5 categories', () => {
  const ladder = [
    ['High Card', '2c 5d 9h Js Kc'],
    ['Pair', '2c 2d 9h Js Kc'],
    ['Two Pair', '2c 2d 9h 9s Kc'],
    ['Three of a Kind', '2c 2d 2h 9s Kc'],
    ['Straight', '5c 6d 7h 8s 9c'],
    ['Flush', '2h 5h 9h Jh Kh'],
    ['Full House', '2c 2d 2h 9s 9c'],
    ['Four of a Kind', '2c 2d 2h 2s Kc'],
    ['Straight Flush', '5h 6h 7h 8h 9h'],
  ] as const;

  it('assigns the right category', () => {
    ladder.forEach(([, cards], i) => expect(ev(cards).category).toBe(i));
  });

  it('ranks each category above the previous', () => {
    for (let i = 1; i < ladder.length; i++) expect(ev(ladder[i][1]).score).toBeGreaterThan(ev(ladder[i - 1][1]).score);
  });

  it('treats A-2-3-4-5 as the lowest straight', () => {
    const wheel = ev('Ac 2d 3h 4s 5c');
    expect(wheel.category).toBe(4);
    expect(wheel.name).toBe('Straight, Five high');
    expect(wheel.score).toBeLessThan(ev('2c 3d 4h 5s 6c').score);
    expect(ev('Ah 2h 3h 4h 5h').name).toBe('Straight Flush, Five high');
  });

  it('does not wrap straights (Q-K-A-2-3)', () => {
    expect(ev('Qc Kd Ah 2s 3c').category).toBe(0);
  });

  it('compares kickers', () => {
    expect(ev('Ac Ad Kh 7s 2c').score).toBeGreaterThan(ev('As Ah Qh 7d 2d').score);
    expect(ev('Kc Kd 5h 5s Ac').score).toBeGreaterThan(ev('Ks Kh 5d 5c Qc').score);
    expect(ev('Kc Kd 6h 6s 2c').score).toBeGreaterThan(ev('Ks Kh 5d 5c Ac').score);
    expect(ev('Ah Kh 9h 7h 3h').score).toBeGreaterThan(ev('As Ks 9s 7s 2s').score);
  });

  it('scores identical ranks equally regardless of suit', () => {
    expect(ev('Ac Kd Qh Js 9c').score).toBe(ev('Ad Kc Qs Jh 9d').score);
  });

  it('produces readable names', () => {
    expect(ev('As Ks Qs Js Ts').name).toBe('Royal Flush');
    expect(ev('Kc Kd Kh Ts Tc').name).toBe('Full House, Kings over Tens');
    expect(ev('6c 6d 9h Js Kc').name).toBe('Pair of Sixes');
    expect(ev('Ac Ad 9h 9s Kc').name).toBe('Two Pair, Aces and Nines');
  });
});

describe('bestHand (5 of 7)', () => {
  it('finds the flush over the straight', () => {
    const best = bestHand(h('9h 8c 7h 6h 5d 2h Kh'));
    expect(best.category).toBe(5);
    expect(best.cards.sort()).toEqual(h('9h 7h 6h 2h Kh').sort());
  });

  it('picks the best two pair and kicker from three pairs', () => {
    const best = bestHand(h('Ac Ad 9h 9s 4c 4d 2h'));
    expect(best.name).toBe('Two Pair, Aces and Nines');
    expect(best.cards.map((c) => c[0]).sort()).toEqual(['4', '9', '9', 'A', 'A']);
  });

  it('can play the board', () => {
    expect(bestHand(h('2c 3d As Ks Qs Js Ts')).name).toBe('Royal Flush');
  });
});

describe('bestHandExactly (Omaha-ready)', () => {
  it('requires exactly 2 hole + 3 board cards', () => {
    // Four hearts on board, only one heart in hand: no flush in Omaha.
    const hand = bestHandExactly(h('Ah Kc 7d 2s'), h('3h 6h 9h Jh 4c'), 2, 3);
    expect(hand.category).not.toBe(5);
  });
});
