import { createHmac, timingSafeEqual } from 'crypto';

/**
 * The link in the confirmation email carries its own proof, so it needs no table. It names the member and the address
 * it was sent to, and expires, so a link for an old address cannot confirm a new one.
 */
export const VERIFY_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const sign = (userId: string, email: string, exp: number, secret: string) =>
  createHmac('sha256', secret).update(`verify-email:${userId}:${email.trim().toLowerCase()}:${exp}`).digest('hex').slice(0, 32);

export function makeVerifyToken(userId: string, email: string, secret: string, now = Date.now(), ttl = VERIFY_TTL_MS): string {
  const exp = now + ttl;
  return `${userId}.${exp}.${sign(userId, email, exp, secret)}`;
}

/** The member id inside a token, without checking anything. For finding whose address to check it against. */
export function verifyTokenUserId(token: string): string | null {
  const [userId, exp, sig] = String(token ?? '').split('.');
  return userId && /^\d+$/.test(exp ?? '') && sig ? userId : null;
}

export function checkVerifyToken(token: string, email: string, secret: string, now = Date.now()): boolean {
  const [userId, expRaw, sig] = String(token ?? '').split('.');
  if (!userId || !/^\d+$/.test(expRaw ?? '') || !sig || sig.length !== 32) return false;
  const exp = Number(expRaw);
  if (exp < now) return false;
  const a = Buffer.from(sign(userId, email, exp, secret));
  const b = Buffer.from(sig);
  return a.length === b.length && timingSafeEqual(a, b);
}
