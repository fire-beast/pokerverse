'use client';

import { AnimatePresence, motion } from 'framer-motion';
import type { Card, GameModeId, PlayerView, SeatView } from '@pokerverse/shared';
import { shortChips } from '@/lib/format';
import { MyHand, OpponentCards, type HandInteraction } from './HandCards';

export interface SeatProps {
  seat: SeatView | null;
  player: PlayerView | undefined;
  isMe: boolean;
  mode: GameModeId;
  handNo: number;
  /** Countdown ring, when it's this seat's turn. */
  turn: { key: string; msLeft: number; msTotal: number } | null;
  /** null = no decision running; true = still choosing; false = locked in. */
  deciding: boolean | null;
  won: number;
  /** Short result label at showdown, e.g. "Full House" or "2 lines". */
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
  interaction: HandInteraction | null;
  /** Put my cards to the right of my avatar instead of above it (short landscape screens). */
  handBeside: boolean;
}

function TurnRing({ msLeft, msTotal }: { msLeft: number; msTotal: number }) {
  const C = 2 * Math.PI * 46;
  const frac = Math.max(0, Math.min(1, msLeft / msTotal));
  return (
    <svg className="pointer-events-none absolute -inset-[7px] -rotate-90" viewBox="0 0 100 100">
      <circle cx="50" cy="50" r="46" fill="none" stroke="rgba(0,0,0,0.45)" strokeWidth="7" />
      <motion.circle
        cx="50" cy="50" r="46" fill="none" strokeWidth="7" strokeLinecap="round" strokeDasharray={C}
        style={{ filter: 'drop-shadow(0 0 4px currentColor)' }}
        initial={{ strokeDashoffset: C * (1 - frac), stroke: frac > 0.35 ? '#4ade80' : '#f8c94a' }}
        animate={{ strokeDashoffset: C, stroke: frac > 0.35 ? ['#4ade80', '#f8c94a', '#ef4444'] : ['#f8c94a', '#ef4444'] }}
        transition={{ duration: msLeft / 1000, ease: 'linear' }}
      />
    </svg>
  );
}

const ACTION_STYLE: Record<string, string> = {
  Fold: 'bg-slate-600 text-white',
  'All-in': 'bg-gradient-to-b from-rose-500 to-rose-700 text-white',
  Raise: 'bg-gradient-to-b from-gold-300 to-gold-500 text-navy-950',
  Bet: 'bg-gradient-to-b from-gold-300 to-gold-500 text-navy-950',
  Call: 'bg-gradient-to-b from-sky-400 to-sky-600 text-white',
  Check: 'bg-gradient-to-b from-emerald-400 to-emerald-600 text-white',
};

