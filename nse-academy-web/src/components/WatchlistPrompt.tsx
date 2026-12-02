"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { SignedOutError, followStocks, getSuggestions, getWatchlist } from "@/lib/watchlist";

/** On the dashboard home, for a member who follows nothing yet: pick a few and the digest becomes theirs. */
export default function WatchlistPrompt() {
  const [options, setOptions] = useState<{ ticker: string; name: string }[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [state, setState] = useState<"hidden" | "show" | "saving" | "done">("hidden");
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    Promise.all([getWatchlist(), getSuggestions()])
      .then(([list, s]) => {
        if (!live || list.length > 0 || s.length === 0) return;
        setOptions(s.slice(0, 8));
        setPicked(new Set(s.slice(0, 3).map((x) => x.ticker)));
        setState("show");
      })
      .catch((e) => {
        if (!(e instanceof SignedOutError)) console.error(e);
      });
    return () => {
      live = false;
    };
  }, []);

  if (state === "hidden") return null;
  if (state === "done") {
    return (
      <div className="mb-6 rounded-2xl border border-emerald-100 bg-emerald-50 p-5 text-emerald-900" role="status">
        Done. These are in tonight&apos;s digest.{" "}
        <Link href="/dashboard/watchlist" className="font-semibold underline">See your watchlist</Link>
      </div>
    );
  }

  const toggle = (t: string) =>
    setPicked((p) => {
      const next = new Set(p);
      if (next.has(t)) next.delete(t);
      else next.add(t);
      return next;
    });

  async function save() {
    setState("saving");
    setError("");
    try {
      await followStocks([...picked]);
      setState("done");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save that");
      setState("show");
    }
  }

  return (
    <section className="mb-6 rounded-2xl border border-emerald-100 bg-emerald-50/60 p-5" aria-labelledby="wl-title">
      <h2 id="wl-title" className="text-lg font-bold text-gray-900">Which stocks do you follow?</h2>
      <p className="mt-1 text-sm text-gray-600">Pick a few. Their closing price and move go into your evening email, so it is about your stocks and not just the market.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o.ticker}
            type="button"
            onClick={() => toggle(o.ticker)}
            aria-pressed={picked.has(o.ticker)}
            title={o.name}
            className={`rounded-full border px-3 py-1.5 text-sm font-semibold transition-colors ${picked.has(o.ticker) ? "border-emerald-600 bg-emerald-600 text-white" : "border-gray-200 bg-white text-gray-700 hover:border-emerald-400"}`}
          >
            {picked.has(o.ticker) ? "✓ " : "+ "}
            {o.ticker}
          </button>
        ))}
      </div>
      {error ? <p role="alert" className="mt-2 text-sm text-rose-700">{error}</p> : null}
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <button type="button" onClick={save} disabled={picked.size === 0 || state === "saving"} className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
          {state === "saving" ? "Saving..." : `Follow ${picked.size} stock${picked.size === 1 ? "" : "s"}`}
        </button>
        <Link href="/dashboard/watchlist" className="text-sm font-semibold text-emerald-700 hover:underline">Search for others</Link>
      </div>
    </section>
  );
}
