import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from './config';

/**
 * Guest identity tokens: "v1.<userId>.<hmac>". The server signs them with TOKEN_SECRET
 * when a guest is created; the browser keeps it in localStorage.
 */
function sign(userId: string): string {
  return createHmac('sha256', config.tokenSecret).update(`v1.${userId}`).digest('base64url');
}

export function issueToken(userId: string): string {
  return `v1.${userId}.${sign(userId)}`;
}

/** Returns the user id, or null if the token is missing/forged. */
export function verifyToken(token: unknown): string | null {
  if (typeof token !== 'string') return null;
  const [v, userId, sig] = token.split('.');
  if (v !== 'v1' || !userId || !sig) return null;
  const expected = Buffer.from(sign(userId));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return userId;
}