export function Seat(p: SeatProps) {
  if (!p.seat) {
    return p.canSit ? (
      <motion.button
        whileHover={{ scale: 1.08 }}
        whileTap={{ scale: 0.92 }}
        onClick={p.onSit}
        className="flex h-14 w-14 flex-col items-center justify-center rounded-full border-2 border-dashed border-gold-400/70 bg-navy-900/70 text-[11px] font-bold text-gold-300 shadow-[0_0_20px_rgba(248,201,74,0.2)] hover:bg-gold-400/20 sm:h-16 sm:w-16"
      >
        <span className="text-xl leading-none">+</span>Sit
      </motion.button>
    ) : (
      <div className="flex h-12 w-12 items-center justify-center rounded-full border border-white/10 bg-black/25 text-[10px] text-white/25 sm:h-14 sm:w-14">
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
  const away = s.disconnected ? 'Away' : s.leaving ? 'Leaving' : s.sittingOut ? 'Sitting out' : null;
  const cardProps = {
    cards, mode: p.mode, handNo: p.handNo, fourColor: p.fourColor, highlight: p.highlightCards,
    showdown: p.showdown, toCenter: p.toCenter,
  };

  return (
    <div className={`relative flex flex-col items-center transition-opacity ${folded ? 'opacity-45' : ''}`}>
      {p.isMe && cards.length > 0 && (
        <div className={p.handBeside ? 'absolute bottom-1 left-full z-10 ml-4' : 'z-10 -mb-3'}>
          <MyHand {...cardProps} interaction={p.interaction} />
        </div>
      )}

      <div className="relative">
        <motion.div
          animate={
            winner ? { boxShadow: ['0 0 0px #f8c94a', '0 0 40px #f8c94a', '0 0 16px #f8c94a'] }
            : p.turn ? { boxShadow: '0 0 22px rgba(74, 222, 128, 0.55)' }
            : { boxShadow: '0 6px 16px rgba(0,0,0,0.5)' }
          }
          transition={{ duration: 1.2, repeat: winner ? Infinity : 0, repeatType: 'reverse' }}
          className={`relative flex items-center justify-center rounded-full p-[3px] ${
            winner ? 'bg-gradient-to-b from-gold-200 to-gold-600'
            : p.isMe ? 'bg-gradient-to-b from-sky-300 to-indigo-600'
            : 'bg-gradient-to-b from-white/50 to-white/10'
          } ${p.isMe ? 'h-14 w-14 sm:h-16 sm:w-16' : 'h-12 w-12 sm:h-14 sm:w-14'}`}
        >
          <span
            className={`flex h-full w-full items-center justify-center rounded-full bg-[radial-gradient(circle_at_35%_30%,#34428f,#0a1030_75%)] ${
              p.isMe ? 'text-3xl sm:text-4xl' : 'text-2xl sm:text-3xl'
            } ${away ? 'grayscale' : ''}`}
          >
            {s.avatar}
          </span>
          {p.turn && <TurnRing key={p.turn.key} msLeft={p.turn.msLeft} msTotal={p.turn.msTotal} />}
        </motion.div>

        <AnimatePresence>
          {p.deciding !== null && !folded && (
            <motion.span
              key={p.deciding ? 'thinking' : 'ready'}
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0 }}
              className={`absolute -left-3 -top-2 z-20 flex h-6 items-center rounded-full px-1.5 text-[10px] font-black shadow-lg ${
                p.deciding ? 'bg-indigo-500 text-white' : 'bg-emerald-500 text-white'
              }`}
            >
              {p.deciding ? (
                <motion.span animate={{ opacity: [0.4, 1, 0.4] }} transition={{ duration: 1.2, repeat: Infinity }}>
                  •••
                </motion.span>
              ) : '✓'}
            </motion.span>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {pl?.lastAction && !winner && p.deciding === null && (
            <motion.div
              key={pl.lastAction}
              initial={{ scale: 0, opacity: 0, y: 6 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0, opacity: 0 }}
              className={`absolute -right-7 -top-2 z-20 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wide shadow-lg ring-1 ring-white/20 sm:text-xs ${
                ACTION_STYLE[pl.lastAction] ?? 'bg-navy-700 text-white'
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
              className="absolute bottom-full left-1/2 z-40 mb-1 max-w-[9rem] -translate-x-1/2 truncate rounded-xl bg-white px-2 py-1 text-xs font-semibold text-navy-950 shadow-lg"
            >
              {p.bubble}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div
        className={`relative -mt-2.5 min-w-[5rem] overflow-hidden rounded-xl border px-2.5 py-0.5 text-center shadow-[0_6px_14px_rgba(0,0,0,0.5)] ${
          winner ? 'border-gold-300 bg-gradient-to-b from-gold-300 to-gold-500 text-navy-950'
          : 'border-white/15 bg-gradient-to-b from-navy-800/95 to-navy-950/95'
        }`}
      >
        <p className="max-w-[5.5rem] truncate text-[11px] font-semibold leading-tight sm:text-xs">{s.nickname}</p>
        <p className={`text-xs font-black tabular-nums leading-tight sm:text-sm ${winner ? '' : 'text-gold-300'}`}>
          {pl?.allIn && !winner ? <span className="text-rose-400">ALL-IN</span> : shortChips(stack)}
        </p>
      </div>

      {away && <span className="mt-0.5 rounded-full bg-black/50 px-2 text-[10px] text-white/70">{away}</span>}

      {/* My own win gets the big centre banner instead. */}
      <AnimatePresence>
        {winner && !p.isMe && (
          <motion.div
            initial={{ scale: 0, y: 10 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0 }}
            className="absolute -bottom-6 z-20 flex flex-col items-center"
          >
            <span className="shimmer relative overflow-hidden whitespace-nowrap rounded-full bg-gradient-to-b from-gold-200 to-gold-500 px-2 py-0.5 text-[10px] font-black text-navy-950 shadow-glow sm:text-xs">
              WIN +{shortChips(p.won)}
            </span>
          </motion.div>
        )}
      </AnimatePresence>
      {p.handName && p.showdown && !p.isMe && (
        <span className={`absolute z-20 whitespace-nowrap rounded-md bg-black/75 px-1.5 text-[10px] font-semibold text-white/90 sm:text-xs ${winner ? '-bottom-11' : '-bottom-5'}`}>
          {p.handName}
        </span>
      )}

      {!p.isMe && cards.length > 0 && (
        <div className={`absolute top-0 z-10 ${p.cardsSide === 'right' ? 'left-[72%]' : 'right-[72%]'}`}>
          <OpponentCards {...cardProps} />
        </div>
      )}
    </div>
  );
}
