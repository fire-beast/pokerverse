'use client';

import { io, type Socket } from 'socket.io-client';
import {
  ERROR_MESSAGES, type Ack, type ClientToServerEvents, type Profile, type ServerToClientEvents,
} from '@pokerverse/shared';

// ------------------------------------------------------------------ config

/**
 * Game server URL. If not configured, use the same host on port 4000 so phones
 * on your Wi-Fi can open http://<your-pc-ip>:3000 and just work.
 */
export function serverUrl(): string {
  if (process.env.NEXT_PUBLIC_SERVER_URL) return process.env.NEXT_PUBLIC_SERVER_URL;
  if (typeof window === 'undefined') return 'http://localhost:4000';
  return `${window.location.protocol}//${window.location.hostname}:4000`;
}

// ------------------------------------------------------------------ session

const TOKEN_KEY = 'pv_token';

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function clearSession() {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
  socket?.disconnect();
  socket = null;
}

export async function createGuest(nickname: string, avatar: string): Promise<Profile> {
  const res = await fetch(`${serverUrl()}/api/guest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nickname, avatar }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(friendlyError(body.error ?? 'server_error'));
  localStorage.setItem(TOKEN_KEY, body.token);
  return body.profile;
}

// ------------------------------------------------------------------ socket

export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
let socket: GameSocket | null = null;

export function getSocket(): GameSocket {
  if (!socket) {
    socket = io(serverUrl(), {
      auth: (cb) => cb({ token: getToken() }),
      transports: ['websocket', 'polling'],
      reconnectionDelayMax: 3000,
    });
    socket.on('connect_error', (err) => {
      if (err.message === 'unauthorized') {
        clearSession();
        window.location.href = '/';
      }
    });
  }
  return socket;
}

export function friendlyError(code: string): string {
  return ERROR_MESSAGES[code] ?? code.replace(/_/g, ' ');
}

/** Emit with an acknowledgement; resolves with data or rejects with a friendly message. */
export function request<T = null>(event: keyof ClientToServerEvents, payload?: unknown): Promise<T> {
  const s = getSocket() as unknown as Socket;
  return new Promise((resolve, reject) => {
    const args: unknown[] = payload === undefined ? [] : [payload];
    s.timeout(10_000).emit(event, ...args, (err: Error | null, res: Ack<T>) => {
      if (err) return reject(new Error('Server not responding'));
      if (res.ok) resolve(res.data);
      else reject(new Error(friendlyError(res.error)));
    });
  });
}
