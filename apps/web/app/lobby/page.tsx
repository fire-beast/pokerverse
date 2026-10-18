'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  GAME_MODE_IDS, GAME_MODES, MAX_SEATS, MIN_BUYIN_BB, MIN_SEATS, REFILL_BELOW, STAKES, STAKES_IDS,
  type GameModeId, type Profile, type StakesId, type TableSummary,
} from '@pokerverse/shared';
import { Logo } from '@/components/Logo';
import { Modal } from '@/components/Modal';
import { ProfileForm } from '@/components/ProfileForm';
import { RulesModal } from '@/components/RulesModal';
import { getSocket, getToken, request } from '@/lib/client';
import { chips } from '@/lib/format';
import { setState, toast, useApp, useSession } from '@/lib/store';

const MODE_STYLE: Record<GameModeId, { grad: string; glow: string }> = {
  holdem: { grad: 'from-emerald-500 via-emerald-700 to-emerald-950', glow: 'rgba(16,185,129,0.45)' },
  pineapple: { grad: 'from-amber-400 via-orange-600 to-rose-900', glow: 'rgba(251,146,60,0.45)' },
  'three-lines': { grad: 'from-sky-400 via-indigo-600 to-purple-950', glow: 'rgba(129,140,248,0.5)' },
};

function rememberMode(mode: GameModeId) {
  try {
    localStorage.setItem('pv_mode', mode);
  } catch {
    /* ignore */
  }
}

