"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { QuoteLite, SignedOutError, WatchEntry, followStock, getAllQuotes, getSuggestions, getWatchlist, unfollowStock } from "@/lib/watchlist";

const pct = (n: number | null) => (n == null ? "no trade" : `${n > 0 ? "+" : ""}${n.toFixed(2)}%`);
const tone = (n: number | null) => (n == null || n === 0 ? "text-gray-500" : n > 0 ? "text-emerald-700" : "text-rose-600");

export default function WatchlistPage() {
  const router = useRouter();
  const [list, setList] = useState<WatchEntry[] | null>(null);
  const [quotes, setQuotes] = useState<QuoteLite[]>([]);
  const [suggested, setSuggested] = useState<{ ticker: string; name: string }[]>([]);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  const signOutRedirect = () => router.push(`/auth/login?redirectTo=${encodeURIComponent("/dashboard/watchlist")}`);

  useEffect(() => {
    Promise.all([getWatchlist(), getSuggestions(), getAllQuotes()])
      .then(([w, s, q]) => {
        setList(w);
        setSuggested(s);
        setQuotes(q);
      })
      .catch((e) => (e instanceof SignedOutError ? signOutRedirect() : setError(e.message)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const followed = useMemo(() => new Set((list ?? []).map((w) => w.ticker)), [list]);
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return quotes.filter((r) => r.ticker.toLowerCase().includes(q) || r.name.toLowerCase().includes(q)).slice(0, 8);
  }, [query, quotes]);

  async function change(ticker: string, follow: boolean) {
    setBusy(ticker);
    setError("");
    try {
      setList(follow ? await followStock(ticker) : await unfollowStock(ticker));
    } catch (e) {
      if (e instanceof SignedOutError) signOutRedirect();
      else setError(e instanceof Error ? e.message : "Could not save that");
    } finally {
      setBusy(null);
    }
  }

  const chip = (ticker: string, name: string) => (
    <button
      key={ticker}
      type="button"
      onClick={() => change(ticker, !followed.has(ticker))}
      disabled={busy === ticker}
      aria-pressed={followed.has(ticker)}
      title={name}
      className={`rounded-full border px-3 py-1.5 text-sm font-semibold transition-colors disabled:opacity-60 ${
        followed.has(ticker) ? "border-emerald-600 bg-emerald-600 text-white" : "border-gray-200 text-gray-700 hover:border-emerald-400 hover:text-emerald-700"
      }`}
    >
      {followed.has(ticker) ? "✓ " : "+ "}
      {ticker}
    </button>
  );

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold text-gray-900">Your watchlist</h1>
      <p className="mt-1 text-gray-600">
        The stocks you follow appear in your evening digest, with their closing price and move. Free for every member.
      </p>

      {error ? <p role="alert" className="mt-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p> : null}

      <section className="mt-8" aria-labelledby="add">
        <h2 id="add" className="text-sm font-bold uppercase tracking-widest text-gray-400">Add a stock</h2>
        <label className="sr-only" htmlFor="find">Search by name or code</label>
        <input
          id="find"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name or code, e.g. Safaricom or SCOM"
          className="mt-3 w-full rounded-xl border border-gray-200 px-4 py-3 text-base focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
          autoComplete="off"
        />
        {matches.length > 0 ? (
          <ul className="mt-2 divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-100">
            {matches.map((m) => (
              <li key={m.ticker} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="min-w-0">
                  <span className="font-semibold text-gray-900">{m.ticker}</span> <span className="truncate text-sm text-gray-500">{m.name}</span>
                </span>
                <button
                  type="button"
                  onClick={() => change(m.ticker, !followed.has(m.ticker))}
                  disabled={busy === m.ticker}
                  className="shrink-0 rounded-full border border-emerald-600 px-3 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-60"
                >
                  {followed.has(m.ticker) ? "Stop following" : "Follow"}
                </button>
              </li>
            ))}
          </ul>
        ) : query.trim() ? (
          <p className="mt-2 text-sm text-gray-500">No stock matches that.</p>
        ) : null}

        {suggested.length > 0 ? (
          <div className="mt-4">
            <p className="text-sm text-gray-500">Most traded lately</p>
            <div className="mt-2 flex flex-wrap gap-2">{suggested.map((s) => chip(s.ticker, s.name))}</div>
          </div>
        ) : null}
      </section>

      <section className="mt-10" aria-labelledby="mine">
        <h2 id="mine" className="text-sm font-bold uppercase tracking-widest text-gray-400">Following{list ? ` (${list.length})` : ""}</h2>
        {list === null ? (
          <p className="mt-3 text-gray-500">Loading...</p>
        ) : list.length === 0 ? (
          <p className="mt-3 rounded-xl bg-gray-50 p-5 text-gray-600">Nothing yet. Pick a few above and they will be in tonight&apos;s digest.</p>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-xl border border-gray-100">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-3">Stock</th>
                  <th className="px-4 py-3 text-right">Last close</th>
                  <th className="px-4 py-3 text-right">Day</th>
                  <th className="px-4 py-3"><span className="sr-only">Remove</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {list.map((w) => (
                  <tr key={w.ticker}>
                    <td className="px-4 py-3">
                      <Link href={`/companies/${w.ticker}`} className="font-semibold text-gray-900 hover:text-emerald-700">{w.ticker}</Link>
                      <span className="ml-2 text-gray-500">{w.name !== w.ticker ? w.name : ""}</span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{w.price == null ? "-" : w.price.toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    <td className={`px-4 py-3 text-right tabular-nums font-semibold ${tone(w.changePct)}`}>{pct(w.changePct)}</td>
                    <td className="px-4 py-3 text-right">
                      <button type="button" onClick={() => change(w.ticker, false)} disabled={busy === w.ticker} className="text-xs font-semibold text-gray-500 hover:text-rose-600 disabled:opacity-60" aria-label={`Stop following ${w.ticker}`}>
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-4 text-xs text-gray-400">Prices are delayed and for information only. Not investment advice.</p>
      </section>
    </div>
  );
}
