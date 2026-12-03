"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getAccessToken } from "@/lib/ebook";
import { useSubscription } from "@/hooks/useSubscription";
import { TierGate } from "@/components/TierGate";
import { SetAlertModal } from "@/components/SetAlertModal";
import { type PriceAlert, deleteAlert, distanceToTarget, listAlerts } from "@/lib/alerts";
import { currencyOfTicker, currencyPrefix } from "@/lib/market-quote";
import { type QuoteLite, getAllQuotes } from "@/lib/watchlist";

const MONEY = new Intl.NumberFormat("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = (ticker: string, n: number) => `${currencyPrefix(currencyOfTicker(ticker))} ${MONEY.format(n)}`;

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric" }) : "");

type Editor = { mode: "new" } | { mode: "edit"; alert: PriceAlert } | null;

export default function AlertsPage() {
  const router = useRouter();
  const { tier, loading: subLoading } = useSubscription();
  const [loading, setLoading] = useState(true);
  const [alerts, setAlerts] = useState<PriceAlert[]>([]);
  const [quotes, setQuotes] = useState<QuoteLite[]>([]);
  const [editor, setEditor] = useState<Editor>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const [a, q] = await Promise.all([listAlerts(), getAllQuotes()]);
    setAlerts(a);
    setQuotes(q);
  }, []);

  useEffect(() => {
    const token = getAccessToken();
    if (!token) {
      router.push(`/auth/login?redirectTo=${encodeURIComponent("/dashboard/alerts")}`);
      return;
    }
    if (subLoading || tier === "free") return;
    load()
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load your alerts"))
      .finally(() => setLoading(false));
  }, [router, tier, subLoading, load]);

  const byTicker = useMemo(() => new Map(quotes.map((q) => [q.ticker, q])), [quotes]);
  const waiting = alerts.filter((a) => a.status === "pending");
  const fired = alerts.filter((a) => a.status === "triggered");

  async function remove(a: PriceAlert) {
    if (!confirm(`Delete the ${a.ticker} alert at ${money(a.ticker, a.targetPrice)}?`)) return;
    try {
      await deleteAlert(a.id);
      setAlerts((prev) => prev.filter((x) => x.id !== a.id));
      setNote("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete the alert");
    }
  }

  async function saved(a: PriceAlert) {
    setError("");
    setNote(
      a.alreadyMet
        ? `Saved. ${a.ticker} is already past that price, so you will be told at the next price update.`
        : `Saved. We will email you and notify you here when ${a.ticker} gets there.`,
    );
    await load().catch(() => undefined);
  }

  if (subLoading || (loading && tier !== "free")) {
    return <div className="text-center py-20 text-gray-400">Loading your alerts…</div>;
  }

  if (tier === "free") {
    return (
      <TierGate required="intermediary" currentTier={tier} loading={false} featureName="Price Alerts">
        {null}
      </TierGate>
    );
  }

  const row = (a: PriceAlert) => {
    const q = byTicker.get(a.ticker);
    const gap = a.status === "pending" ? distanceToTarget(a.direction, a.targetPrice, q?.price ?? null) : null;
    return (
      <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
        <div className="min-w-0">
          <p className="flex items-center gap-2">
            <Link href={`/companies/${encodeURIComponent(a.ticker)}`} className="font-bold text-gray-900 hover:underline">
              {a.ticker}
            </Link>
            <span className="text-sm text-gray-700">
              {a.direction === "ABOVE" ? "Above ↑" : "Below ↓"} <span className="font-semibold">{money(a.ticker, a.targetPrice)}</span>
            </span>
          </p>
          <p className="text-xs text-gray-500 mt-0.5">
            {q ? `${q.name}. Now ${money(a.ticker, q.price)}` : "No current price"}
            {gap ? ` · ${gap}` : ""}
            {a.status === "triggered" && a.triggeredAt ? ` · went off ${day(a.triggeredAt)}` : ` · set ${day(a.createdAt)}`}
          </p>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <button onClick={() => setEditor({ mode: "edit", alert: a })} className="font-semibold text-emerald-700 hover:underline">
            {a.status === "triggered" ? "Set again" : "Edit"}
          </button>
          <button onClick={() => remove(a)} className="text-red-500 hover:text-red-700">
            Delete
          </button>
        </div>
      </li>
    );
  };

  return (
    <div className="max-w-3xl mx-auto">
      <div className="mb-6 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Price Alerts</h1>
          <p className="text-gray-500 mt-2 max-w-xl">
            Get an email and an in-app notice when a stock reaches a price you choose. An alert goes off once; edit it to set it again.
          </p>
        </div>
        <button onClick={() => setEditor({ mode: "new" })} className="inline-flex items-center justify-center h-11 px-5 font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-all text-sm">
          + New alert
        </button>
      </div>

      {note && <div role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{note}</div>}
      {error && <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}

      <section aria-labelledby="waiting">
        <h2 id="waiting" className="text-lg font-bold text-gray-900 mb-3">
          Waiting{waiting.length ? ` (${waiting.length})` : ""}
        </h2>
        {waiting.length === 0 ? (
          <div className="bg-white border border-dashed border-gray-200 rounded-2xl p-8 text-center text-gray-500">
            <p className="font-semibold text-gray-700">No alerts waiting</p>
            <p className="text-sm mt-1">Set one for any listed stock and we will tell you when it gets there.</p>
          </div>
        ) : (
          <ul className="bg-white border border-gray-200 rounded-2xl shadow-sm divide-y divide-gray-100">{waiting.map(row)}</ul>
        )}
      </section>

      {fired.length > 0 && (
        <section aria-labelledby="fired" className="mt-8">
          <h2 id="fired" className="text-lg font-bold text-gray-900 mb-3">
            Went off ({fired.length})
          </h2>
          <ul className="bg-white border border-gray-200 rounded-2xl shadow-sm divide-y divide-gray-100">{fired.map(row)}</ul>
        </section>
      )}

      <p className="mt-6 text-xs text-gray-400">Prices are delayed and for information only. Not investment advice.</p>

      {editor && <SetAlertModal alert={editor.mode === "edit" ? editor.alert : undefined} onClose={() => setEditor(null)} onSaved={saved} />}
    </div>
  );
}
