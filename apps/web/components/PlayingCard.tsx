'use client';

import { motion } from 'framer-motion';
import type { Card } from '@pokerverse/shared';

const SUIT_SYMBOL = { s: '♠', h: '♥', d: '♦', c: '♣' } as const;
const TWO_COLOR = { s: '#14161f', h: '#d61f45', d: '#d61f45', c: '#14161f' } as const;
const FOUR_COLOR = { s: '#14161f', h: '#d61f45', d: '#1d64e0', c: '#138a43' } as const;
const FACE = { J: '♞', Q: '♛', K: '♚' } as const;

export const CARD_SIZES = {
  xs: { box: 'w-[1.45rem] h-[2.05rem] rounded-[4px]', rank: 'text-[11px]', suit: 'text-[9px]', pip: 'text-[13px]', corner: false },
  sm: { box: 'w-8 h-[2.8rem] rounded-md', rank: 'text-[13px]', suit: 'text-[10px]', pip: 'text-lg', corner: false },
  /** Multi-board (3 Lines) board cards. */
  board: { box: 'w-[2.15rem] h-[3rem] sm:w-11 sm:h-[3.9rem] rounded-md sm:rounded-lg', rank: 'text-sm sm:text-lg', suit: 'text-[10px] sm:text-xs', pip: 'text-lg sm:text-2xl', corner: false },
  /** Multi-board cards on short screens. */
  boardSm: { box: 'w-[2.15rem] h-[3rem] rounded-md', rank: 'text-sm', suit: 'text-[10px]', pip: 'text-lg', corner: false },
  md: { box: 'w-11 h-[3.9rem] sm:w-14 sm:h-20 rounded-lg', rank: 'text-lg sm:text-2xl', suit: 'text-xs sm:text-sm', pip: 'text-2xl sm:text-4xl', corner: true },
  lg: { box: 'w-[3.6rem] h-[5rem] sm:w-16 sm:h-[5.6rem] rounded-xl', rank: 'text-2xl sm:text-[1.75rem]', suit: 'text-sm sm:text-base', pip: 'text-3xl sm:text-[2.6rem]', corner: true },
} as const;
export type CardSize = keyof typeof CARD_SIZES;

export function PlayingCard(props: {
  card: Card | null;
  size?: CardSize;
  fourColor?: boolean;
  highlight?: boolean;
  dim?: boolean;
  /** Lifted with a gold ring (selected for swapping). */
  selected?: boolean;
  /** Marked for discard: red overlay with a cross. */
  marked?: boolean;
  /** Where the card flies in from (px offset), e.g. the dealer position. */
  from?: { x: number; y: number };
  delay?: number;
  className?: string;
  onClick?: () => void;
  /** Animate position changes (e.g. swapping cards between lines). */
  layout?: boolean;
}) {
  const { card, size = 'md', fourColor, highlight, dim, selected, marked, from, delay = 0 } = props;
  const s = CARD_SIZES[size];
  const initial = from
    ? { x: from.x, y: from.y, opacity: 0, scale: 0.35, rotate: -25 }
    : { y: -28, opacity: 0, scale: 0.7 };

  const suit = card ? (card[1] as keyof typeof SUIT_SYMBOL) : 's';
  const color = (fourColor ? FOUR_COLOR : TWO_COLOR)[suit];
  const rank = card ? (card[0] === 'T' ? '10' : card[0]) : '';
  const face = card && (card[0] in FACE) ? FACE[card[0] as keyof typeof FACE] : null;
  const lift = selected ? -14 : highlight ? -7 : marked ? -4 : 0;
  const Tag = props.onClick ? motion.button : motion.div;

  return (
    <Tag
      type={props.onClick ? 'button' : undefined}
      onClick={props.onClick}
      aria-label={props.onClick && card ? `Card ${rank}${SUIT_SYMBOL[suit]}` : undefined}
      className={`relative block shrink-0 ${s.box} ${props.onClick ? 'cursor-pointer' : ''} ${props.className ?? ''}`}
      style={{ perspective: 800 }}
      layout={props.layout ? 'position' : undefined}
      initial={initial}
      animate={{ x: 0, y: lift, opacity: dim ? 0.35 : 1, scale: 1, rotate: 0 }}
      exit={{ y: -50, opacity: 0, scale: 0.6, rotate: 18, transition: { duration: 0.35 } }}
      whileHover={props.onClick ? { y: lift - 4 } : undefined}
      transition={{ type: 'spring', stiffness: 280, damping: 24, delay }}
    >
      <motion.div
        className="absolute inset-0"
        style={{ transformStyle: 'preserve-3d' }}
        initial={{ rotateY: 180 }}
        animate={{ rotateY: card ? 0 : 180 }}
        transition={{ duration: 0.5, delay: delay + 0.15, ease: [0.3, 1.3, 0.6, 1] }}
      >
        {/* Front */}
        <div
          className={`card-face backface-hidden absolute inset-0 overflow-hidden border border-black/10 shadow-card ${s.box} ${
            highlight ? 'ring-[3px] ring-gold-400 shadow-glow' : selected ? 'ring-[3px] ring-sky-400' : ''
          }`}
          style={{ color }}
        >
          <div className="absolute left-[7%] top-[4%] flex flex-col items-center leading-none">
            <span className={`font-black tracking-tighter ${s.rank}`}>{rank}</span>
            <span className={`-mt-px ${s.suit}`}>{card ? SUIT_SYMBOL[suit] : ''}</span>
          </div>
          {s.corner && (
            <div className="absolute bottom-[4%] right-[7%] flex rotate-180 flex-col items-center leading-none">
              <span className={`font-black tracking-tighter ${s.rank}`}>{rank}</span>
              <span className={`-mt-px ${s.suit}`}>{card ? SUIT_SYMBOL[suit] : ''}</span>
            </div>
          )}
          <span
            className={`absolute leading-none ${s.pip} ${s.corner ? 'left-1/2 top-1/2 -translate-x-1/2 -translate-y-[42%]' : 'bottom-[6%] right-[8%]'}`}
            style={face ? { textShadow: `0 0 1px ${color}` } : undefined}
          >
            {card ? (face && s.corner ? face : SUIT_SYMBOL[suit]) : ''}
          </span>
          {face && s.corner && (
            <div className="pointer-events-none absolute inset-[16%] rounded-[3px] border" style={{ borderColor: `${color}33` }} />
          )}
          {marked && (
            <div className="absolute inset-0 flex items-center justify-center bg-rose-600/55 text-3xl font-black text-white">✕</div>
          )}
        </div>
        {/* Back */}
        <div
          className={`card-back backface-hidden absolute inset-0 border-[2px] border-white/85 shadow-card ${s.box}`}
          style={{ transform: 'rotateY(180deg)' }}
        >
          <div className="absolute inset-[10%] rounded-[3px] border border-gold-300/40" />
        </div>
      </motion.div>
    </Tag>
  );
}