export default function LobbyPage() {
  const router = useRouter();
  useSession();
  const app = useApp();
  const [tables, setTables] = useState<TableSummary[]>([]);
  const [mode, setMode] = useState<GameModeId>('holdem');
  const [editOpen, setEditOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('pv_mode') as GameModeId | null;
      if (saved && GAME_MODE_IDS.includes(saved)) setMode(saved);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (!getToken()) {
      router.replace('/');
      return;
    }
    const s = getSocket();
    const subscribe = () => request<TableSummary[]>('lobby:subscribe').then(setTables).catch(() => {});
    s.on('connect', subscribe);
    s.on('lobby:tables', setTables);
    if (s.connected) subscribe();
    return () => {
      s.off('connect', subscribe);
      s.off('lobby:tables', setTables);
      s.emit('lobby:unsubscribe');
    };
  }, [router]);

  function pickMode(m: GameModeId) {
    setMode(m);
    rememberMode(m);
  }

  async function quickPlay() {
    setBusy(true);
    try {
      const { code } = await request<{ code: string }>('table:quickPlay', { mode });
      router.push(`/t/${code}?autosit=1`);
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  }

  async function refill() {
    try {
      const { chips: c } = await request<{ chips: number }>('wallet:refill');
      setState({ chips: c });
      toast('🎉 Chips refilled!');
    } catch (e) {
      toast((e as Error).message);
    }
  }

  function joinByCode(e: React.FormEvent) {
    e.preventDefault();
    const code = joinCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(code)) return toast('Codes are 6 letters/numbers');
    router.push(`/t/${code}`);
  }

  const p = app.profile;
  const canRefill = app.chips !== null && app.chips < REFILL_BELOW && !app.seatedAt;
  const m = GAME_MODES[mode];
  const shown = tables.filter((t) => t.mode === mode);

  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-3xl flex-col gap-5 px-4 pb-10 pt-[max(1rem,env(safe-area-inset-top))]">
      {/* Header */}
      <header className="flex items-center justify-between gap-3">
        <Logo size="sm" />
        <div className="flex items-center gap-2">
          <div className="panel flex items-center gap-1.5 rounded-2xl px-3 py-2">
            <span>🪙</span>
            <span className="text-gold-gradient font-black tabular-nums">{app.chips === null ? '—' : chips(app.chips)}</span>
          </div>
          <button onClick={() => setEditOpen(true)} className="panel flex items-center gap-2 rounded-2xl px-3 py-2" disabled={!p}>
            <span className="text-2xl leading-none">{p?.avatar ?? '…'}</span>
            <span className="hidden max-w-[8rem] truncate font-bold sm:inline">{p?.nickname ?? ''}</span>
          </button>
        </div>
      </header>

      {canRefill && (
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="panel flex items-center justify-between gap-3 p-4">
          <p className="text-sm text-white/80">Running low? Grab a free top-up to {chips(10_000)}.</p>
          <button className="btn-gold px-4 py-2" onClick={refill}>Free refill</button>
        </motion.div>
      )}

      {app.seatedAt && (
        <button onClick={() => router.push(`/t/${app.seatedAt}`)} className="btn rounded-2xl bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/50">
          You have a seat at table {app.seatedAt}. Tap to return
        </button>
      )}

      {/* Mode picker */}
      <section className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between px-1">
          <h2 className="text-sm font-bold uppercase tracking-widest text-white/50">Choose your game</h2>
          <button onClick={() => setRulesOpen(true)} className="text-xs font-semibold text-gold-300 hover:underline">How to play {m.short} →</button>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          {GAME_MODE_IDS.map((id) => {
            const gm = GAME_MODES[id];
            const active = id === mode;
            return (
              <motion.button
                key={id}
                whileTap={{ scale: 0.96 }}
                onClick={() => pickMode(id)}
                className={`relative overflow-hidden rounded-3xl bg-gradient-to-br p-3 text-left transition sm:p-4 ${MODE_STYLE[id].grad} ${
                  active ? 'ring-2 ring-gold-300' : 'opacity-60 ring-1 ring-white/10 hover:opacity-90'
                }`}
                style={active ? { boxShadow: `0 0 34px ${MODE_STYLE[id].glow}` } : undefined}
              >
                <span className="absolute -right-2 -top-3 text-6xl opacity-25 sm:text-7xl">{gm.icon}</span>
                <p className="relative text-2xl sm:text-3xl">{gm.icon}</p>
                <p className="relative mt-1 font-black leading-tight sm:text-lg">{gm.name}</p>
                <p className="relative mt-0.5 hidden text-xs text-white/80 sm:block">{gm.tagline}</p>
                {active && <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-gold-300 shadow-glow" />}
              </motion.button>
            );
          })}
        </div>
        <p className="px-1 text-xs text-white/55 sm:hidden">{m.tagline}</p>
      </section>

      {/* Quick play */}
      <motion.button
        whileTap={{ scale: 0.97 }}
        onClick={quickPlay}
        disabled={busy || !app.connected}
        className="shimmer relative overflow-hidden rounded-3xl bg-gradient-to-b from-gold-200 via-gold-400 to-gold-600 p-5 text-left text-navy-950 shadow-glow ring-1 ring-inset ring-white/50 disabled:opacity-50"
      >
        <span className="absolute -right-3 -top-6 text-[7rem] opacity-15">♠</span>
        <p className="font-display text-2xl font-black tracking-wide sm:text-3xl">PLAY NOW</p>
        <p className="font-semibold text-navy-950/75">Quick seat at a {m.name} table</p>
      </motion.button>

      {/* Private table + join */}
      <section className="grid gap-3 sm:grid-cols-2">
        <button onClick={() => setCreateOpen(true)} className="panel p-5 text-left transition hover:bg-white/10">
          <p className="text-lg font-black">🔒 Private table</p>
          <p className="text-sm text-white/60">Pick a game, get a code for friends</p>
        </button>
        <form onSubmit={joinByCode} className="panel flex flex-col gap-2 p-5">
          <p className="text-lg font-black">🎟️ Join with code</p>
          <div className="flex gap-2">
            <input
              className="input py-2 font-mono uppercase tracking-[0.3em]"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              maxLength={6}
              placeholder="ABC123"
              aria-label="Table code"
            />
            <button className="btn-gold px-4 py-2">Go</button>
          </div>
        </form>
      </section>

      {/* Table list */}
      <section className="flex flex-col gap-2">
        <h2 className="px-1 text-sm font-bold uppercase tracking-widest text-white/50">Open {m.short} tables</h2>
        {!app.connected && <p className="px-1 text-white/50">Connecting to the game server…</p>}
        {app.connected && shown.length === 0 && <p className="px-1 text-sm text-white/50">No open tables yet. Play Now creates one.</p>}
        {shown.map((t) => (
          <motion.button
            layout
            key={t.code}
            onClick={() => router.push(`/t/${t.code}`)}
            className="panel flex items-center gap-4 rounded-2xl p-4 text-left transition hover:bg-white/10"
          >
            <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br text-xl shadow-[0_0_0_3px_#b98510] ${MODE_STYLE[t.mode].grad}`}>
              {GAME_MODES[t.mode].icon}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold">{t.name}</p>
              <p className="text-sm text-white/60">
                Blinds {chips(t.sb)}/{chips(t.bb)} · Buy-in {chips(t.bb * MIN_BUYIN_BB)}+
              </p>
            </div>
            <div className="flex flex-col items-end gap-1">
              <span className="text-sm font-bold tabular-nums">{t.players}/{t.maxSeats}</span>
              <div className="flex gap-0.5">
                {Array.from({ length: t.maxSeats }, (_, i) => (
                  <span key={i} className={`h-2 w-2 rounded-full ${i < t.players ? 'bg-gold-400 shadow-glow' : 'bg-white/15'}`} />
                ))}
              </div>
            </div>
          </motion.button>
        ))}
      </section>

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit profile">
        {p && (
          <ProfileForm
            initialNickname={p.nickname}
            initialAvatar={p.avatar}
            submitLabel="Save"
            onSubmit={async (nickname, avatar) => {
              const profile = await request<Profile>('me:update', { nickname, avatar });
              setState({ profile });
              setEditOpen(false);
            }}
          />
        )}
      </Modal>

      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} mode={mode} />
      <CreateTableModal
        open={createOpen}
        initialMode={mode}
        onClose={() => setCreateOpen(false)}
        onCreated={(code) => router.push(`/t/${code}?autosit=1`)}
      />
    </main>
  );
}

