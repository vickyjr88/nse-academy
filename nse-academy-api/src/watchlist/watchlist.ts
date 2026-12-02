/** The rules for what a member may follow. Pure, so they can be tested without a database. */

export const MAX_FOLLOWED = 40;
const TICKER = /^[A-Z0-9.-]{1,12}$/;

/** Upper-cased, trimmed, valid and without repeats, in the order given. Anything that is not a ticker is dropped. */
export function cleanTickers(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  for (const raw of input) {
    const t = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
    if (TICKER.test(t)) seen.add(t);
  }
  return [...seen];
}

export interface Quote {
  ticker: string;
  name: string;
  price: number;
  /** The feed's change on the day, in percent. */
  changePct: number;
  /** Shares traded. */
  volume: number;
  updatedAt: Date;
}

/** The most traded stocks, to offer a new member something to follow. `fallback` fills in if there is no trading yet. */
export function suggestedTickers(quotes: Quote[], count = 8, fallback: string[] = ['SCOM', 'EQTY', 'KCB', 'ABSA', 'COOP', 'SCBK', 'EABL', 'NCBA']): string[] {
  const traded = quotes.filter((q) => q.price > 0 && q.volume > 0).sort((a, b) => b.price * b.volume - a.price * a.volume).map((q) => q.ticker);
  const known = new Set(quotes.map((q) => q.ticker));
  const out = [...traded.slice(0, count)];
  for (const t of fallback) if (out.length < count && known.has(t) && !out.includes(t)) out.push(t);
  return out;
}
