/** What a public price card needs to say honestly: which currency the price is in, and whether it is a live price at all. */

/** Counters priced in US dollars. Every other code on the exchange is priced in Kenya shillings. */
const USD_CODES = new Set(['ALP', 'TRFC']);

export type QuoteCurrency = 'KES' | 'USD';

export function currencyFor(ticker: string): QuoteCurrency {
  return USD_CODES.has(ticker.trim().toUpperCase()) ? 'USD' : 'KES';
}

/**
 * A counter whose price has not changed for longer than a long weekend or a holiday run (a delisted or suspended stock,
 * or a preference share that almost never trades) is showing the last price on record, not a live one. The feed re-stamps
 * every code on every poll, so the quote's own timestamp cannot tell us; the last day the price or volume moved can.
 *
 * Returns that last day (YYYY-MM-DD) when it is more than `afterDays` before today in Nairobi, otherwise null.
 */
export function staleSince(lastDay: string | null | undefined, now: Date, afterDays = 7): string | null {
  if (!lastDay || !/^\d{4}-\d{2}-\d{2}$/.test(lastDay)) return null;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi' }).format(now);
  const gapDays = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${lastDay}T00:00:00Z`)) / 86_400_000;
  return gapDays > afterDays ? lastDay : null;
}