function CreateTableModal(props: { open: boolean; initialMode: GameModeId; onClose: () => void; onCreated: (code: string) => void }) {
  const [mode, setMode] = useState<GameModeId>(props.initialMode);
  const [stakes, setStakes] = useState<StakesId>('10/20');
  const [maxSeats, setMaxSeats] = useState(6);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (props.open) setMode(props.initialMode);
  }, [props.open, props.initialMode]);

  async function create() {
    setBusy(true);
    try {
      const { code } = await request<{ code: string }>('table:create', { mode, stakes, maxSeats });
      props.onCreated(code);
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  }

  const pill = (active: boolean) => `rounded-xl py-3 font-bold transition ${active ? 'bg-gold-400 text-navy-950 shadow-glow' : 'bg-white/5 hover:bg-white/10'}`;

  return (
    <Modal open={props.open} onClose={props.onClose} title="Private table">
      <div className="flex flex-col gap-5">
        <div>
          <p className="mb-2 text-sm font-semibold uppercase tracking-wider text-white/60">Game</p>
          <div className="grid grid-cols-3 gap-2">
            {GAME_MODE_IDS.map((id) => (
              <button key={id} onClick={() => setMode(id)} className={`${pill(mode === id)} flex flex-col items-center text-sm`}>
                <span className="text-xl">{GAME_MODES[id].icon}</span>
                {GAME_MODES[id].short}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 text-sm font-semibold uppercase tracking-wider text-white/60">Blinds</p>
          <div className="grid grid-cols-3 gap-2">
            {STAKES_IDS.map((id) => (
              <button key={id} onClick={() => setStakes(id)} className={pill(stakes === id)}>
                {id}
              </button>
            ))}
          </div>
          <p className="mt-1 text-xs text-white/40">
            Buy-in {chips(STAKES[stakes].bb * 20)} – {chips(STAKES[stakes].bb * 100)}
          </p>
        </div>
        <div>
          <p className="mb-2 text-sm font-semibold uppercase tracking-wider text-white/60">Seats</p>
          <div className="grid grid-cols-5 gap-2">
            {Array.from({ length: MAX_SEATS - MIN_SEATS + 1 }, (_, i) => i + MIN_SEATS).map((n) => (
              <button key={n} onClick={() => setMaxSeats(n)} className={pill(maxSeats === n)}>
                {n}
              </button>
            ))}
          </div>
        </div>
        <button className="btn-gold py-4 text-lg" onClick={create} disabled={busy}>
          Create {GAME_MODES[mode].short} table
        </button>
      </div>
    </Modal>
  );
}
