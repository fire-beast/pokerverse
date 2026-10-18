import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { profileInputSchema, type ClientToServerEvents, type ServerToClientEvents } from '@pokerverse/shared';
import { Server } from 'socket.io';
import { issueToken } from './auth';
import { config, corsOrigin } from './config';
import { WindowLimiter } from './rateLimit';
import { registerSockets } from './sockets';
import { createStore } from './store';
import { TableManager } from './tables/TableManager';

const store = createStore();
const guestLimiter = new WindowLimiter(20, 60 * 60_000);

function cors(req: IncomingMessage, res: ServerResponse) {
  const origin = req.headers.origin;
  if (origin && (corsOrigin === true || corsOrigin.includes(origin))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
}

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage, limit = 2048): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > limit) {
        reject(new Error('too_large'));
        req.destroy();
      }
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

const clientIp = (req: IncomingMessage) =>
  (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0].trim() ?? req.socket.remoteAddress ?? '?';

const httpServer = createServer(async (req, res) => {
  cors(req, res);
  if (req.method === 'OPTIONS') return res.writeHead(204).end();

  if (req.url === '/health' || req.url === '/') return json(res, 200, { ok: true, store: store.kind });

  // Create a guest account: { nickname, avatar } -> { token, profile }
  if (req.url === '/api/guest' && req.method === 'POST') {
    if (!guestLimiter.allow(clientIp(req))) return json(res, 429, { error: 'rate_limited' });
    try {
      const parsed = profileInputSchema.safeParse(JSON.parse(await readBody(req)));
      if (!parsed.success) return json(res, 400, { error: parsed.error.issues[0]?.message ?? 'invalid_input' });
      const profile = await store.createGuest(parsed.data.nickname, parsed.data.avatar);
      return json(res, 200, { token: issueToken(profile.id), profile });
    } catch (e) {
      console.error('guest creation failed', e);
      return json(res, 500, { error: 'server_error' });
    }
  }

  json(res, 404, { error: 'not_found' });
});

const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
  cors: { origin: corsOrigin },
  pingInterval: 10_000,
  pingTimeout: 8_000,
});

async function main() {
  const recovered = await store.recoverOrphans();
  if (recovered) console.log(`Returned chips for ${recovered} seat(s) left over from the last run`);
  const tables = new TableManager(io, store);
  registerSockets(io, store, tables);

  httpServer.listen(config.port, () => {
    console.log(`PokerVerse game server on :${config.port} (store: ${store.kind})`);
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`${signal}: returning chips to balances...`);
    await tables.shutdown();
    if ('flush' in store && typeof store.flush === 'function') store.flush();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
