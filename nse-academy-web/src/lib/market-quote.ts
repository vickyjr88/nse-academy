export interface MarketQuote {
  ticker: string;
  name: string;
  price: number;
  change: string;
  volume: string;
  updatedAt?: string;
  /** What the price is in. Absent from an older API, which means shillings. */
  currency?: "KES" | "USD";
  /** The last day the price or volume moved (YYYY-MM-DD). */
  priceDate?: string | null;
  /** Set to that day when the price has not moved for over a week: a last recorded price, not a live one. */
  staleSince?: string | null;
}

export type Currency = "KES" | "USD";

/** Counters quoted in US dollars; every other code on the NSE is in Kenya shillings. Mirrors USD_CODES in the API's quote-status.ts. */
const USD_CODES = new Set(["ALP", "TRFC"]);
export const currencyOfTicker = (ticker: string): Currency => (USD_CODES.has(ticker.trim().toUpperCase()) ? "USD" : "KES");

/** How a price is written in running text: "KSh 12.50" or "US$ 1.31". */
export function currencyPrefix(currency?: Currency | null): string {
  return currency === "USD" ? "US$" : "KSh";
}

/** "18 Aug 2026" from a YYYY-MM-DD day. Fixed to UTC because the input is a calendar date, not an instant. */
export function formatQuoteDay(ymd: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }).format(new Date(`${ymd}T00:00:00Z`));
}

/** Latest delayed quote for a ticker, or null on any failure - a missing price must never break a company page. */
export async function getMarketQuote(ticker: string): Promise<MarketQuote | null> {
  const base = process.env.NEXT_PUBLIC_API_URL;
  if (!base) return null;
  try {
    const res = await fetch(`${base}/public/market-data/${encodeURIComponent(ticker.toUpperCase())}`, { next: { revalidate: 300 } });
    if (!res.ok) return null;
    const quote = (await res.json()) as MarketQuote;
    // A price of 0 is the feed saying it has none, not a price.
    return quote.price > 0 ? quote : null;
  } catch {
    return null;
  }
}

/** Fixed Nairobi time so the server render and the browser agree. */
export function formatQuoteTime(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Nairobi", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));
}
