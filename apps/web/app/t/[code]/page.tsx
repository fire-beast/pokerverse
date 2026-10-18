'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { suggestDiscard, suggestLines } from '@pokerverse/game-engine';
import {
  GAME_MODES, MAX_BUYIN_BB, MIN_BUYIN_BB, type Card, type ChatMessage, type PlayerAction, type TableView,
} from '@pokerverse/shared';
import { ActionBar } from '@/components/ActionBar';
import { ChatPanel } from '@/components/ChatPanel';
import { DecisionBar } from '@/components/DecisionBar';
import { LineTag, type HandInteraction } from '@/components/HandCards';
import { PokerTable } from '@/components/PokerTable';
import { RulesModal } from '@/components/RulesModal';
import { SitDialog } from '@/components/SitDialog';
import { getSocket, getToken, request } from '@/lib/client';
import { chips } from '@/lib/format';
import { FELTS, setFelt, setFourColor, setMuted, toast, useApp, useSession } from '@/lib/store';
import { useTableSounds } from '@/lib/useTableSounds';

const FELT_SWATCH = { green: '#0b8553', blue: '#165ea8', crimson: '#a51d2d', purple: '#6930c3' } as const;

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

/** Local state for the discard pick / line arrangement while a decision phase runs. */
function useDecision(view: TableView | null, code: string) {
  const hand = view?.hand ?? null;
  const mySeat = view?.mySeat ?? null;
  const me = hand && mySeat !== null ? hand.players.find((p) => p.seat === mySeat && p.id === view!.seats[mySeat]?.userId) : undefined;
  const myCards = (me?.cards ?? []).filter(Boolean) as Card[];
  const phaseKey = hand?.decisionId ? `${hand.handNo}:${hand.decisionId}` : '';
  const pending = !!(phaseKey && me && !me.folded && hand!.decisionPending?.includes(mySeat!));
  const inPhase = !!(phaseKey && me && !me.folded);

  const [discard, setDiscard] = useState<Card | null>(null);
  const [order, setOrder] = useState<Card[] | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const seenKey = useRef('');

  // New phase: clear the pick, start the arrangement from the suggested split.
  useEffect(() => {
    if (seenKey.current === phaseKey) return;
    seenKey.current = phaseKey;
    setDiscard(null);
    setSelected(null);
    setOrder(hand?.decisionId === 'arrange' && myCards.length === 6 ? suggestLines(myCards) : null);
  }, [phaseKey, hand?.decisionId, myCards]);

  const suggest = () => {
    if (!hand) return;
    if (hand.decisionId === 'arrange') setOrder(suggestLines(myCards));
    else setDiscard(suggestDiscard(myCards, hand.boards[0]));
  };

  const submit = async () => {
    if (!hand || busy) return;
    const payload = hand.decisionId === 'arrange' ? order : discard;
    if (!payload) return;
    setBusy(true);
    try {
      await request('table:decide', { code, handNo: hand.handNo, payload });
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  let interaction: HandInteraction | null = null;
  if (pending && hand?.decisionId === 'arrange' && order) {
    interaction = {
      kind: 'arrange',
      order,
      selected,
      onTap: (i) => {
        if (selected === null) return setSelected(i);
        if (selected !== i) {
          const next = [...order];
          [next[selected], next[i]] = [next[i], next[selected]];
          setOrder(next);
        }
        setSelected(null);
      },
    };
  } else if (pending && hand?.decisionId?.startsWith('discard')) {
    interaction = { kind: 'discard', selected: discard, onPick: (c) => setDiscard((d) => (d === c ? null : c)) };
  }

  return {
    inPhase, pending, phaseKey, discard, interaction, suggest, submit,
    waitingFor: hand?.decisionPending?.length ?? 0,
  };
}

function TablePage({ code }: { code: string }) {
  const router = useRouter();
  const params = useSearchParams();
  useSession();
  const app = useApp();
  const { view, chat, error, bubbles } = useTable(code);
  const decision = useDecision(view, code);
  const [sitSeat, setSitSeat] = useState<number | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [seenChat, setSeenChat] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const autoSat = useRef(false);
  useTableSounds(view, app.muted);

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
    return (
      <main className="flex min-h-[100dvh] flex-col items-center justify-center gap-3 text-white/60">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-gold-400/30 border-t-gold-400" />
        Joining table {code}…
      </main>
    );
  }

  const hand = view.hand;
  const mySeat = view.mySeat;
  const me = mySeat !== null ? hand?.players.find((p) => p.seat === mySeat && p.id === view.seats[mySeat]?.userId) : undefined;
  const mySeatView = mySeat !== null ? view.seats[mySeat] : null;
  const myTurn = !!(hand?.legal && me && hand.toAct === mySeat);
  const unread = chat.length - seenChat;
  const mode = GAME_MODES[view.mode];
  const showHands = hand?.myHands && me && !me.folded && !hand.result;

  return (
    <main data-felt={app.felt} className="mx-auto flex h-[100dvh] max-w-6xl flex-col overflow-hidden">
      {/* Header */}
      <header className="z-40 flex items-center gap-2 px-3 pb-1 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <button onClick={leave} className="btn-ghost rounded-xl px-3 py-2 text-sm">
          ← {mySeat !== null ? 'Leave' : 'Lobby'}
        </button>
        <button onClick={share} className="min-w-0 flex-1 text-center">
          <p className="flex items-center justify-center gap-1.5 truncate text-sm font-black">
            <span className="rounded-md bg-gold-400/15 px-1.5 py-px text-[11px] font-bold text-gold-300 ring-1 ring-gold-400/40">
              {mode.icon} {mode.short}
            </span>
            <span className="truncate">{view.name}</span>
          </p>
          <p className="text-[11px] text-white/50">
            {chips(view.sb)}/{chips(view.bb)} · code <span className="font-mono font-bold text-gold-300">{view.code}</span> · tap to invite
          </p>
        </button>
        <button onClick={() => setRulesOpen(true)} className="btn-ghost rounded-xl px-3 py-2 text-sm font-black" aria-label="How to play">
          ?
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
            <div className="panel absolute right-0 top-12 z-50 flex w-60 flex-col bg-navy-900/95 p-2 text-sm" onClick={() => setMenuOpen(false)}>
              <button className="rounded-xl px-3 py-2 text-left hover:bg-white/10" onClick={() => setMuted(!app.muted)}>
                {app.muted ? '🔇 Sound off' : '🔊 Sound on'}
              </button>
              <button className="rounded-xl px-3 py-2 text-left hover:bg-white/10" onClick={() => setFourColor(!app.fourColor)}>
                {app.fourColor ? '✓ ' : ''}4-colour deck
              </button>
              <div className="flex items-center justify-between rounded-xl px-3 py-2" onClick={(e) => e.stopPropagation()}>
                <span>Table felt</span>
                <span className="flex gap-1.5">
                  {FELTS.map((f) => (
                    <button
                      key={f}
                      onClick={() => setFelt(f)}
                      aria-label={`${f} felt`}
                      className={`h-6 w-6 rounded-full ring-2 ${app.felt === f ? 'ring-gold-400' : 'ring-white/20'}`}
                      style={{ background: FELT_SWATCH[f] }}
                    />
                  ))}
                </span>
              </div>
              {mySeatView && (
                <button
                  className="rounded-xl px-3 py-2 text-left hover:bg-white/10"
                  onClick={() => request(mySeatView.sittingOut ? 'table:sitIn' : 'table:sitOut', { code }).catch((e) => toast(e.message))}
                >
                  {mySeatView.sittingOut ? "I'm back" : 'Sit out next hand'}
                </button>
              )}
              <button className="rounded-xl px-3 py-2 text-left hover:bg-white/10" onClick={() => setRulesOpen(true)}>How to play</button>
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
        <PokerTable view={view} fourColor={app.fourColor} onSit={(s) => setSitSeat(s)} bubbles={bubbles} interaction={decision.interaction} />
      </div>

      {/* Bottom bar */}
      <footer className="z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2">
        {decision.inPhase ? (
          <DecisionBar
            view={view}
            phaseKey={decision.phaseKey}
            pending={decision.pending}
            discard={decision.discard}
            myHands={hand?.myHands ?? null}
            waitingFor={decision.waitingFor}
            onSuggest={decision.suggest}
            onSubmit={decision.submit}
          />
        ) : (
          <>
            {showHands && (
              <div className="mb-1 flex flex-wrap justify-center gap-x-3 text-xs font-semibold text-gold-200/85">
                {hand!.myHands!.map((h, i) => (
                  <span key={i} className="flex items-center gap-1">
                    {hand!.myHands!.length > 1 && <LineTag line={i} />}
                    {h}
                  </span>
                ))}
              </div>
            )}
            {myTurn && hand && me ? (
              <ActionBar key={`${hand.handNo}-${hand.street}-${hand.currentBet}`} hand={hand} legal={hand.legal!} me={me} bb={view.bb} onAct={act} />
            ) : (
              <div className="panel flex min-h-[3.5rem] items-center justify-between gap-3 rounded-2xl px-4 py-2 text-sm">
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
                    <span className="text-white/70">Spectating. Tap an empty seat to play</span>
                    <span className="font-bold text-gold-300">🪙 {app.chips === null ? '—' : chips(app.chips)}</span>
                  </>
                )}
              </div>
            )}
          </>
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
      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} mode={view.mode} />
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
