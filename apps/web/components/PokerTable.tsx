'use client';

import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { Card, TableView } from '@pokerverse/shared';
import { chips, shortChips } from '@/lib/format';
import { PlayingCard } from './PlayingCard';
import { Seat } from './Seat';

function ChipStack({ n = 3 }: { n?: number }) {
  const colors = ['#e11d48', '#2563eb', '#f8c94a', '#10a566'];
  return (
    <span className="relative inline-block h-4 w-4">
      {Array.from({ length: n }, (_, i) => (
        <span
          key={i}
          className="absolute left-0 h-4 w-4 rounded-full border-2 border-dashed border-white/80"
          style={{ top: -i * 3, background: colors[i % colors.length], boxShadow: '0 1px 2px rgba(0,0,0,.6)' }}
        />
      ))}
    </span>
  );
}

/** Keeps a stable local deadline per turn so the ring doesn't restart on every update. */
function useTurnClock(view: TableView) {
  const ref = useRef<{ key: string; deadline: number } | null>(null);
  const t = view.turn;
  if (!t || !view.hand) {
    ref.current = null;
    return null;
  }
  const key = `${view.hand.handNo}:${t.seat}:${view.hand.street}`;
  const deadline = Date.now() + t.msLeft;
  if (!ref.current || ref.current.key !== key || Math.abs(ref.current.deadline - deadline) > 1500) {
    ref.current = { key, deadline };
  }
  const msLeft = Math.max(0, ref.current.deadline - Date.now());
  return { seat: t.seat, key: `${ref.current.key}:${ref.current.deadline}`, msLeft, msTotal: t.msTotal };
}

