/**
 * DEV ONLY: fills empty seats at a table with simple bot players so you can test alone.
 *   pnpm --filter @pokerverse/server bots <TABLE_CODE> [count]
 * Stop with Ctrl+C (bots leave and their chips are returned).
 */
import { io, type Socket } from 'socket.io-client';
import type { Ack, TableView } from '@pokerverse/shared';

const URL = process.env.SERVER_URL ?? 'http://localhost:4000';
const code = (process.argv[2] ?? '').toUpperCase();
const count = Number(process.argv[3] ?? 2);
if (!code) {
  console.error('usage: bots <TABLE_CODE> [count]');
  process.exit(1);
}

function call<T>(s: Socket, event: string, payload?: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    const cb = (r: Ack<T>) => (r.ok ? resolve(r.data) : reject(new Error(`${event}: ${r.error}`)));
    if (payload === undefined) s.emit(event, cb);
    else s.emit(event, payload, cb);
  });
}

const sockets: Socket[] = [];

async function bot(i: number) {
  const res = await fetch(`${URL}/api/guest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nickname: `Bot ${i + 1}`, avatar: '🤖' }),
  });
  const { token } = (await res.json()) as { token: string };
  const s = io(URL, { auth: { token }, transports: ['websocket'] });
  sockets.push(s);
  await new Promise<void>((r) => s.on('connect', () => r()));
  const decided = new Set<string>();
  s.on('table:state', (v: TableView) => {
    const h = v.hand;
    // Discard a random card / keep the dealt line order.
    const key = `${h?.handNo}:${h?.decisionId}:${h?.boards[0].length}`;
    if (h?.decisionId && h.decisionPending?.includes(v.mySeat!) && !decided.has(key)) {
      decided.add(key);
      const mine = h.players.find((p) => p.seat === v.mySeat)!.cards;
      const payload = h.decisionId === 'arrange' ? mine : mine[Math.floor(Math.random() * mine.length)];
      setTimeout(() => call(s, 'table:decide', { code, handNo: h.handNo, payload }).catch(() => {}), 800 + Math.random() * 2500);
      return;
    }
    if (!h?.legal || h.toAct !== v.mySeat) return;
    const l = h.legal;
    const r = Math.random();
    const action =
      r < 0.12 && !l.canCheck ? { type: 'fold' }
      : r < 0.3 && l.canRaise ? { type: 'raise', amount: l.minRaiseTo }
      : l.canCheck ? { type: 'check' } : { type: 'call' };
    setTimeout(() => call(s, 'table:action', { code, handNo: h.handNo, action }).catch(() => {}), 700 + Math.random() * 1500);
  });
  const { view } = await call<{ view: TableView }>(s, 'table:join', { code });
  const seat = view.seats.findIndex((x) => x === null);
  if (seat < 0) throw new Error('table full');
  await call(s, 'table:sit', { code, seat, buyIn: view.bb * 100 });
  console.log(`Bot ${i + 1} sat at seat ${seat + 1}`);
}

(async () => {
  for (let i = 0; i < count; i++) await bot(i);
})().catch((e) => console.error(e.message));

process.on('SIGINT', async () => {
  await Promise.all(sockets.map((s) => call(s, 'table:leave', { code }).catch(() => {})));
  process.exit(0);
});
