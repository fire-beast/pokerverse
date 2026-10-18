'use client';

import { AnimatePresence, motion } from 'framer-motion';
import type { Card, PlayerView, SeatView } from '@pokerverse/shared';
import { shortChips } from '@/lib/format';
import { PlayingCard } from './PlayingCard';

export interface SeatProps {
  seat: SeatView | null;
  player: PlayerView | undefined;
  isMe: boolean;
  handNo: number;
  /** Countdown ring, when it's this seat's turn. */
  turn: { key: string; msLeft: number; msTotal: number } | null;
  won: number;
  handName: string | null;
  highlightCards: Set<Card>;
  showdown: boolean;
  fourColor: boolean;
  canSit: boolean;
  onSit: () => void;
  /** px offset from this seat to the table centre (for dealing animation). */
  toCenter: { x: number; y: number };
  /** Which side of the avatar opponents' cards sit on (towards the table centre). */
  cardsSide: 'left' | 'right';
  bubble: string | null;
}

function TurnRing({ msLeft, msTotal }: { msLeft: number; msTotal: number }) {
  const C = 2 * Math.PI * 46;
  const frac = Math.max(0, Math.min(1, msLeft / msTotal));
  return (
    <svg className="pointer-events-none absolute -inset-[7px] -rotate-90" viewBox="0 0 100 100">
      <circle cx="50" cy="50" r="46" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="6" />
      <motion.circle
        cx="50" cy="50" r="46" fill="none" strokeWidth="7" strokeLinecap="round" strokeDasharray={C}
        initial={{ strokeDashoffset: C * (1 - frac), stroke: frac > 0.35 ? '#4ade80' : '#f8c94a' }}
        animate={{ strokeDashoffset: C, stroke: frac > 0.35 ? ['#4ade80', '#f8c94a', '#ef4444'] : ['#f8c94a', '#ef4444'] }}
        transition={{ duration: msLeft / 1000, ease: 'linear' }}
      />
    </svg>
  );
}

