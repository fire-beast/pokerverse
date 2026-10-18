'use client';

import { AnimatePresence } from 'framer-motion';
import type { Card, GameModeId } from '@pokerverse/shared';
import { PlayingCard } from './PlayingCard';

export const LINE_COLORS = ['#38bdf8', '#c084fc', '#fb923c'] as const;

/** What tapping my cards does right now. */
export type HandInteraction =
  | { kind: 'discard'; selected: Card | null; onPick: (c: Card) => void }
  | { kind: 'arrange'; order: Card[]; selected: number | null; onTap: (index: number) => void };

export function LineTag({ line, className = '' }: { line: number; className?: string }) {
  return (
    <span
      className={`inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-black text-navy-950 ${className}`}
      style={{ background: LINE_COLORS[line] }}
    >
      {line + 1}
    </span>
  );
}

/** The viewer's own cards, at the bottom seat. */
export function MyHand(props: {
  cards: (Card | null)[];
  mode: GameModeId;
  handNo: number;
  fourColor: boolean;
  highlight: Set<Card>;
  showdown: boolean;
  toCenter: { x: number; y: number };
  interaction: HandInteraction | null;
}) {
  const { interaction, highlight, showdown } = props;
  const cards = interaction?.kind === 'arrange' ? interaction.order : props.cards;

  const card = (c: Card | null, i: number, size: 'md' | 'lg') => (
    <PlayingCard
      key={c ? `${props.handNo}-${c}` : `${props.handNo}-${i}`}
      card={c}
      size={size}
      fourColor={props.fourColor}
      from={props.toCenter}
      delay={i * 0.08}
      highlight={!!c && highlight.has(c)}
      dim={showdown && !!c && !highlight.has(c)}
      layout={props.mode === 'three-lines'}
      selected={interaction?.kind === 'arrange' && interaction.selected === i}
      marked={interaction?.kind === 'discard' && interaction.selected === c}
      onClick={
        !c || !interaction ? undefined
        : interaction.kind === 'discard' ? () => interaction.onPick(c)
        : () => interaction.onTap(i)
      }
    />
  );

  if (props.mode === 'three-lines' && cards.length === 6) {
    return (
      <div className="flex items-end gap-2.5 sm:gap-4">
        {[0, 1, 2].map((line) => (
          <div key={line} className="flex flex-col items-center gap-1">
            <div className="flex gap-0.5">{[0, 1].map((k) => card(cards[line * 2 + k], line * 2 + k, 'md'))}</div>
            <span className="h-1.5 w-full rounded-full" style={{ background: LINE_COLORS[line], boxShadow: `0 0 10px ${LINE_COLORS[line]}` }} />
          </div>
        ))}
      </div>
    );
  }

  const size = cards.length <= 2 ? 'lg' : 'md';
  return (
    <div className={`flex items-end ${cards.length > 2 ? 'gap-1' : 'gap-1.5'}`}>
      <AnimatePresence initial={false}>{cards.map((c, i) => card(c, i, size))}</AnimatePresence>
    </div>
  );
}

/** Opponents' cards next to their avatar: a fan of backs, or the shown hand. */
export function OpponentCards(props: {
  cards: (Card | null)[];
  mode: GameModeId;
  handNo: number;
  fourColor: boolean;
  highlight: Set<Card>;
  showdown: boolean;
  toCenter: { x: number; y: number };
}) {
  const { cards } = props;
  const known = cards.some(Boolean);

  // 3 Lines showdown: three rows of pairs, colour-coded.
  if (known && props.mode === 'three-lines' && cards.length === 6) {
    return (
      <div className="flex flex-col gap-0.5 rounded-lg bg-black/40 p-0.5">
        {[0, 1, 2].map((line) => (
          <div key={line} className="flex items-center gap-0.5">
            <span className="h-full w-1 self-stretch rounded-full" style={{ background: LINE_COLORS[line] }} />
            {[0, 1].map((k) => {
              const c = cards[line * 2 + k];
              return (
                <PlayingCard
                  key={`${props.handNo}-${line}-${k}`}
                  card={c}
                  size="xs"
                  fourColor={props.fourColor}
                  highlight={!!c && props.highlight.has(c)}
                  dim={props.showdown && !!c && !props.highlight.has(c)}
                />
              );
            })}
          </div>
        ))}
      </div>
    );
  }

  const many = cards.length > 2;
  const mid = (cards.length - 1) / 2;
  return (
    <div className="flex">
      {cards.map((c, i) => (
        // Fanned out a little around the middle card.
        <span
          key={`${props.handNo}-${i}`}
          className={i === 0 ? '' : many && !known ? '-ml-4' : '-ml-3'}
          style={{ transform: `rotate(${(i - mid) * (many ? 7 : 9)}deg) translateY(${Math.abs(i - mid) * 1.5}px)` }}
        >
          <PlayingCard
            card={c}
            size={many && !known ? 'xs' : 'sm'}
            fourColor={props.fourColor}
            from={props.toCenter}
            delay={i * 0.08}
            highlight={!!c && props.highlight.has(c)}
            dim={props.showdown && !!c && !props.highlight.has(c)}
          />
        </span>
      ))}
    </div>
  );
}
