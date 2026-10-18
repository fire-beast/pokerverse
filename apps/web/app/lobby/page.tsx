'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  MAX_SEATS, MIN_BUYIN_BB, MIN_SEATS, REFILL_BELOW, STAKES, STAKES_IDS,
  type Profile, type StakesId, type TableSummary,
} from '@pokerverse/shared';
import { Logo } from '@/components/Logo';
import { Modal } from '@/components/Modal';
import { ProfileForm } from '@/components/ProfileForm';
import { getSocket, getToken, request } from '@/lib/client';
import { chips } from '@/lib/format';
import { setState, toast, useApp, useSession } from '@/lib/store';

export default function LobbyPage() {
  const router = useRouter();
  useSession();
  const app = useApp();
  const [tables, setTables] = useState<TableSummary[]>([]);
  const [editOpen, setEditOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState(false);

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

  async function quickPlay() {
    setBusy(true);
    try {
      const { code } = await request<{ code: string }>('table:quickPlay');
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

  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-3xl flex-col gap-5 px-4 pb-10 pt-[max(1rem,env(safe-area-inset-top))]">
      {/* Header */}
      <header className="flex items-center justify-between gap-3">
        <Logo size="sm" />
        <button onClick={() => setEditOpen(true)} className="glass flex items-center gap-2 rounded-2xl px-3 py-2" disabled={!p}>
          <span className="text-2xl">{p?.avatar ?? '…'}</span>
          <span className="max-w-[8rem] truncate font-bold">{p?.nickname ?? ''}</span>
          <span className="text-xs text-white/40">✎</span>
        </button>
      </header>

      {/* Balance */}
      <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="glass flex items-center justify-between rounded-3xl p-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-white/50">Your chips</p>
          <p className="text-gold-gradient text-4xl font-black tabular-nums">{app.chips === null ? '—' : chips(app.chips)}</p>
        </div>
        {canRefill ? (
          <button className="btn-gold" onClick={refill}>Free refill</button>
        ) : (
          <div className="text-5xl drop-shadow-[0_0_20px_rgba(248,201,74,0.5)]">🪙</div>
        )}
      </motion.section>

      {app.seatedAt && (
        <button onClick={() => router.push(`/t/${app.seatedAt}`)} className="btn rounded-2xl bg-felt-600/30 text-felt-500 ring-1 ring-felt-500/50">
          You have a seat at table {app.seatedAt} — tap to return
        </button>
      )}

      {/* Quick play */}
      <motion.button
        whileTap={{ scale: 0.97 }}
        onClick={quickPlay}
        disabled={busy || !app.connected}
        className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-felt-500 via-felt-600 to-felt-800 p-6 text-left shadow-[0_0_40px_rgba(16,165,102,0.45)] ring-2 ring-gold-400/70 disabled:opacity-50"
      >
        <span className="absolute -right-4 -top-6 text-[7rem] opacity-20">♠</span>
        <p className="text-3xl font-black tracking-tight">QUICK PLAY</p>
        <p className="text-white/80">Jump into a table with a free seat</p>
      </motion.button>

      {/* Private table + join */}
      <section className="grid gap-3 sm:grid-cols-2">
        <button onClick={() => setCreateOpen(true)} className="glass rounded-3xl p-5 text-left transition hover:bg-white/10">
          <p className="text-lg font-black">🔒 Create private table</p>
          <p className="text-sm text-white/60">Get a code to share with friends</p>
        </button>
        <form onSubmit={joinByCode} className="glass flex flex-col gap-2 rounded-3xl p-5">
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
        <h2 className="px-1 text-sm font-bold uppercase tracking-widest text-white/50">Open tables</h2>
        {!app.connected && <p className="px-1 text-white/50">Connecting to the game server…</p>}
        {tables.map((t) => (
          <motion.button
            layout
            key={t.code}
            onClick={() => router.push(`/t/${t.code}`)}
            className="glass flex items-center gap-4 rounded-2xl p-4 text-left transition hover:bg-white/10"
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-felt-700 text-xl shadow-[0_0_0_3px_#b98510]">♣</div>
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
                  <span key={i} className={`h-2 w-2 rounded-full ${i < t.players ? 'bg-gold-400' : 'bg-white/15'}`} />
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

      <CreateTableModal open={createOpen} onClose={() => setCreateOpen(false)} onCreated={(code) => router.push(`/t/${code}?autosit=1`)} />
    </main>
  );
}

function CreateTableModal(props: { open: boolean; onClose: () => void; onCreated: (code: string) => void }) {
  const [stakes, setStakes] = useState<StakesId>('10/20');
  const [maxSeats, setMaxSeats] = useState(6);
  const [busy, setBusy] = useState(false);

  async function create() {
    setBusy(true);
    try {
      const { code } = await request<{ code: string }>('table:create', { stakes, maxSeats });
      props.onCreated(code);
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Modal open={props.open} onClose={props.onClose} title="Private table">
      <div className="flex flex-col gap-5">
        <div>
          <p className="mb-2 text-sm font-semibold uppercase tracking-wider text-white/60">Blinds</p>
          <div className="grid grid-cols-3 gap-2">
            {STAKES_IDS.map((id) => (
              <button
                key={id}
                onClick={() => setStakes(id)}
                className={`rounded-xl py-3 font-bold ${stakes === id ? 'bg-gold-400 text-navy-950' : 'bg-white/5'}`}
              >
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
              <button
                key={n}
                onClick={() => setMaxSeats(n)}
                className={`rounded-xl py-3 font-bold ${maxSeats === n ? 'bg-gold-400 text-navy-950' : 'bg-white/5'}`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
        <button className="btn-gold py-4 text-lg" onClick={create} disabled={busy}>
          Create table
        </button>
      </div>
    </Modal>
  );
}
