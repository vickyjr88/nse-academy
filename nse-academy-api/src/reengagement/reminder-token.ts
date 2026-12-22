// The one-click "stop reminders" link: it carries its own proof, so it works from any mail app without signing in.
import { createHmac, timingSafeEqual } from 'crypto';
import { publicApiUrl, publicSiteUrl } from '../site-url';
import { reminderFooter } from './messages';

const tokenFor = (userId: string, secret: string) => createHmac('sha256', secret).update(`reminders:${userId}`).digest('hex').slice(0, 32);

export function reminderToken(userId: string, secret: string): string {
  return tokenFor(userId, secret);
}

export function verifyReminderToken(userId: string, token: string, secret: string): boolean {
  if (!userId || typeof token !== 'string' || token.length !== 32) return false;
  const a = Buffer.from(tokenFor(userId, secret));
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Same secret choice as the digest link, so no new setting is needed. */
export function reminderSecret(get: (key: string) => string | undefined): string {
  return get('DIGEST_TOKEN_SECRET') || get('JWT_SECRET') || process.env.JWT_SECRET || 'changeme';
}

/** The footer and mail headers every reminder email carries (the nudges and the older lifecycle emails). */
export function reminderOptOutParts(userId: string, get: (key: string) => string | undefined) {
  const t = reminderToken(userId, reminderSecret(get));
  const u = encodeURIComponent(userId);
  const site = publicSiteUrl(get);
  const footer = reminderFooter(`${site}/dashboard/account`, `${site}/reminders/unsubscribe?u=${u}&t=${t}`);
  return {
    footNoteHtml: footer.html,
    footNoteText: footer.text,
    headers: {
      'List-Unsubscribe': `<${publicApiUrl(get)}/public/reminders/unsubscribe?u=${u}&t=${t}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  };
}
