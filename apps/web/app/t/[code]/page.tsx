'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { MAX_BUYIN_BB, MIN_BUYIN_BB, type ChatMessage, type PlayerAction, type TableView } from '@pokerverse/shared';
import { ActionBar } from '@/components/ActionBar';
import { ChatPanel } from '@/components/ChatPanel';
import { PokerTable } from '@/components/PokerTable';
import { SitDialog } from '@/components/SitDialog';
import { getSocket, getToken, request } from '@/lib/client';
import { chips } from '@/lib/format';
import { setFourColor, toast, useApp, useSession } from '@/lib/store';

function useTable(code: string) {
  const [view, setView] = useState<TableView | null>(null);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [bubbles, setBubbles] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!getToken()) return;
    const s = getSocket();
    const join = () =>
      request<{ view: TableView; chat: ChatMessage[] }>('table:join', { code })
        .then((r) => {
          setView(r.view);
          setChat(r.chat);
          setError(null);
        })
        .catch((e) => setError(e.message));
    const onState = (v: TableView) => v.code === code && setView(v);
    const onChat = (m: ChatMessage & { code: string }) => {
      if (m.code !== code) return;
      setChat((c) => [...c.slice(-99), m]);
      setBubbles((b) => ({ ...b, [m.userId]: m.text }));
      setTimeout(() => setBubbles((b) => (b[m.userId] === m.text ? { ...b, [m.userId]: '' } : b)), 4000);
    };
    s.on('connect', join);
    s.on('table:state', onState);
    s.on('chat:message', onChat);
    if (s.connected) join();
    return () => {
      s.off('connect', join);
      s.off('table:state', onState);
      s.off('chat:message', onChat);
      s.emit('table:unwatch', { code });
    };
  }, [code]);

  return { view, chat, error, bubbles };
}

