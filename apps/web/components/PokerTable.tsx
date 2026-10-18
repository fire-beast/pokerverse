'use client';

import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { GAME_MODES, type Card, type HandResultView, type TableView } from '@pokerverse/shared';
import { chips, formatLines, shortChips } from '@/lib/format';
import { ChipPile } from './Chips';
import { LINE_COLORS, LineTag, type HandInteraction } from './HandCards';
import { PlayingCard, type CardSize } from './PlayingCard';
import { Seat } from './Seat';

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

/** Cards to light up at showdown: each pot's (or each line's) winning 5. */
function winningCards(result: HandResultView | null): Set<Card> {
  const set = new Set<Card>();
  if (!result || result.endedBy !== 'showdown') return set;
  for (const pot of result.pots) {
    if (pot.lineWinners) {
      pot.lineWinners.forEach((ws, line) => ws.forEach((w) => result.shown[w]?.hands[line]?.cards.forEach((c) => set.add(c))));
    } else {
      for (const w of pot.winners) result.shown[w]?.hands[0]?.cards.forEach((c) => set.add(c));
    }
  }
  return set;
}

function BoardRow(props: {
  cards: Card[];
  size: CardSize;
  handNo: number;
  board: number;
  fourColor: boolean;
  highlight: Set<Card>;
  showdown: boolean;
}) {
  const slot = { md: 'w-11 h-[3.9rem] sm:w-14 sm:h-20 rounded-lg', boardSm: 'w-[2.15rem] h-[3rem] rounded-md' }[props.size as string]
    ?? 'w-[2.15rem] h-[3rem] sm:w-11 sm:h-[3.9rem] rounded-md sm:rounded-lg';
  return (
    <div className="flex gap-1 sm:gap-1.5">
      {Array.from({ length: 5 }, (_, i) => {
        const c = props.cards[i];
        return c ? (
          <PlayingCard
            key={`${props.handNo}-b${props.board}-${i}`}
            card={c}
            size={props.size}
            fourColor={props.fourColor}
            delay={(i < 3 ? i * 0.12 : 0) + props.board * 0.18}
            highlight={props.showdown && props.highlight.has(c)}
            dim={props.showdown && !props.highlight.has(c)}
          />
        ) : (
          <div key={`slot-${i}`} className={`${slot} shrink-0 border border-white/10 bg-black/10`} />
        );
      })}
    </div>
  );
}

/** Particles + banner when the viewer wins. */
function WinBurst({ amount }: { amount: number }) {
  const bits = useMemo(
    () =>
      Array.from({ length: 26 }, (_, i) => ({
        a: (i / 26) * Math.PI * 2 + Math.random() * 0.3,
        d: 90 + Math.random() * 120,
        s: ['♠', '♥', '♦', '♣', '🪙', '✦'][i % 6],
        r: Math.random() * 360,
      })),
    [],
  );
  return (
    <div className="pointer-events-none absolute left-1/2 top-1/2 z-50">
      {bits.map((b, i) => (
        <motion.span
          key={i}
          className={`absolute text-xl ${b.s === '♥' || b.s === '♦' ? 'text-rose-400' : 'text-gold-300'}`}
          initial={{ x: 0, y: 0, opacity: 1, scale: 0.4, rotate: 0 }}
          animate={{ x: Math.cos(b.a) * b.d, y: Math.sin(b.a) * b.d + 40, opacity: 0, scale: 1.2, rotate: b.r }}
          transition={{ duration: 1.6, ease: 'easeOut', delay: 0.3 }}
        >
          {b.s}
        </motion.span>
      ))}
      <motion.div
        initial={{ scale: 0.3, opacity: 0, y: -40 }}
        animate={{ scale: [0.3, 1.15, 1], opacity: [0, 1, 1, 0], y: -40 }}
        transition={{ duration: 2.4, times: [0, 0.2, 0.8, 1], delay: 0.2 }}
        className="absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap text-center"
      >
        <p className="font-display text-3xl font-black text-gold-gradient drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)] sm:text-4xl">YOU WIN</p>
        <p className="text-lg font-black text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">+{chips(amount)}</p>
      </motion.div>
    </div>
  );
}

