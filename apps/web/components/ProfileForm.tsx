'use client';

import { useState } from 'react';
import { AVATARS, nicknameSchema } from '@pokerverse/shared';

export function ProfileForm(props: {
  initialNickname?: string;
  initialAvatar?: string;
  submitLabel: string;
  onSubmit: (nickname: string, avatar: string) => Promise<void>;
}) {
  const [nickname, setNickname] = useState(props.initialNickname ?? '');
  const [avatar, setAvatar] = useState(props.initialAvatar ?? AVATARS[0]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = nicknameSchema.safeParse(nickname);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setBusy(true);
    setError(null);
    try {
      await props.onSubmit(parsed.data, avatar);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <label className="flex flex-col gap-2">
        <span className="text-sm font-semibold uppercase tracking-wider text-white/60">Nickname</span>
        <input
          className="input"
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
          maxLength={16}
          placeholder="e.g. RiverRat"
          autoComplete="off"
          autoFocus
        />
      </label>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-semibold uppercase tracking-wider text-white/60">Avatar</span>
        <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
          {AVATARS.map((a) => (
            <button
              type="button"
              key={a}
              onClick={() => setAvatar(a)}
              className={`aspect-square rounded-xl text-2xl transition active:scale-90 ${
                a === avatar ? 'scale-105 bg-gold-400/30 ring-2 ring-gold-400' : 'bg-white/5 hover:bg-white/10'
              }`}
              aria-label={`Avatar ${a}`}
            >
              {a}
            </button>
          ))}
        </div>
      </div>
      {error && <p className="text-sm font-semibold text-rose-400">{error}</p>}
      <button className="btn-gold py-4 text-lg" disabled={busy}>
        {busy ? 'Just a sec…' : props.submitLabel}
      </button>
    </form>
  );
}
