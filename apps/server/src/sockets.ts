import {
  actionSchema, chatSchema, codeOnlySchema, createTableSchema, decideSchema, profileInputSchema, quickPlaySchema, sitSchema,
  type Ack, type ClientToServerEvents, type Profile, type ServerToClientEvents,
} from '@pokerverse/shared';
import type { Server, Socket } from 'socket.io';
import type { ZodType, ZodTypeDef } from 'zod';
import { verifyToken } from './auth';
import { TokenBucket } from './rateLimit';
import type { Store } from './store';
import type { TableManager } from './tables/TableManager';
import { GameError, toErrorCode } from './tables/TableRoom';

type IO = Server<ClientToServerEvents, ServerToClientEvents>;

export function registerSockets(io: IO, store: Store, tables: TableManager) {
  // Authenticate every connection with the guest token before anything else.
  io.use(async (socket, next) => {
    const userId = verifyToken(socket.handshake.auth?.token);
    if (!userId) return next(new Error('unauthorized'));
    try {
      const profile = await store.getProfile(userId);
      if (!profile) return next(new Error('unauthorized'));
      socket.data.user = profile;
      next();
    } catch (e) {
      console.error('auth lookup failed', e);
      next(new Error('server_error'));
    }
  });

  io.on('connection', (socket) => {
    const me = () => socket.data.user as Profile;
    socket.join(`user:${me().id}`);
    const watching = new Set<string>();
    const bucket = new TokenBucket(20, 8);
    const chatBucket = new TokenBucket(3, 1);

    /** Registers a handler with rate limiting, zod validation and a uniform ack. */
    function on<T>(event: string, schema: ZodType<T, ZodTypeDef, unknown> | null, fn: (input: T) => unknown, limiter = bucket) {
      (socket as unknown as Socket).on(event, async (...args: unknown[]) => {
        const cb = typeof args[args.length - 1] === 'function' ? (args.pop() as (r: Ack<unknown>) => void) : () => {};
        if (!limiter.take()) return cb({ ok: false, error: 'rate_limited' });
        let input = args[0] as T;
        if (schema) {
          const parsed = schema.safeParse(args[0]);
          if (!parsed.success) return cb({ ok: false, error: parsed.error.issues[0]?.message ?? 'invalid_input' });
          input = parsed.data;
        }
        try {
          const data = await fn(input);
          cb({ ok: true, data: data ?? null });
        } catch (e) {
          cb({ ok: false, error: toErrorCode(e) });
        }
      });
    }

    on('me', null, async () => {
      const profile = (await store.getProfile(me().id)) ?? me();
      socket.data.user = profile;
      return { profile, seatedAt: tables.seatedAt(profile.id) };
    });

    on('me:update', profileInputSchema, async ({ nickname, avatar }) => {
      const profile = await store.updateProfile(me().id, nickname, avatar);
      for (const s of await io.in(`user:${profile.id}`).fetchSockets()) s.data.user = profile;
      return profile;
    });

    on('wallet:refill', null, async () => {
      if (tables.seatedAt(me().id)) throw new GameError('not_eligible');
      const chips = await store.refill(me().id);
      io.to(`user:${me().id}`).emit('wallet:balance', { chips });
      return { chips };
    });

    on('lobby:subscribe', null, () => {
      socket.join('lobby');
      return tables.summaries();
    });
    on('lobby:unsubscribe', null, () => {
      socket.leave('lobby');
    });

    on('table:quickPlay', quickPlaySchema, async ({ mode }) => {
      const seated = tables.seatedAt(me().id);
      if (seated) return { code: seated };
      const profile = await store.getProfile(me().id);
      return { code: tables.quickPlay(profile?.chips ?? 0, mode) };
    });

    on('table:create', createTableSchema, ({ mode, stakes, maxSeats }) => {
      return { code: tables.create({ mode, stakes, maxSeats, isPrivate: true }).code };
    });

    on('table:join', codeOnlySchema, ({ code }) => {
      const room = tables.get(code);
      room.addClient(socket as unknown as Socket);
      watching.add(room.code);
      return { view: room.view(me().id), chat: room.chatHistory() };
    });

    on('table:unwatch', codeOnlySchema, ({ code }) => {
      watching.delete(code);
      try {
        tables.get(code).removeClient(socket as unknown as Socket);
      } catch {
        /* table gone */
      }
    });

    on('table:sit', sitSchema, async ({ code, seat, buyIn }) => {
      await tables.get(code).sit(me(), seat, buyIn);
    });

    on('table:action', actionSchema, ({ code, handNo, action }) => {
      tables.get(code).handleAction(me().id, handNo, action);
    });

    on('table:decide', decideSchema, ({ code, handNo, payload }) => {
      tables.get(code).handleDecision(me().id, handNo, payload);
    });

    on('table:sitOut', codeOnlySchema, ({ code }) => tables.get(code).sitOut(me().id));
    on('table:sitIn', codeOnlySchema, ({ code }) => tables.get(code).sitIn(me().id));
    on('table:leave', codeOnlySchema, ({ code }) => tables.get(code).leave(me().id));

    on('chat:send', chatSchema, ({ code, text }) => {
      if (!watching.has(code)) throw new GameError('table_not_found');
      tables.get(code).sendChat(me(), text);
    }, chatBucket);

    socket.on('disconnect', () => {
      for (const code of watching) {
        try {
          tables.get(code).removeClient(socket as unknown as Socket);
        } catch {
          /* table gone */
        }
      }
    });
  });
}
