'use client';

/** Casino chip denominations, largest first. */
const DENOMS = [
  { v: 10000, face: '#f97316', edge: '#fed7aa' },
  { v: 5000, face: '#eab308', edge: '#fef08a' },
  { v: 1000, face: '#7c3aed', edge: '#ddd6fe' },
  { v: 500, face: '#111827', edge: '#f8c94a' },
  { v: 100, face: '#16a34a', edge: '#dcfce7' },
  { v: 25, face: '#2563eb', edge: '#dbeafe' },
  { v: 5, face: '#dc2626', edge: '#fee2e2' },
  { v: 1, face: '#e5e7eb', edge: '#6b7280' },
];

export function Chip({ face, edge, size = 18 }: { face: string; edge: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" className="drop-shadow-[0_1px_1px_rgba(0,0,0,0.6)]">
      <circle cx="20" cy="20" r="19" fill={face} stroke="rgba(0,0,0,0.45)" strokeWidth="1.5" />
      {/* Edge spots */}
      {Array.from({ length: 6 }, (_, i) => (
        <rect
          key={i}
          x="17" y="1.5" width="6" height="7" rx="1.2"
          fill={edge}
          transform={`rotate(${i * 60} 20 20)`}
        />
      ))}
      <circle cx="20" cy="20" r="11.5" fill="none" stroke={edge} strokeWidth="1.6" strokeDasharray="3 2.4" />
      <circle cx="20" cy="20" r="9" fill={face} />
      <circle cx="16" cy="15" r="5" fill="white" opacity="0.18" />
    </svg>
  );
}

/** Splits an amount into at most `maxChips` chips, biggest first. */
function breakdown(amount: number, maxChips: number) {
  const out: (typeof DENOMS)[number][] = [];
  let rest = amount;
  for (const d of DENOMS) {
    while (rest >= d.v && out.length < maxChips) {
      out.push(d);
      rest -= d.v;
    }
  }
  if (out.length === 0) out.push(DENOMS[DENOMS.length - 1]);
  return out;
}

/** A small pile of chips representing `amount`, in up to 3 columns. */
export function ChipPile({ amount, size = 18, max = 9 }: { amount: number; size?: number; max?: number }) {
  const chips = breakdown(amount, max);
  // Group by denomination into columns (max 3), stacked upwards.
  const cols: (typeof chips)[] = [];
  for (const c of chips) {
    const col = cols.find((x) => x[0].v === c.v);
    if (col) col.push(c);
    else if (cols.length < 3) cols.push([c]);
    else cols[cols.length - 1].push(c);
  }
  const step = Math.max(2, size * 0.16);
  const height = size + step * (Math.max(...cols.map((c) => c.length)) - 1);
  return (
    <span className="relative inline-flex items-end" style={{ height }}>
      {cols.map((col, ci) => (
        <span key={ci} className="relative" style={{ width: size, height, marginLeft: ci ? -size * 0.22 : 0 }}>
          {col.map((c, i) => (
            <span key={i} className="absolute left-0" style={{ bottom: i * step }}>
              <Chip face={c.face} edge={c.edge} size={size} />
            </span>
          ))}
        </span>
      ))}
    </span>
  );
}
