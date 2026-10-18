export interface Contribution {
  seat: number;
  amount: number;
  folded: boolean;
}

export interface Pot {
  amount: number;
  /** Seats that can win this pot, ascending. */
  eligible: number[];
}

/**
 * Builds main + side pots from each player's total contribution for the hand.
 * Folded players' chips go into the pots but they are never eligible.
 */
export function buildPots(contribs: Contribution[]): Pot[] {
  const live = contribs.filter((c) => !c.folded && c.amount > 0);
  const levels = [...new Set(live.map((c) => c.amount))].sort((a, b) => a - b);
  const pots: Pot[] = [];
  let prev = 0;
  for (const level of levels) {
    let amount = 0;
    for (const c of contribs) amount += Math.max(0, Math.min(c.amount, level) - prev);
    const eligible = live.filter((c) => c.amount >= level).map((c) => c.seat).sort((a, b) => a - b);
    if (amount > 0) pots.push({ amount, eligible });
    prev = level;
  }
  // Dead money from folded players above the highest live contribution.
  let extra = 0;
  for (const c of contribs) extra += Math.max(0, c.amount - prev);
  if (extra > 0) {
    if (pots.length) pots[pots.length - 1].amount += extra;
    else pots.push({ amount: extra, eligible: [] });
  }
  // Merge consecutive pots with identical eligibility.
  const merged: Pot[] = [];
  for (const p of pots) {
    const last = merged[merged.length - 1];
    if (last && last.eligible.join() === p.eligible.join()) last.amount += p.amount;
    else merged.push({ ...p, eligible: [...p.eligible] });
  }
  return merged;
}

/**
 * Splits `amount` evenly among `winners`. Leftover odd chips go one at a time
 * to winners in `oddChipOrder` (seats clockwise starting left of the button).
 */
export function splitEvenly(amount: number, winners: number[], oddChipOrder: number[]): Map<number, number> {
  const shares = new Map<number, number>();
  if (winners.length === 0) return shares;
  const base = Math.floor(amount / winners.length);
  let rem = amount - base * winners.length;
  const ordered = [...winners].sort((a, b) => oddChipOrder.indexOf(a) - oddChipOrder.indexOf(b));
  for (const w of ordered) {
    shares.set(w, base + (rem > 0 ? 1 : 0));
    if (rem > 0) rem--;
  }
  return shares;
}
