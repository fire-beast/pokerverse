/**
 * End-to-end smoke test: 3 guests connect over real sockets, sit at a private
 * table and play hands with random legal actions, once per game mode. Checks that no client ever
 * receives another player's hidden cards and that chips are conserved.
 *
 *   pnpm --filter @pokerverse/server smoke            (server must be running)
 *   MODE=pineapple pnpm --filter @pokerverse/server smoke
 *   SERVER_URL=https://... pnpm --filter @pokerverse/server smoke
 */
import { io, type Socket } from 'socket.io-client';
import type { Ack, Profile, TableView } from '@pokerverse/shared';

const URL = process.env.SERVER_URL ?? 'http://localhost:4000';
const HANDS = Number(process.env.HANDS ?? 6);
const MODES = process.env.MODE ? [process.env.MODE] : ['holdem', 'pineapple', 'three-lines'];

async function guest(name: string) {
  const res = await fetch(`${URL}/api/guest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nickname: name, avatar: '🤖' }),
  });
  const body = (await res.json()) as { token: string; profile: Profile };
  if (!res.ok) throw new Error(JSON.stringify(body));
  return body;
}

function call<T>(s: Socket, event: string, payload?: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    const cb = (r: Ack<T>) => (r.ok ? resolve(r.data) : reject(new Error(`${event}: ${r.error}`)));
    if (payload === undefined) s.emit(event, cb);
    else s.emit(event, payload, cb);
  });
}

async function run(mode: string) {
  const players = await Promise.all(['Alice', 'Bob', 'Carol'].map(guest));
  const sockets = players.map((p) => io(URL, { auth: { token: p.token }, transports: ['websocket'] }));
  await Promise.all(sockets.map((s) => new Promise<void>((r) => s.on('connect', () => r()))));

  const { code } = await call<{ code: string }>(sockets[0], 'table:create', { mode, stakes: '10/20', maxSeats: 6 });
  console.log(`[${mode}] table`, code);

  const views: (TableView | null)[] = [null, null, null];
  let maxHandSeen = 0;
  let violations = 0;
  const decided = new Set<string>();

  sockets.forEach((s, i) => {
    s.on('table:state', (v: TableView) => {
      views[i] = v;
      const h = v.hand;
      if (!h) return;
      maxHandSeen = Math.max(maxHandSeen, h.handNo);
      // Privacy check: other players' cards must be hidden unless shown at showdown.
      for (const p of h.players) {
        if (p.seat === v.mySeat) continue;
        const shown = h.result?.shown[p.seat];
        if (!shown && p.cards.some((c) => c !== null)) violations++;
      }
      // Discard / arrange lines when asked (once per phase).
      const key = `${h.handNo}:${h.decisionId}:${h.boards[0].length}`;
      if (h.decisionId && h.decisionPending?.includes(v.mySeat!) && !decided.has(`${i}:${key}`)) {
        decided.add(`${i}:${key}`);
        const mine = h.players.find((p) => p.seat === v.mySeat)!.cards;
        const payload = h.decisionId === 'arrange' ? [...mine].reverse() : mine[mine.length - 1];
        setTimeout(() => {
          call(s, 'table:decide', { code, handNo: h.handNo, payload }).catch((e) => console.log('decide err', e.message));
        }, 50);
      }
      // Act when it's my turn.
      if (h.legal && h.toAct === v.mySeat) {
        const l = h.legal;
        const r = Math.random();
        const action =
          r < 0.1 ? { type: 'fold' }
          : r < 0.25 && l.canRaise ? { type: 'raise', amount: l.minRaiseTo }
          : l.canCheck ? { type: 'check' } : { type: 'call' };
        setTimeout(() => {
          call(s, 'table:action', { code, handNo: h.handNo, action }).catch((e) => console.log('action err', e.message));
        }, 50);
      }
    });
  });

  for (let i = 0; i < 3; i++) {
    await call(sockets[i], 'table:join', { code });
    await call(sockets[i], 'table:sit', { code, seat: i * 2, buyIn: 1000 });
  }
  console.log('seated; playing', HANDS, 'hands...');

  const start = Date.now();
  while (maxHandSeen <= HANDS) {
    if (Date.now() - start > 120_000) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 250));
  }

  // Wait until the current hand is over, then leave and check balances.
  while (views[0]?.hand && views[0].hand.phase !== 'complete') await new Promise((r) => setTimeout(r, 100));
  for (let i = 0; i < 3; i++) await call(sockets[i], 'table:leave', { code });
  await new Promise((r) => setTimeout(r, 500));
  const balances = await Promise.all(sockets.map((s) => call<{ profile: Profile }>(s, 'me')));
  const total = balances.reduce((a, b) => a + b.profile.chips, 0);
  console.log('balances', balances.map((b) => `${b.profile.nickname}=${b.profile.chips}`).join(' '));
  console.log('hands played', maxHandSeen, 'privacy violations', violations);
  sockets.forEach((s) => s.close());
  if (violations) throw new Error('hidden cards leaked!');
  if (total !== 30_000) throw new Error(`chips not conserved: ${total}`);
}

async function main() {
  for (const mode of MODES) await run(mode);
  console.log('SMOKE TEST PASSED');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
