import { getAccessToken } from "@/lib/ebook";

export interface WatchEntry {
  ticker: string;
  name: string;
  price: number | null;
  changePct: number | null;
  updatedAt: string | null;
}

export interface QuoteLite {
  ticker: string;
  name: string;
  price: number;
  changePct: number;
}

const api = (path: string) => `${process.env.NEXT_PUBLIC_API_URL}${path}`;

/** Thrown when the member is not signed in (or the session ended), so callers can send them to sign in. */
export class SignedOutError extends Error {}

async function call<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const token = getAccessToken();
  if (!token) throw new SignedOutError("Sign in to follow stocks");
  const res = await fetch(api(path), {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 401) throw new SignedOutError("Your session has ended. Sign in again.");
  if (!res.ok) {
    const detail = await res.json().catch(() => ({}));
    throw new Error(Array.isArray(detail.message) ? detail.message.join(" ") : detail.message || `Request failed (${res.status})`);
  }
  return res.json();
}

export const getWatchlist = () => call<WatchEntry[]>("/watchlist");
export const followStock = (ticker: string) => call<WatchEntry[]>(`/watchlist/${encodeURIComponent(ticker)}`, "PUT");
export const unfollowStock = (ticker: string) => call<WatchEntry[]>(`/watchlist/${encodeURIComponent(ticker)}`, "DELETE");
export const followStocks = (tickers: string[]) => call<WatchEntry[]>("/watchlist", "POST", { tickers });
export const getSuggestions = () => call<{ ticker: string; name: string }[]>("/watchlist/suggestions");

/** Every listed stock's latest quote. Public, so it works for the search box on any page. */
export async function getAllQuotes(): Promise<QuoteLite[]> {
  const res = await fetch(api("/public/market-data"));
  if (!res.ok) return [];
  const rows = (await res.json()) as QuoteLite[];
  return rows.map((r) => ({ ticker: r.ticker, name: r.name, price: r.price, changePct: r.changePct }));
}

export const signedIn = () => !!getAccessToken();
