'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { HandView, LegalActions, PlayerAction, PlayerView } from '@pokerverse/shared';
import { chips } from '@/lib/format';

export function ActionBar(props: {
  hand: HandView;
  legal: LegalActions;
  me: PlayerView;
  bb: number;
  onAct: (a: PlayerAction) => void;
}) {
  const { hand, legal, me, onAct } = props;
  const [raising, setRaising] = useState(false);
  const [amount, setAmount] = useState(legal.minRaiseTo);

  const allInTo = me.bet + me.stack;
  const potTotal = hand.pot + hand.players.reduce((a, p) => a + p.bet, 0);
  const toCall = Math.max(0, hand.currentBet - me.bet);
  const clamp = (v: number) => Math.min(legal.maxRaiseTo, Math.max(legal.minRaiseTo, Math.round(v)));
  const potRaise = (frac: number) => clamp(hand.currentBet + frac * (potTotal + toCall));
  const fixedAmount = legal.minRaiseTo === legal.maxRaiseTo;

  function raise(to: number) {
    setRaising(false);
    onAct(to >= allInTo ? { type: 'allin' } : { type: legal.isBet ? 'bet' : 'raise', amount: to });
  }
  const fold = () => onAct({ type: 'fold' });
  const checkCall = () => onAct(legal.canCheck ? { type: 'check' } : { type: 'call' });

  // Keyboard shortcuts: F fold, C check/call, R raise (Enter confirms).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' && (e.target as HTMLInputElement).type === 'text') return;
      const k = e.key.toLowerCase();
      if (k === 'f') fold();
      else if (k === 'c') checkCall();
      else if (k === 'r' && legal.canRaise) (raising || fixedAmount ? raise(amount) : setRaising(true));
      else if (k === 'enter' && raising) raise(amount);
      else if (k === 'escape') setRaising(false);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const callLabel = legal.canCheck ? 'Check' : legal.callAmount >= me.stack ? `All-in ${chips(legal.callAmount)}` : `Call ${chips(legal.callAmount)}`;
  const raiseVerb = legal.isBet ? 'Bet' : 'Raise';
  const fill = legal.maxRaiseTo > legal.minRaiseTo ? ((amount - legal.minRaiseTo) / (legal.maxRaiseTo - legal.minRaiseTo)) * 100 : 100;

  return (
    <div className="flex flex-col gap-2">
      <AnimatePresence>
        {raising && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            className="panel flex flex-col gap-3 rounded-2xl p-3"
          >
            <div className="flex items-baseline justify-between px-1">
              <span className="text-xs font-semibold uppercase tracking-widest text-white/50">{raiseVerb} to</span>
              <span className="text-gold-gradient text-2xl font-black tabular-nums">{chips(amount)}</span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {[
                ['Min', legal.minRaiseTo],
                ['½ Pot', potRaise(0.5)],
                ['Pot', potRaise(1)],
                ['All-in', legal.maxRaiseTo],
              ].map(([label, v]) => (
                <button
                  key={label as string}
                  onClick={() => setAmount(v as number)}
                  className={`rounded-xl py-2 text-sm font-bold transition ${amount === v ? 'bg-gold-400 text-navy-950 shadow-glow' : 'bg-white/10 hover:bg-white/15'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-3">
              <button className="h-9 w-9 shrink-0 rounded-full bg-white/10 text-xl font-bold" onClick={() => setAmount(clamp(amount - props.bb))} aria-label="Less">−</button>
              <input
                type="range"
                className="slider w-full"
                min={legal.minRaiseTo}
                max={legal.maxRaiseTo}
                step={1}
                value={amount}
                style={{ ['--fill' as string]: `${fill}%` }}
                onChange={(e) => setAmount(clamp(Number(e.target.value)))}
                aria-label="Raise amount"
              />
              <button className="h-9 w-9 shrink-0 rounded-full bg-white/10 text-xl font-bold" onClick={() => setAmount(clamp(amount + props.bb))} aria-label="More">+</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid grid-cols-3 gap-2">
        <button onClick={fold} className="btn-action bg-gradient-to-b from-rose-500 to-rose-800">
          Fold
        </button>
        <button
          onClick={checkCall}
          className={`btn-action px-2 ${legal.canCheck ? 'bg-gradient-to-b from-emerald-500 to-emerald-800' : 'bg-gradient-to-b from-sky-500 to-sky-800'}`}
        >
          <span className="truncate">{callLabel}</span>
        </button>
        {legal.canRaise ? (
          raising ? (
            <button onClick={() => raise(amount)} className="btn-action bg-gradient-to-b from-gold-300 to-gold-600 px-2 text-navy-950">
              <span className="truncate">{amount >= allInTo ? 'All-in' : raiseVerb} {chips(amount)}</span>
            </button>
          ) : (
            <button
              onClick={() => (fixedAmount ? raise(legal.maxRaiseTo) : (setAmount(legal.minRaiseTo), setRaising(true)))}
              className="btn-action bg-gradient-to-b from-gold-300 to-gold-600 px-2 text-navy-950"
            >
              <span className="truncate">{fixedAmount ? `All-in ${chips(legal.maxRaiseTo)}` : `${raiseVerb}…`}</span>
            </button>
          )
        ) : (
          <div />
        )}
      </div>
      <p className="hidden text-center text-[11px] text-white/30 sm:block">Shortcuts: F fold · C check/call · R raise · Enter confirm</p>
    </div>
  );
}
