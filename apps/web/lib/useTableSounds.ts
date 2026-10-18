'use client';

import { useEffect, useRef } from 'react';
import type { TableView } from '@pokerverse/shared';
import { setSoundEnabled, sfx } from './sound';

/** Plays sound effects by diffing consecutive table snapshots. */
export function useTableSounds(view: TableView | null, muted: boolean) {
  const prev = useRef<TableView | null>(null);

  useEffect(() => setSoundEnabled(!muted), [muted]);

  useEffect(() => {
    const before = prev.current;
    prev.current = view;
    const h = view?.hand;
    if (!view || !h || !before) return;
    const ph = before.hand;

    if (!ph || ph.handNo !== h.handNo) {
      sfx.shuffle();
      const dealt = h.players.reduce((a, p) => a + p.cards.length, 0);
      setTimeout(() => {
        for (let i = 0; i < Math.min(dealt, 12); i++) sfx.deal(i);
      }, 350);
      return;
    }

    const count = (b: string[][]) => b.reduce((a, x) => a + x.length, 0);
    const newCards = count(h.boards) - count(ph.boards);
    if (newCards > 0) setTimeout(() => {
      for (let i = 0; i < Math.min(newCards, 5); i++) sfx.flip(i);
    }, 150);

    for (const p of h.players) {
      const old = ph.players.find((x) => x.seat === p.seat);
      if (!p.lastAction || p.lastAction === old?.lastAction) continue;
      if (p.lastAction === 'Fold') sfx.fold();
      else if (p.lastAction === 'Check') sfx.check();
      else if (p.lastAction === 'All-in') sfx.allIn();
      else sfx.chips();
    }

    const me = view.mySeat;
    if (me !== null && h.toAct === me && h.legal && ph.toAct !== me) sfx.turn();
    if (me !== null && h.decisionId && h.decisionId !== ph.decisionId && h.decisionPending?.includes(me)) sfx.pop();

    if (h.result && !ph.result) {
      if (me !== null && (h.result.payouts[me] ?? 0) > 0) setTimeout(() => sfx.win(), 400);
      else setTimeout(() => sfx.chips(5), 400);
    }
  }, [view]);
}
