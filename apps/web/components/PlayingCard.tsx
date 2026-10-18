'use client';

import { motion } from 'framer-motion';
import type { Card } from '@pokerverse/shared';

const SUIT_SYMBOL = { s: '♠', h: '♥', d: '♦', c: '♣' } as const;
const TWO_COLOR = { s: '#111827', h: '#e11d48', d: '#e11d48', c: '#111827' } as const;
const FOUR_COLOR = { s: '#111827', h: '#e11d48', d: '#2563eb', c: '#15803d' } as const;

const SIZES = {
  sm: { box: 'w-8 h-11 rounded-md', rank: 'text-[13px]', suit: 'text-[11px]', big: 'text-base' },
  md: { box: 'w-11 h-[3.9rem] sm:w-14 sm:h-20 rounded-lg', rank: 'text-lg sm:text-2xl', suit: 'text-sm sm:text-lg', big: 'text-2xl sm:text-3xl' },
  lg: { box: 'w-14 h-20 sm:w-16 sm:h-[5.6rem] rounded-xl', rank: 'text-2xl sm:text-[1.7rem]', suit: 'text-lg sm:text-xl', big: 'text-3xl sm:text-4xl' },
} as const;

export function PlayingCard(props: {
  card: Card | null;
  size?: keyof typeof SIZES;
  fourColor?: boolean;
  highlight?: boolean;
  dim?: boolean;
  /** Where the card flies in from (px offset), e.g. the dealer position. */
  from?: { x: number; y: number };
  delay?: number;
  className?: string;
}) {
  const { card, size = 'md', fourColor, highlight, dim, from, delay = 0 } = props;
  const s = SIZES[size];
  const initial = from
    ? { x: from.x, y: from.y, opacity: 0, scale: 0.4, rotate: -20 }
    : { y: -24, opacity: 0, scale: 0.7 };

  const suit = card ? (card[1] as keyof typeof SUIT_SYMBOL) : 's';
  const color = (fourColor ? FOUR_COLOR : TWO_COLOR)[suit];
  const rank = card ? (card[0] === 'T' ? '10' : card[0]) : '';

  return (
    <motion.div
      className={`relative shrink-0 ${s.box} ${props.className ?? ''}`}
      style={{ perspective: 800 }}
      initial={initial}
      animate={{ x: 0, y: highlight ? -6 : 0, opacity: dim ? 0.38 : 1, scale: 1, rotate: 0 }}
      transition={{ type: 'spring', stiffness: 260, damping: 24, delay }}
    >
      <motion.div
        className="absolute inset-0"
        style={{ transformStyle: 'preserve-3d' }}
        initial={{ rotateY: 180 }}
        animate={{ rotateY: card ? 0 : 180 }}
        transition={{ duration: 0.45, delay: delay + 0.12 }}
      >
        {/* Front */}
        <div
          className={`backface-hidden absolute inset-0 flex flex-col justify-between overflow-hidden bg-gradient-to-br from-white to-slate-100 p-[3px] shadow-[0_3px_10px_rgba(0,0,0,0.45)] ${s.box} ${
            highlight ? 'ring-[3px] ring-gold-400 shadow-glow' : ''
          }`}
          style={{ color }}
        >
          <div className="flex flex-col items-start leading-none">
            <span className={`font-black tracking-tighter ${s.rank}`}>{rank}</span>
            <span className={`-mt-0.5 ${s.suit}`}>{card ? SUIT_SYMBOL[suit] : ''}</span>
          </div>
          <span className={`self-end leading-none ${s.big}`}>{card ? SUIT_SYMBOL[suit] : ''}</span>
        </div>
        {/* Back */}
        <div
          className={`card-back backface-hidden absolute inset-0 border-2 border-white/80 shadow-[0_3px_10px_rgba(0,0,0,0.45)] ${s.box}`}
          style={{ transform: 'rotateY(180deg)' }}
        />
      </motion.div>
    </motion.div>
  );
}