export function Seat(p: SeatProps) {
  if (!p.seat) {
    return p.canSit ? (
      <button
        onClick={p.onSit}
        className="flex h-14 w-14 flex-col items-center justify-center rounded-full border-2 border-dashed border-gold-400/60 bg-navy-900/70 text-xs font-bold text-gold-300 transition hover:scale-105 hover:bg-gold-400/20 active:scale-95 sm:h-16 sm:w-16"
      >
        <span className="text-xl leading-none">+</span>Sit
      </button>
    ) : (
      <div className="flex h-12 w-12 items-center justify-center rounded-full border border-white/10 bg-navy-950/40 text-[10px] text-white/25 sm:h-14 sm:w-14">
        Empty
      </div>
    );
  }

  const s = p.seat;
  const pl = p.player;
  const stack = pl ? pl.stack : s.stack;
  const folded = !!pl?.folded;
  const winner = p.won > 0;
  const cards = pl?.cards ?? [];
  const cardSize = p.isMe ? 'lg' : 'sm';
  const away = s.disconnected ? 'Away' : s.leaving ? 'Leaving' : s.sittingOut ? 'Sitting out' : null;

  const cardRow = cards.length > 0 && (
    <div
      className={`z-10 flex ${
        p.isMe ? '-mb-3 gap-1' : `absolute top-1 ${p.cardsSide === 'right' ? 'left-[70%]' : 'right-[70%]'}`
      }`}
    >
      {cards.map((c, i) => (
        <PlayingCard
          key={`${p.handNo}-${i}`}
          card={c}
          size={cardSize}
          fourColor={p.fourColor}
          from={p.toCenter}
          delay={i * 0.12}
          highlight={!!c && p.highlightCards.has(c)}
          dim={p.showdown && !!c && !p.highlightCards.has(c)}
          className={p.isMe ? '' : i === 0 ? '-rotate-6' : '-ml-3 rotate-6'}
        />
      ))}
    </div>
  );

  return (
    <div className={`relative flex flex-col items-center ${folded ? 'opacity-50' : ''} transition-opacity`}>
      {p.isMe && cardRow}

      <div className="relative">
        <motion.div
          animate={winner ? { boxShadow: ['0 0 0px #f8c94a', '0 0 34px #f8c94a', '0 0 14px #f8c94a'] } : { boxShadow: '0 0 0px rgba(0,0,0,0)' }}
          transition={{ duration: 1.2, repeat: winner ? Infinity : 0, repeatType: 'reverse' }}
          className={`relative flex items-center justify-center rounded-full bg-gradient-to-b from-navy-600 to-navy-900 ring-2 ${
            winner ? 'ring-gold-400' : p.turn ? 'ring-transparent' : 'ring-white/20'
          } ${p.isMe ? 'h-14 w-14 text-3xl sm:h-16 sm:w-16 sm:text-4xl' : 'h-12 w-12 text-2xl sm:h-14 sm:w-14 sm:text-3xl'}`}
        >
          <span className={away ? 'grayscale' : ''}>{s.avatar}</span>
          {p.turn && <TurnRing key={p.turn.key} msLeft={p.turn.msLeft} msTotal={p.turn.msTotal} />}
        </motion.div>

        <AnimatePresence>
          {pl?.lastAction && !winner && (
            <motion.div
              key={pl.lastAction}
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0, opacity: 0 }}
              className={`absolute -right-6 -top-2 z-20 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-black uppercase shadow-lg sm:text-xs ${
                pl.lastAction === 'Fold' ? 'bg-slate-600' : pl.lastAction === 'All-in' ? 'bg-rose-600' : /Raise|Bet/.test(pl.lastAction) ? 'bg-gold-500 text-navy-950' : 'bg-sky-600'
              }`}
            >
              {pl.lastAction}
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {p.bubble && (
            <motion.div
              key={p.bubble}
              initial={{ opacity: 0, y: 6, scale: 0.8 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0 }}
              className="absolute bottom-full left-1/2 z-30 mb-1 max-w-[9rem] -translate-x-1/2 truncate rounded-xl bg-white px-2 py-1 text-xs font-semibold text-navy-950 shadow-lg"
            >
              {p.bubble}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div
        className={`relative -mt-2 min-w-[4.75rem] rounded-xl border px-2 py-0.5 text-center shadow-lg backdrop-blur ${
          winner ? 'border-gold-400 bg-gold-500/90 text-navy-950' : 'border-white/15 bg-navy-950/85'
        }`}
      >
        <p className="max-w-[5.5rem] truncate text-[11px] font-semibold leading-tight sm:text-xs">{s.nickname}</p>
        <p className={`text-xs font-black tabular-nums leading-tight sm:text-sm ${winner ? '' : 'text-gold-300'}`}>
          {pl?.allIn && !winner ? 'ALL-IN' : shortChips(stack)}
        </p>
      </div>

      {away && <span className="mt-0.5 rounded-full bg-white/10 px-2 text-[10px] text-white/70">{away}</span>}

      <AnimatePresence>
        {winner && (
          <motion.div
            initial={{ scale: 0, y: 10 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0 }}
            className="absolute -bottom-6 z-20 flex flex-col items-center"
          >
            <span className="whitespace-nowrap rounded-full bg-gradient-to-b from-gold-300 to-gold-500 px-2 py-0.5 text-[10px] font-black text-navy-950 shadow-glow sm:text-xs">
              WINNER +{shortChips(p.won)}
            </span>
          </motion.div>
        )}
      </AnimatePresence>
      {p.handName && p.showdown && !p.isMe && (
        <span className="absolute -bottom-11 z-20 whitespace-nowrap rounded-md bg-black/70 px-1.5 text-[10px] font-semibold text-white/90 sm:text-xs">
          {p.handName}
        </span>
      )}

      {!p.isMe && cardRow}
    </div>
  );
}
