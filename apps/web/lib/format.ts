export const chips = (n: number) => n.toLocaleString('en-US');

/** 1.2K / 3.4M for tight spaces. */
export function shortChips(n: number): string {
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 10_000) return `${+(n / 1000).toFixed(n >= 100_000 ? 0 : 1)}K`;
  return n.toLocaleString('en-US');
}

const FRACTIONS: Record<string, string> = { '0.5': '½', '0.33': '⅓', '0.67': '⅔', '0.25': '¼', '0.75': '¾' };

/** 3 Lines points: 2 -> "2 lines", 1.5 -> "1½ lines", 0.5 -> "½ line". */
export function formatLines(points: number): string {
  const whole = Math.floor(points + 1e-9);
  const frac = FRACTIONS[(points - whole).toFixed(2).replace(/0$/, '')] ?? '';
  const text = whole === 0 && frac ? frac : `${whole}${frac}`;
  return `${text} ${points === 1 || (whole === 0 && frac) ? 'line' : 'lines'}`;
}