export function PokerTable(props: {
  view: TableView;
  fourColor: boolean;
  onSit: (seat: number) => void;
  bubbles: Record<string, string>;
}) {
  const { view, fourColor } = props;
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 360, h: 560 });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const portrait = size.h > size.w * 1.05;
  const g = portrait ? { rx: 37, ry: 39 } : { rx: 42, ry: 36 };
  const N = view.maxSeats;
  const anchor = view.mySeat ?? 0;
  const angle = (seat: number) => Math.PI / 2 + (((seat - anchor + N) % N) * 2 * Math.PI) / N;
  const pt = (seat: number, f = 1, off = 0) => ({
    x: 50 + g.rx * f * Math.cos(angle(seat) + off),
    y: 50 + g.ry * f * Math.sin(angle(seat) + off),
  });
  const potY = 42;
  const toPx = (dxPct: number, dyPct: number) => ({ x: (dxPct / 100) * size.w, y: (dyPct / 100) * size.h });

  const hand = view.hand;
  const result = hand?.result ?? null;
  const showdown = result?.endedBy === 'showdown';
  const players = useMemo(() => new Map(hand?.players.map((p) => [p.seat, p]) ?? []), [hand]);
  const clock = useTurnClock(view);

  // Cards to highlight: the best 5 of every pot winner.
  const highlight = useMemo(() => {
    const set = new Set<Card>();
    if (!result || result.endedBy !== 'showdown') return set;
    for (const pot of result.pots) for (const w of pot.winners) result.shown[w]?.hands[0]?.cards.forEach((c) => set.add(c));
    return set;
  }, [result]);

  const board = hand?.boards[0] ?? [];
  const street = hand?.street ?? 'preflop';

  return (
    <div ref={ref} className="relative h-full w-full select-none">
      {/* Felt */}
      <div
        className={`absolute rounded-[999px] shadow-felt ${portrait ? 'inset-x-[12%] inset-y-[9%]' : 'inset-x-[9%] inset-y-[13%]'}`}
        style={{ background: 'radial-gradient(ellipse at 50% 40%, #13b773 0%, #0b8553 35%, #065a37 70%, #03311f 100%)' }}
      >
        <div className="absolute inset-[6%] rounded-[999px] border border-white/10" />
        <div className="absolute inset-0 flex items-center justify-center">
          <span className={`font-black tracking-tight text-white/[0.07] ${portrait ? 'mt-40 text-3xl' : 'mt-28 text-4xl'}`}>PokerVerse</span>
        </div>
      </div>

      {/* Pot + board + result */}
      <div className="absolute left-1/2 top-[50%] z-10 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-2">
        <div className="h-7">
          <AnimatePresence>
            {hand && hand.pot > 0 && !result && (
              <motion.div
                key="pot"
                initial={{ opacity: 0, scale: 0.6 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.6 }}
                className="flex items-center gap-2 rounded-full bg-black/45 px-3 py-1 text-sm font-black text-gold-300 shadow-lg"
              >
                <ChipStack /> Pot {chips(hand.pot)}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <div className="flex h-[3.9rem] gap-1 sm:h-20 sm:gap-1.5">
          {board.map((c, i) => (
            <PlayingCard
              key={`${hand!.handNo}-b${i}`}
              card={c}
              size="md"
              fourColor={fourColor}
              delay={i < 3 ? i * 0.12 : 0}
              highlight={showdown && highlight.has(c)}
              dim={showdown && !highlight.has(c)}
            />
          ))}
        </div>
        <div className="flex min-h-[2.5rem] flex-col items-center">
          <AnimatePresence mode="wait">
            {result ? (
              <motion.div
                key={`res-${hand!.handNo}`}
                initial={{ opacity: 0, y: 8, scale: 0.9 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0 }}
                className="flex flex-col items-center gap-0.5"
              >
                {result.pots.map((pot, i) => (
                  <p key={i} className="rounded-full bg-black/55 px-3 py-0.5 text-center text-xs font-bold text-white sm:text-sm">
                    {result.pots.length > 1 && <span className="text-white/60">{i === 0 ? 'Main' : `Side ${i}`}: </span>}
                    <span className="text-gold-300">
                      {pot.winners.map((w) => view.seats[w]?.nickname ?? 'Player').join(' & ')}
                    </span>{' '}
                    {pot.winners.length > 1 ? 'split' : 'wins'} {shortChips(pot.amount)}
                    {pot.handName && <span className="text-white/70"> · {pot.handName}</span>}
                  </p>
                ))}
              </motion.div>
            ) : !hand ? (
              <motion.p key="wait" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="rounded-full bg-black/40 px-3 py-1 text-sm text-white/70">
                {view.nextHandInMs !== null ? 'Shuffling up…' : 'Waiting for players…'}
              </motion.p>
            ) : null}
          </AnimatePresence>
        </div>
      </div>

      {/* Bets in front of seats (fly to the pot when the street ends) */}
      <AnimatePresence>
        {hand?.players
          .filter((p) => p.bet > 0)
          .map((p) => {
            // The bottom seat's big cards would cover its bet, so put that bet beside them.
            const b =
              Math.sin(angle(p.seat)) > 0.95
                ? { x: 50 - (110 / Math.max(size.w, 1)) * 100, y: pt(p.seat, 0.8).y }
                : pt(p.seat, 0.6);
            const to = toPx(50 - b.x, potY - b.y);
            return (
              <motion.div
                key={`${hand.handNo}-${street}-${p.seat}`}
                className="absolute z-20 h-0 w-0"
                style={{ left: `${b.x}%`, top: `${b.y}%` }}
                initial={{ opacity: 0, scale: 0.5 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ x: to.x, y: to.y, opacity: 0, scale: 0.6, transition: { duration: 0.45, ease: 'easeIn' } }}
              >
                <span className="absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-black/55 py-0.5 pl-1 pr-2 text-xs font-black text-white shadow">
                  <ChipStack n={2} />
                  {shortChips(p.bet)}
                </span>
              </motion.div>
            );
          })}
      </AnimatePresence>

      {/* Chips flying to winners */}
      <AnimatePresence>
        {result &&
          Object.entries(result.payouts).map(([seat, amount]) => {
            const s = pt(Number(seat), 0.85);
            const to = toPx(s.x - 50, s.y - potY);
            return (
              <motion.div
                key={`${hand!.handNo}-win-${seat}`}
                className="absolute z-30 h-0 w-0"
                style={{ left: '50%', top: `${potY}%` }}
                initial={{ x: 0, y: 0, opacity: 1, scale: 1.3 }}
                animate={{ x: to.x, y: to.y, opacity: [1, 1, 0], scale: 1 }}
                transition={{ duration: 0.9, delay: 0.35, ease: 'easeInOut' }}
              >
                <span className="absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-gold-400 px-2 py-0.5 text-xs font-black text-navy-950 shadow-glow">
                  <ChipStack /> +{shortChips(amount)}
                </span>
              </motion.div>
            );
          })}
      </AnimatePresence>

      {/* Dealer button */}
      {hand && (
        <motion.div
          className="absolute z-20 h-0 w-0"
          initial={false}
          animate={{ left: `${pt(hand.button, 0.68, 0.42).x}%`, top: `${pt(hand.button, 0.68, 0.42).y}%` }}
          transition={{ type: 'spring', stiffness: 120, damping: 18 }}
        >
          <span className="absolute flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-slate-300 bg-white text-[11px] font-black text-navy-950 shadow-lg">
            D
          </span>
        </motion.div>
      )}

      {/* Seats */}
      {view.seats.map((seat, i) => {
        const pos = pt(i);
        const isMe = view.mySeat === i;
        const bottom = Math.sin(angle(i)) > 0.95;
        const toCenter = toPx(50 - pos.x, 50 - pos.y);
        const player = players.get(i);
        const shownName = result?.shown[i]?.hands[0]?.name ?? null;
        return (
          <div
            key={i}
            className="absolute z-30"
            style={
              bottom
                ? { left: `${pos.x}%`, bottom: '1%', transform: 'translateX(-50%)' }
                : { left: `${pos.x}%`, top: `${pos.y}%`, transform: 'translate(-50%, -50%)' }
            }
          >
            <Seat
              seat={seat}
              player={player && seat && player.id === seat.userId ? player : undefined}
              isMe={isMe}
              handNo={hand?.handNo ?? 0}
              turn={clock && clock.seat === i ? clock : null}
              won={result?.payouts[i] ?? 0}
              handName={shownName}
              highlightCards={highlight}
              showdown={showdown}
              fourColor={fourColor}
              canSit={view.mySeat === null}
              onSit={() => props.onSit(i)}
              toCenter={toCenter}
              cardsSide={pos.x > 55 ? 'left' : 'right'}
              bubble={seat ? props.bubbles[seat.userId] ?? null : null}
            />
          </div>
        );
      })}
    </div>
  );
}