function TablePage({ code }: { code: string }) {
  const router = useRouter();
  const params = useSearchParams();
  useSession();
  const app = useApp();
  const { view, chat, error, bubbles } = useTable(code);
  const [sitSeat, setSitSeat] = useState<number | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [seenChat, setSeenChat] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const autoSat = useRef(false);

  useEffect(() => {
    if (!getToken()) router.replace(`/?next=/t/${code}`);
  }, [router, code]);

  useEffect(() => {
    if (chatOpen) setSeenChat(chat.length);
  }, [chatOpen, chat.length]);

  const sit = useCallback(
    async (seat: number, buyIn: number) => {
      try {
        await request('table:sit', { code, seat, buyIn });
        setSitSeat(null);
      } catch (e) {
        toast((e as Error).message);
      }
    },
    [code],
  );

  // Quick Play / new private table: sit automatically at the first free seat.
  useEffect(() => {
    if (autoSat.current || params.get('autosit') !== '1' || !view || view.mySeat !== null || app.chips === null) return;
    autoSat.current = true;
    const free = view.seats.findIndex((s) => s === null);
    if (free < 0) return;
    const buyIn = Math.min(MAX_BUYIN_BB * view.bb, app.chips);
    if (buyIn < MIN_BUYIN_BB * view.bb) setSitSeat(free);
    else sit(free, buyIn);
    router.replace(`/t/${code}`);
  }, [view, app.chips, params, sit, router, code]);

  const act = (action: PlayerAction) => {
    if (!view?.hand) return;
    request('table:action', { code, handNo: view.hand.handNo, action }).catch((e) => toast(e.message));
  };

  async function leave() {
    if (view?.mySeat !== null && view?.mySeat !== undefined) await request('table:leave', { code }).catch(() => {});
    router.push('/lobby');
  }

  async function share() {
    const url = `${window.location.origin}/t/${code}`;
    const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
    if (nav.share && /Mobi|Android/i.test(navigator.userAgent)) {
      await nav.share({ title: 'Join my PokerVerse table', text: `Table code ${code}`, url }).catch(() => {});
    } else {
      await navigator.clipboard.writeText(url).then(() => toast('Invite link copied!'), () => toast(url));
    }
  }

  if (error) {
    return (
      <main className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-5xl">🃏</p>
        <p className="text-xl font-bold">{error}</p>
        <Link href="/lobby" className="btn-gold">Back to lobby</Link>
      </main>
    );
  }

  if (!view) {
    return <main className="flex min-h-[100dvh] items-center justify-center text-white/60">Joining table {code}…</main>;
  }

  const hand = view.hand;
  const mySeat = view.mySeat;
  const me = mySeat !== null ? hand?.players.find((p) => p.seat === mySeat && p.id === view.seats[mySeat]?.userId) : undefined;
  const mySeatView = mySeat !== null ? view.seats[mySeat] : null;
  const myTurn = !!(hand?.legal && me && hand.toAct === mySeat);
  const unread = chat.length - seenChat;

  return (
    <main className="mx-auto flex h-[100dvh] max-w-6xl flex-col overflow-hidden">
      {/* Header */}
      <header className="z-40 flex items-center gap-2 px-3 pb-1 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <button onClick={leave} className="btn-ghost rounded-xl px-3 py-2 text-sm">
          ← {mySeat !== null ? 'Leave' : 'Lobby'}
        </button>
        <button onClick={share} className="min-w-0 flex-1 text-center">
          <p className="truncate text-sm font-black">{view.name}</p>
          <p className="text-[11px] text-white/50">
            {chips(view.sb)}/{chips(view.bb)} · code <span className="font-mono font-bold text-gold-300">{view.code}</span> · tap to invite
          </p>
        </button>
        <button onClick={() => setChatOpen(true)} className="btn-ghost relative rounded-xl px-3 py-2 text-lg" aria-label="Chat">
          💬
          {unread > 0 && !chatOpen && (
            <span className="absolute -right-1 -top-1 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-rose-500 px-1 text-[11px] font-bold">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </button>
        <div className="relative">
          <button onClick={() => setMenuOpen((o) => !o)} className="btn-ghost rounded-xl px-3 py-2 text-lg" aria-label="Menu">
            ⋯
          </button>
          {menuOpen && (
            <div className="glass absolute right-0 top-12 z-50 flex w-56 flex-col rounded-2xl bg-navy-900/95 p-2 text-sm" onClick={() => setMenuOpen(false)}>
              <button className="rounded-xl px-3 py-2 text-left hover:bg-white/10" onClick={() => setFourColor(!app.fourColor)}>
                {app.fourColor ? '✓ ' : ''}4-colour deck
              </button>
              {mySeatView && (
                <button
                  className="rounded-xl px-3 py-2 text-left hover:bg-white/10"
                  onClick={() => request(mySeatView.sittingOut ? 'table:sitIn' : 'table:sitOut', { code }).catch((e) => toast(e.message))}
                >
                  {mySeatView.sittingOut ? "I'm back" : 'Sit out next hand'}
                </button>
              )}
              <button className="rounded-xl px-3 py-2 text-left hover:bg-white/10" onClick={share}>Invite friends</button>
            </div>
          )}
        </div>
      </header>

      {!app.connected && (
        <div className="z-40 mx-auto rounded-full bg-rose-600/90 px-3 py-0.5 text-xs font-bold">Reconnecting…</div>
      )}

      {/* Table */}
      <div className="relative min-h-0 flex-1 px-1">
        <PokerTable view={view} fourColor={app.fourColor} onSit={(s) => setSitSeat(s)} bubbles={bubbles} />
      </div>

      {/* Bottom bar */}
      <footer className="z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2">
        {hand?.myHands && me && !me.folded && (
          <p className="mb-1 text-center text-xs font-semibold text-gold-200/80">{hand.myHands[0]}</p>
        )}
        {myTurn && hand && me ? (
          <ActionBar key={`${hand.handNo}-${hand.street}-${hand.currentBet}`} hand={hand} legal={hand.legal!} me={me} bb={view.bb} onAct={act} />
        ) : (
          <div className="glass flex min-h-[3.5rem] items-center justify-between gap-3 rounded-2xl px-4 py-2 text-sm">
            {mySeatView ? (
              mySeatView.sittingOut ? (
                <>
                  <span className="text-white/70">You&apos;re sitting out</span>
                  <button className="btn-gold px-4 py-2" onClick={() => request('table:sitIn', { code }).catch((e) => toast(e.message))}>
                    I&apos;m back
                  </button>
                </>
              ) : (
                <>
                  <span className="text-white/70">
                    {!hand ? 'Waiting for players to join…' : me && !me.folded && hand.phase !== 'complete' ? 'Waiting for your turn…' : 'Waiting for the next hand…'}
                  </span>
                  <button className="btn-ghost px-3 py-2 text-xs" onClick={() => request('table:sitOut', { code }).catch((e) => toast(e.message))}>
                    Sit out
                  </button>
                </>
              )
            ) : (
              <>
                <span className="text-white/70">Spectating — tap an empty seat to play</span>
                <span className="font-bold text-gold-300">🪙 {app.chips === null ? '—' : chips(app.chips)}</span>
              </>
            )}
          </div>
        )}
      </footer>

      <SitDialog
        open={sitSeat !== null}
        seat={sitSeat}
        bb={view.bb}
        balance={app.chips ?? 0}
        onClose={() => setSitSeat(null)}
        onConfirm={(buyIn) => sit(sitSeat!, buyIn)}
      />
      <ChatPanel
        open={chatOpen}
        onClose={() => setChatOpen(false)}
        messages={chat}
        myId={app.profile?.id}
        onSend={(text) => request('chat:send', { code, text }).then(() => {}, (e) => toast(e.message))}
      />
    </main>
  );
}

export default function Page({ params }: { params: { code: string } }) {
  return (
    <Suspense>
      <TablePage code={params.code.toUpperCase()} />
    </Suspense>
  );
}
