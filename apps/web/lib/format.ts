export const chips = (n: number) => n.toLocaleString('en-US');

/** 1.2K / 3.4M for tight spaces. */
export function shortChips(n: number): string {
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 10_000) return `${+(n / 1000).toFixed(n >= 100_000 ? 0 : 1)}K`;
  return n.toLocaleString('en-US');
}
