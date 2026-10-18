'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { MAX_BUYIN_BB, MIN_BUYIN_BB } from '@pokerverse/shared';
import { chips } from '@/lib/format';
import { Modal } from './Modal';

export function SitDialog(props: {
  open: boolean;
  seat: number | null;
  bb: number;
  balance: number;
  onClose: () => void;
  onConfirm: (buyIn: number) => Promise<void>;
}) {
  const min = MIN_BUYIN_BB * props.bb;
  const max = Math.min(MAX_BUYIN_BB * props.bb, props.balance);
  const [amount, setAmount] = useState(max);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (props.open) setAmount(Math.max(min, max));
  }, [props.open, min, max]);

  const fill = max > min ? ((amount - min) / (max - min)) * 100 : 100;

  return (
    <Modal open={props.open} onClose={props.onClose} title={`Take seat ${props.seat !== null ? props.seat + 1 : ''}`}>
      {props.balance < min ? (
        <div className="flex flex-col gap-4">
          <p className="text-white/70">
            You need at least <b className="text-gold-300">{chips(min)}</b> chips for this table (you have {chips(props.balance)}).
          </p>
          <Link href="/lobby" className="btn-gold">Back to lobby (free refill there)</Link>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          <div className="text-center">
            <p className="text-sm uppercase tracking-widest text-white/50">Buy-in</p>
            <p className="text-gold-gradient text-4xl font-black tabular-nums">{chips(amount)}</p>
            <p className="text-xs text-white/40">{Math.round(amount / props.bb)} big blinds · balance {chips(props.balance)}</p>
          </div>
          <input
            type="range"
            className="slider"
            min={min}
            max={max}
            step={props.bb}
            value={amount}
            style={{ ['--fill' as string]: `${fill}%` }}
            onChange={(e) => setAmount(Number(e.target.value))}
            aria-label="Buy-in amount"
          />
          <div className="grid grid-cols-3 gap-2">
            {[min, Math.round((min + max) / 2 / props.bb) * props.bb, max].map((v, i) => (
              <button key={i} onClick={() => setAmount(v)} className="rounded-xl bg-white/10 py-2 text-sm font-bold">
                {['Min', 'Mid', 'Max'][i]}
              </button>
            ))}
          </div>
          <button
            className="btn-gold py-4 text-lg"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await props.onConfirm(amount);
              } finally {
                setBusy(false);
              }
            }}
          >
            Sit down
          </button>
        </div>
      )}
    </Modal>
  );
}
