"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { SignedOutError, followStock, getWatchlist, signedIn, unfollowStock } from "@/lib/watchlist";

/**
 * Follow or stop following one stock. Signed-out visitors get a link to create an account instead, which is also the
 * easiest way into the evening digest. `compact` is for tight places such as a table row.
 */
export default function FollowButton({ ticker, compact = false }: { ticker: string; compact?: boolean }) {
  const [state, setState] = useState<"loading" | "out" | "no" | "yes">("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!signedIn()) {
      setState("out");
      return;
    }
    let live = true;
    getWatchlist()
      .then((list) => live && setState(list.some((w) => w.ticker === ticker) ? "yes" : "no"))
      .catch((e) => live && setState(e instanceof SignedOutError ? "out" : "no"));
    return () => {
      live = false;
    };
  }, [ticker]);

  async function toggle() {
    setBusy(true);
    setError("");
    try {
      const list = state === "yes" ? await unfollowStock(ticker) : await followStock(ticker);
      setState(list.some((w) => w.ticker === ticker) ? "yes" : "no");
    } catch (e) {
      if (e instanceof SignedOutError) setState("out");
      else setError(e instanceof Error ? e.message : "Could not save that");
    } finally {
      setBusy(false);
    }
  }

  const size = compact ? "px-3 py-1.5 text-xs" : "px-4 py-2 text-sm";
  if (state === "out") {
    return (
      <Link href={`/auth/register?redirectTo=${encodeURIComponent(`/companies/${ticker}`)}`} className={`inline-flex items-center rounded-full border border-emerald-600 font-semibold text-emerald-700 hover:bg-emerald-50 ${size}`}>
        + Follow {ticker}
      </Link>
    );
  }
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={toggle}
        disabled={busy || state === "loading"}
        aria-pressed={state === "yes"}
        className={`inline-flex items-center rounded-full border font-semibold transition-colors disabled:opacity-60 ${size} ${
          state === "yes" ? "border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700" : "border-emerald-600 text-emerald-700 hover:bg-emerald-50"
        }`}
      >
        {state === "yes" ? "✓ Following" : `+ Follow ${ticker}`}
      </button>
      {error ? <span role="alert" className="text-xs text-rose-600">{error}</span> : null}
    </span>
  );
}