export function PokerTable(props: {
  view: TableView;
  fourColor: boolean;
  onSit: (seat: number) => void;
  bubbles: Record<string, string>;
  interaction: HandInteraction | null;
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

  const multi = view.mode === 'three-lines';
  const portrait = size.h > size.w * 1.05;
  const g = portrait ? { rx: multi ? 39 : 37, ry: 40 } : { rx: 43, ry: 37 };
  const N = view.maxSeats;
  const anchor = view.mySeat ?? 0;
  const angle = (seat: number) => Math.PI / 2 + (((seat - anchor + N) % N) * 2 * Math.PI) / N;
  const pt = (seat: number, f = 1, off = 0) => ({
    x: 50 + g.rx * f * Math.cos(angle(seat) + off),
    y: 50 + g.ry * f * Math.sin(angle(seat) + off),
  });
  const compact = size.h < 600;
  const potY = multi ? (portrait ? 26 : 50) : 38;
  const potX = multi && !portrait ? 34 : 50;
  const toPx = (dxPct: number, dyPct: number) => ({ x: (dxPct / 100) * size.w, y: (dyPct / 100) * size.h });

  const hand = view.hand;
  const result = hand?.result ?? null;
  const showdown = result?.endedBy === 'showdown';
  const players = useMemo(() => new Map(hand?.players.map((p) => [p.seat, p]) ?? []), [hand]);
  const clock = useTurnClock(view);
  const highlight = useMemo(() => winningCards(result), [result]);
  const mainPot = result?.pots[0];
  const street = hand?.street ?? 'preflop';
  const myWin = view.mySeat !== null ? result?.payouts[view.mySeat] ?? 0 : 0;
  const mode = GAME_MODES[view.mode];

  const seatLabel = (seat: number): string | null => {
    if (!showdown) return null;
    if (multi) {
      const pts = result!.pots.find((p) => p.points && seat in p.points)?.points?.[seat];
      return pts === undefined ? null : formatLines(pts);
    }
    return result!.shown[seat]?.hands[0]?.name ?? null;
  };

  return (
    <div ref={ref} className="relative h-full w-full select-none">
      {/* Rail, trim and felt */}
      <div className={`table-rail absolute rounded-[999px] ${portrait ? 'inset-x-[8%] inset-y-[6%]' : 'inset-x-[6%] inset-y-[10%]'}`}>
        <div className="table-trim absolute inset-[9px] rounded-[999px] p-[2px] sm:inset-[13px]">
          <div className="table-felt relative h-full w-full overflow-hidden rounded-[999px]">
            <div className="table-glow absolute inset-0" />
            <div className="absolute inset-[7%] rounded-[999px] border-2 border-white/[0.09]" />
            <div className={`absolute inset-x-0 flex flex-col items-center ${multi ? 'top-[7%]' : 'bottom-[17%]'}`}>
              <span className="font-display text-xl font-black tracking-[0.2em] text-white/[0.09] sm:text-3xl">POKERVERSE</span>
              <span className="text-[10px] font-bold uppercase tracking-[0.35em] text-white/[0.12] sm:text-xs">
                {mode.name} · {view.sb}/{view.bb}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Pot */}
      <div className="absolute z-10 -translate-x-1/2 -translate-y-1/2" style={{ top: `${potY}%`, left: `${potX}%` }}>
        <AnimatePresence>
          {hand && hand.pot > 0 && !result && (
            <motion.div
              key="pot"
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.6 }}
              className="flex flex-col items-center gap-0.5"
            >
              <ChipPile amount={hand.pot} size={20} />
              <span className="chip-label text-gold-200">Pot {chips(hand.pot)}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Board(s) + result */}
      <div className={`absolute left-1/2 z-10 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-2 ${multi ? (portrait ? 'top-[53%]' : 'top-[45%]') : 'top-[52%]'}`}>
        {hand && (multi ? (
          <div className="flex flex-col gap-1 sm:gap-1.5">
            {hand.boards.map((b, i) => {
              const ws = mainPot?.lineWinners?.[i] ?? [];
              return (
                <div key={i} className="relative flex items-center gap-1.5">
                  <LineTag line={i} className="h-5 min-w-5 text-xs" />
                  <div className="rounded-lg p-0.5" style={{ boxShadow: `inset 0 0 0 1px ${LINE_COLORS[i]}55` }}>
                    <BoardRow cards={b} size={compact ? 'boardSm' : 'board'} handNo={hand.handNo} board={i} fourColor={fourColor} highlight={highlight} showdown={showdown} />
                  </div>
                  <AnimatePresence>
                    {showdown && ws.length > 0 && (
                      <motion.div
                        initial={{ opacity: 0, x: -8 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: 0.4 + i * 0.35 }}
                        className="absolute left-full ml-1 flex items-center gap-0.5 whitespace-nowrap rounded-full bg-black/60 px-1.5 py-0.5 text-sm"
                        style={{ boxShadow: `0 0 0 1px ${LINE_COLORS[i]}` }}
                      >
                        {ws.map((w) => <span key={w}>{view.seats[w]?.avatar ?? '?'}</span>)}
                        <span className="hidden text-[10px] font-semibold text-white/80 sm:inline">
                          {result!.shown[ws[0]]?.hands[i]?.name.split(',')[0]}
                        </span>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        ) : (
          <BoardRow cards={hand.boards[0]} size="md" handNo={hand.handNo} board={0} fourColor={fourColor} highlight={highlight} showdown={showdown} />
        ))}
        <div className="flex min-h-[2.5rem] flex-col items-center">
          <AnimatePresence mode="wait">
            {result ? (
              <motion.div
                key={`res-${hand!.handNo}`}
                initial={{ opacity: 0, y: 8, scale: 0.9 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ delay: multi ? 1.3 : 0.2 }}
                className="flex flex-col items-center gap-0.5"
              >
                {result.pots.map((pot, i) => (
                  <p key={i} className="rounded-full border border-gold-400/30 bg-black/65 px-3 py-0.5 text-center text-xs font-bold text-white shadow-lg sm:text-sm">
                    {result.pots.length > 1 && <span className="text-white/60">{i === 0 ? 'Main' : `Side ${i}`}: </span>}
                    <span className="text-gold-300">{pot.winners.map((w) => view.seats[w]?.nickname ?? 'Player').join(' & ')}</span>{' '}
                    {pot.winners.length > 1 ? 'split' : 'wins'} {shortChips(pot.amount)}
                    {pot.handName && <span className="text-white/70"> · {pot.handName}</span>}
                  </p>
                ))}
              </motion.div>
            ) : !hand ? (
              <motion.p key="wait" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="rounded-full bg-black/45 px-4 py-1.5 text-sm text-white/75">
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
            // The bottom seat's cards would cover its bet, so put that bet beside them.
            const b =
              Math.sin(angle(p.seat)) > 0.95
                ? { x: 50 - (130 / Math.max(size.w, 1)) * 100, y: pt(p.seat, 0.78).y }
                : pt(p.seat, multi ? 0.76 : 0.58);
            const to = toPx(potX - b.x, potY - b.y);
            return (
              <motion.div
                key={`${hand.handNo}-${street}-${p.seat}`}
                className="absolute z-20 h-0 w-0"
                style={{ left: `${b.x}%`, top: `${b.y}%` }}
                initial={{ opacity: 0, scale: 0.5 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ x: to.x, y: to.y, opacity: 0, scale: 0.6, transition: { duration: 0.45, ease: 'easeIn' } }}
              >
                <span className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center">
                  <ChipPile amount={p.bet} size={16} max={6} />
                  <span className="chip-label -mt-0.5 text-[11px]">{shortChips(p.bet)}</span>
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
            const to = toPx(s.x - potX, s.y - potY);
            return (
              <motion.div
                key={`${hand!.handNo}-win-${seat}`}
                className="absolute z-30 h-0 w-0"
                style={{ left: `${potX}%`, top: `${potY}%` }}
                initial={{ x: 0, y: 0, opacity: 1, scale: 1.3 }}
                animate={{ x: to.x, y: to.y, opacity: [1, 1, 0], scale: 1 }}
                transition={{ duration: 0.9, delay: multi ? 1.5 : 0.4, ease: 'easeInOut' }}
              >
                <span className="absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1">
                  <ChipPile amount={amount} size={18} />
                  <span className="rounded-full bg-gold-400 px-2 py-0.5 text-xs font-black text-navy-950 shadow-glow">+{shortChips(amount)}</span>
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
          <span className="absolute flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-slate-300 bg-gradient-to-b from-white to-slate-300 text-[11px] font-black text-navy-950 shadow-[0_3px_6px_rgba(0,0,0,0.6)]">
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
        const inHand = player && seat && player.id === seat.userId ? player : undefined;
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
              player={inHand}
              isMe={isMe}
              mode={view.mode}
              handNo={hand?.handNo ?? 0}
              turn={clock && clock.seat === i ? clock : null}
              deciding={hand?.decisionPending && inHand && !inHand.folded ? hand.decisionPending.includes(i) : null}
              won={result?.payouts[i] ?? 0}
              handName={seatLabel(i)}
              highlightCards={highlight}
              showdown={showdown}
              fourColor={fourColor}
              canSit={view.mySeat === null}
              onSit={() => props.onSit(i)}
              toCenter={toCenter}
              cardsSide={pos.x > 55 ? 'left' : 'right'}
              bubble={seat ? props.bubbles[seat.userId] ?? null : null}
              interaction={isMe ? props.interaction : null}
              handBeside={isMe && !portrait && (player?.cards.length ?? 0) > 2}
            />
          </div>
        );
      })}

      <AnimatePresence>{myWin > 0 && <WinBurst key={`burst-${hand!.handNo}`} amount={myWin} />}</AnimatePresence>
    </div>
  );
}
