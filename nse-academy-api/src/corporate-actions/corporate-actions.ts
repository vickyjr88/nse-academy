/**
 * What a company announcement must look like to be published, which ones are coming up, and when a member is reminded.
 * Pure: no database, clock or network, so the same rules drive the admin, the public calendar, the alerts and the tests.
 */

export const KINDS = ['DIVIDEND', 'BONUS', 'RIGHTS', 'SPLIT', 'OTHER'] as const;
export type Kind = (typeof KINDS)[number];

export const KIND_LABEL: Record<Kind, string> = { DIVIDEND: 'Dividend', BONUS: 'Bonus issue', RIGHTS: 'Rights issue', SPLIT: 'Share split', OTHER: 'Announcement' };

export interface ActionInput {
  ticker: string;
  kind: Kind;
  headline: string;
  amountKes: number | null;
  announcedOn: string | null;
  booksCloseOn: string | null;
  paymentOn: string | null;
  sourceUrl: string | null;
  status: 'published' | 'draft';
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const TICKER = /^[A-Z0-9.-]{1,12}$/;

function ymdOrNull(v: unknown, field: string, problems: string[]): string | null {
  if (v == null || v === '') return null;
  const s = String(v).slice(0, 10);
  const d = new Date(`${s}T00:00:00Z`);
  if (!YMD.test(s) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) {
    problems.push(`${field} must be a real date, like 2026-12-18`);
    return null;
  }
  return s;
}

/** Checks and tidies one announcement from the admin. Returns what to save, or every problem found. */
export function checkAction(raw: Record<string, unknown>): { ok: true; value: ActionInput } | { ok: false; problems: string[] } {
  const problems: string[] = [];
  const ticker = String(raw.ticker ?? '').trim().toUpperCase();
  if (!TICKER.test(ticker)) problems.push('ticker must be a stock code, like SCOM');
  const kind = String(raw.kind ?? 'DIVIDEND').trim().toUpperCase() as Kind;
  if (!KINDS.includes(kind)) problems.push(`kind must be one of ${KINDS.join(', ')}`);
  const headline = String(raw.headline ?? '').replace(/\s+/g, ' ').trim();
  if (headline.length < 5 || headline.length > 160) problems.push('headline must be one plain sentence of 5 to 160 characters');

  let amountKes: number | null = null;
  if (raw.amountKes !== undefined && raw.amountKes !== null && raw.amountKes !== '') {
    amountKes = Number(raw.amountKes);
    if (!Number.isFinite(amountKes) || amountKes < 0 || amountKes > 100_000) {
      problems.push('amount must be the cash per share in shillings, between 0 and 100000');
      amountKes = null;
    }
  }
  const announcedOn = ymdOrNull(raw.announcedOn, 'announced date', problems);
  const booksCloseOn = ymdOrNull(raw.booksCloseOn, 'books close date', problems);
  const paymentOn = ymdOrNull(raw.paymentOn, 'payment date', problems);
  if (booksCloseOn && paymentOn && paymentOn < booksCloseOn) problems.push('payment cannot be before the books close');
  if (announcedOn && booksCloseOn && booksCloseOn < announcedOn) problems.push('books cannot close before the announcement');

  const url = String(raw.sourceUrl ?? '').trim();
  let sourceUrl: string | null = null;
  if (url) {
    try {
      const u = new URL(url);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('scheme');
      sourceUrl = u.toString();
    } catch {
      problems.push('source must be a web address starting with https://');
    }
  }
  const status = raw.status === 'draft' ? 'draft' : 'published';
  if (kind === 'DIVIDEND' && status === 'published' && amountKes == null && !booksCloseOn && !paymentOn) problems.push('a published dividend needs an amount or a date');

  return problems.length ? { ok: false, problems } : { ok: true, value: { ticker, kind, headline, amountKes, announcedOn, booksCloseOn, paymentOn, sourceUrl, status } };
}

export interface ActionRow {
  id: string;
  ticker: string;
  kind: string;
  headline: string;
  amountKes: number | null;
  announcedOn: string | null;
  booksCloseOn: string | null;
  paymentOn: string | null;
  sourceUrl: string | null;
}

const dayNumber = (ymd: string) => Math.floor(Date.parse(`${ymd}T00:00:00Z`) / 86_400_000);
export const daysBetween = (from: string, to: string) => dayNumber(to) - dayNumber(from);

/** The date a calendar sorts by: the next one that has not passed (books close, then payment). */
export function nextDate(a: ActionRow, today: string): string | null {
  const dates = [a.booksCloseOn, a.paymentOn].filter((d): d is string => !!d).sort();
  return dates.find((d) => d >= today) ?? null;
}

/** Still ahead of us: the register has not closed or the money has not been paid. Soonest first. */
export function upcoming(actions: ActionRow[], today: string): ActionRow[] {
  return actions
    .filter((a) => nextDate(a, today) !== null)
    .sort((a, b) => nextDate(a, today)!.localeCompare(nextDate(b, today)!) || a.ticker.localeCompare(b.ticker));
}

/** Done within the last `days` days, newest first, for the "recent" part of the calendar. */
export function recent(actions: ActionRow[], today: string, days = 60): ActionRow[] {
  return actions
    .filter((a) => nextDate(a, today) === null)
    .filter((a) => {
      const last = [a.booksCloseOn, a.paymentOn, a.announcedOn].filter((d): d is string => !!d).sort().pop();
      return !!last && daysBetween(last, today) <= days;
    })
    .sort((a, b) => (b.paymentOn ?? b.booksCloseOn ?? '').localeCompare(a.paymentOn ?? a.booksCloseOn ?? ''));
}

export type AlertKind = 'week' | 'day';

/**
 * Which reminder, if any, is due today for an announcement. "week" from 7 days before the register closes down to 2,
 * "day" for the last day or two. Only the books-close date matters: that is the one a shareholder can still act on.
 */
export function alertDue(booksCloseOn: string | null, today: string): AlertKind | null {
  if (!booksCloseOn) return null;
  const days = daysBetween(today, booksCloseOn);
  if (days < 0 || days > 7) return null;
  return days <= 1 ? 'day' : 'week';
}

const fmtDay = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export { fmtDay as formatDay };
