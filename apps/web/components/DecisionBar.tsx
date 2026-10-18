'use client';

import { useRef } from 'react';
import { motion } from 'framer-motion';
import type { Card, TableView } from '@pokerverse/shared';
import { LineTag } from './HandCards';

const SUIT = { s: '♠', h: '♥', d: '♦', c: '♣' } as const;
export const cardText = (c: Card) => `${c[0] === 'T' ? '10' : c[0]}${SUIT[c[1] as keyof typeof SUIT]}`;

/** Shrinking bar for the shared decision clock (stable across re-renders of the same phase). */
function Countdown({ decision, phaseKey }: { decision: NonNullable<TableView['decision']>; phaseKey: string }) {
  const ref = useRef<{ key: string; deadline: number } | null>(null);
  const deadline = Date.now() + decision.msLeft;
  if (!ref.current || ref.current.key !== phaseKey || Math.abs(ref.current.deadline - deadline) > 1500) {
    ref.current = { key: phaseKey, deadline };
  }
  const msLeft = Math.max(0, ref.current.deadline - Date.now());
  const frac = msLeft / decision.msTotal;
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
      <motion.div
        key={`${phaseKey}:${ref.current.deadline}`}
        className="h-full rounded-full"
        initial={{ width: `${frac * 100}%`, backgroundColor: frac > 0.35 ? '#4ade80' : '#f8c94a' }}
        animate={{ width: '0%', backgroundColor: frac > 0.35 ? ['#4ade80', '#f8c94a', '#ef4444'] : ['#f8c94a', '#ef4444'] }}
        transition={{ duration: msLeft / 1000, ease: 'linear' }}
      />
    </div>
  );
}

export function DecisionBar(props: {
  view: TableView;
  phaseKey: string;
  /** I still have to choose (false = locked in, waiting for others). */
  pending: boolean;
  discard: Card | null;
  myHands: string[] | null;
  waitingFor: number;
  onSuggest: () => void;
  onSubmit: () => void;
}) {
  const { view } = props;
  const decision = view.decision;
  const arrange = view.hand?.decisionId === 'arrange';
  const street = view.hand?.decisionId?.split(':')[1];

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="panel flex flex-col gap-2 rounded-2xl p-3"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-black leading-tight">
            {!props.pending ? '✓ Locked in' : arrange ? '☰ Set your 3 lines' : `🍍 Discard 1 card · ${street}`}
          </p>
          <p className="truncate text-xs text-white/60">
            {!props.pending
              ? `Waiting for ${props.waitingFor} more player${props.waitingFor === 1 ? '' : 's'}…`
              : arrange
                ? 'Tap two cards to swap them. Each coloured pair plays on its own board.'
                : props.discard
                  ? `Throwing away ${cardText(props.discard)}`
                  : 'Tap the card you want to throw away.'}
          </p>
        </div>
        {props.pending && (
          <div className="flex shrink-0 gap-2">
            <button onClick={props.onSuggest} className="btn-ghost rounded-xl px-3 py-2 text-sm">
              {arrange ? 'Suggest' : 'Auto'}
            </button>
            <button
              onClick={props.onSubmit}
              disabled={!arrange && !props.discard}
              className="btn-gold rounded-xl px-4 py-2 text-sm"
            >
              {arrange ? 'Lock lines' : 'Discard'}
            </button>
          </div>
        )}
      </div>
      {props.myHands && (
        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-semibold text-gold-200/90">
          {props.myHands.map((h, i) => (
            <span key={i} className="flex items-center gap-1">
              {props.myHands!.length > 1 && <LineTag line={i} />}
              {h}
            </span>
          ))}
        </div>
      )}
      {decision && <Countdown decision={decision} phaseKey={props.phaseKey} />}
    </motion.div>
  );
}
