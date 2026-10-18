'use client';

import { useEffect, useSyncExternalStore } from 'react';
import type { Profile } from '@pokerverse/shared';
import { getSocket, getToken, request } from './client';

export const FELTS = ['green', 'blue', 'crimson', 'purple'] as const;
export type Felt = (typeof FELTS)[number];

interface AppState {
  profile: Profile | null;
  chips: number | null;
  seatedAt: string | null;
  fourColor: boolean;
  muted: boolean;
  felt: Felt;
  connected: boolean;
  toast: { id: number; text: string } | null;
}

let state: AppState = {
  profile: null, chips: null, seatedAt: null, fourColor: false, muted: false, felt: 'green', connected: false, toast: null,
};
const listeners = new Set<() => void>();

export function setState(patch: Partial<AppState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

const serverSnapshot = state;
export function useApp(): AppState {
  return useSyncExternalStore(subscribe, () => state, () => serverSnapshot);
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function toast(text: string) {
  setState({ toast: { id: Date.now(), text } });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => setState({ toast: null }), 2600);
}

function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

export function setFourColor(on: boolean) {
  setState({ fourColor: on });
  remember('pv_four_color', on ? '1' : '0');
}

export function setMuted(on: boolean) {
  setState({ muted: on });
  remember('pv_muted', on ? '1' : '0');
}

export function setFelt(felt: Felt) {
  setState({ felt });
  remember('pv_felt', felt);
}

export async function refreshMe() {
  const { profile, seatedAt } = await request<{ profile: Profile; seatedAt: string | null }>('me');
  setState({ profile, chips: profile.chips, seatedAt });
}

let wired = false;
/** Connects the socket and keeps profile/balance/connection state in sync. Call from client pages. */
export function useSession() {
  useEffect(() => {
    if (wired || !getToken()) return;
    wired = true;
    try {
      const felt = localStorage.getItem('pv_felt') as Felt | null;
      setState({
        fourColor: localStorage.getItem('pv_four_color') === '1',
        muted: localStorage.getItem('pv_muted') === '1',
        felt: felt && FELTS.includes(felt) ? felt : 'green',
      });
    } catch {
      /* ignore */
    }
    const s = getSocket();
    const onConnect = () => {
      setState({ connected: true });
      refreshMe().catch(() => {});
    };
    s.on('connect', onConnect);
    s.on('disconnect', () => setState({ connected: false }));
    s.on('wallet:balance', ({ chips }) => setState({ chips }));
    if (s.connected) onConnect();
  }, []);
}
