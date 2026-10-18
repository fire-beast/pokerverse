import { describe, expect, it } from 'vitest';
import { buildPots, splitEvenly } from '../src';

describe('buildPots', () => {
  it('single pot when everyone matched', () => {
    expect(buildPots([
      { seat: 0, amount: 100, folded: false },
      { seat: 1, amount: 100, folded: false },
      { seat: 2, amount: 100, folded: true },
    ])).toEqual([{ amount: 300, eligible: [0, 1] }]);
  });

  it('creates side pots for multiple all-ins', () => {
    expect(buildPots([
      { seat: 0, amount: 50, folded: false },
      { seat: 1, amount: 150, folded: false },
      { seat: 2, amount: 300, folded: false },
      { seat: 3, amount: 300, folded: false },
    ])).toEqual([
      { amount: 200, eligible: [0, 1, 2, 3] },
      { amount: 300, eligible: [1, 2, 3] },
      { amount: 300, eligible: [2, 3] },
    ]);
  });

  it('puts folded chips in the right layers without making them eligible', () => {
    expect(buildPots([
      { seat: 0, amount: 50, folded: false },
      { seat: 1, amount: 120, folded: true },
      { seat: 2, amount: 200, folded: false },
    ])).toEqual([
      { amount: 150, eligible: [0, 2] },
      { amount: 220, eligible: [2] },
    ]);
  });
});

describe('splitEvenly', () => {
  it('gives odd chips starting left of the button', () => {
    // order: seats clockwise from left of button
    const shares = splitEvenly(101, [0, 2], [1, 2, 3, 0]);
    expect(shares.get(2)).toBe(51);
    expect(shares.get(0)).toBe(50);
  });

  it('hands out multiple odd chips one at a time', () => {
    const shares = splitEvenly(11, [0, 1, 2], [2, 0, 1]);
    expect([shares.get(2), shares.get(0), shares.get(1)]).toEqual([4, 4, 3]);
  });
});
