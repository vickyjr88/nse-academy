"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getAccessToken } from "@/lib/ebook";
import { useSubscription } from "@/hooks/useSubscription";
import { TierGate } from "@/components/TierGate";
import { EstimateBadge } from "@/components/EstimateBadge";
import {
  type Broker,
  type PaginatedTrades,
  type Trade,
  type TradeFilters,
  deleteTrade,
  listBrokers,
  listTrades,
  updateTrade,
} from "@/lib/journal";

const KES = new Intl.NumberFormat("en-KE", { maximumFractionDigits: 2 });
const KES0 = new Intl.NumberFormat("en-KE", { maximumFractionDigits: 0 });
const PAGE_SIZE = 25;

type Filters = { ticker: string; side: "" | "BUY" | "SELL"; source: "" | "MANUAL" | "CDSC_IMPORT"; brokerId: string; from: string; to: string };
const NO_FILTERS: Filters = { ticker: "", side: "", source: "", brokerId: "", from: "", to: "" };

const inputClass = "h-10 px-3 border border-gray-200 rounded-lg text-sm bg-white text-gray-900";

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-sm">
      <p className="text-[11px] text-gray-400 uppercase tracking-wide">{label}</p>
      <p className="text-xl font-bold text-gray-900 mt-1">{value}</p>
      {note && <p className="text-xs text-gray-500 mt-0.5">{note}</p>}
    </div>
  );
}

/** The price of one trade. When it is an estimate, the member can type the real contract-note price right here. */
function PriceCell({ trade, onSaved }: { trade: Trade; onSaved: () => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) {
      setError("Enter a price above 0");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await updateTrade(trade.id, { pricePerShare: n });
      setEditing(false);
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  if (editing) {
    return (
      <div className="flex flex-col items-end gap-1">
        <div className="flex items-center gap-1">
          <input
            autoFocus
            inputMode="decimal"
            aria-label={`Real price per share for ${trade.ticker}`}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && save()}
            placeholder={String(trade.pricePerShare)}
            className="h-8 w-24 px-2 border border-gray-300 rounded-md text-sm text-right"
          />
          <button onClick={save} disabled={saving} className="h-8 px-2 text-xs font-semibold text-white bg-emerald-600 rounded-md disabled:opacity-50">
            {saving ? "…" : "Save"}
          </button>
          <button onClick={() => setEditing(false)} className="h-8 px-2 text-xs text-gray-500">
            Cancel
          </button>
        </div>
        {error && <span className="text-xs text-red-600">{error}</span>}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <span className="text-gray-900">{KES.format(trade.pricePerShare)}</span>
      {trade.priceEstimated && (
        <span className="flex flex-col items-end gap-0.5">
          <EstimateBadge title="Found on your CDSC statement. The statement has no prices, so this is the market price on the day. Enter your contract-note price." />
          <button onClick={() => setEditing(true)} className="text-xs font-semibold text-emerald-700 hover:underline whitespace-nowrap">
            Enter real price
          </button>
        </span>
      )}
    </div>
  );
}

export default function MyTradesPage() {
  const router = useRouter();
  const { tier, loading: subLoading } = useSubscription();
  const [loading, setLoading] = useState(true);
  const [brokers, setBrokers] = useState<Broker[]>([]);
  const [result, setResult] = useState<PaginatedTrades | null>(null);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [tickers, setTickers] = useState<string[]>([]);

  const load = useCallback(async () => {
    const query: TradeFilters = { page, limit: PAGE_SIZE };
    if (filters.ticker) query.ticker = filters.ticker;
    if (filters.side) query.side = filters.side;
    if (filters.source) query.source = filters.source;
    if (filters.brokerId) query.brokerId = filters.brokerId;
    if (filters.from) query.from = filters.from;
    if (filters.to) query.to = filters.to;
    const r = await listTrades(query);
    setResult(r);
    if (r.tickers) setTickers(r.tickers);
  }, [filters, page]);

  useEffect(() => {
    const token = getAccessToken();
    if (!token) {
      router.push(`/auth/login?redirectTo=${encodeURIComponent("/dashboard/journal/trades")}`);
      return;
    }
    if (subLoading) return;
    if (tier === "free") return;
    Promise.all([load(), brokers.length ? Promise.resolve(brokers) : listBrokers().then(setBrokers)])
      .then(() => setError(""))
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load your trades"))
      .finally(() => setLoading(false));
  }, [router, tier, subLoading, load]); // eslint-disable-line react-hooks/exhaustive-deps

  function change(patch: Partial<Filters>) {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(1);
  }

  async function remove(t: Trade) {
    if (!confirm(`Delete this ${t.side.toLowerCase()} of ${t.quantity.toLocaleString()} ${t.ticker}?`)) return;
    try {
      await deleteTrade(t.id);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete the trade");
    }
  }

  if (subLoading || (loading && tier !== "free")) {
    return <div className="text-center py-20 text-gray-400">Loading your trades…</div>;
  }

  if (tier === "free") {
    return (
      <TierGate required="intermediary" currentTier={tier} loading={false} featureName="Trade Journal">
        {null}
      </TierGate>
    );
  }

  const s = result?.summary;
  const trades = result?.data ?? [];
  const filtered = JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);

  return (
    <div className="max-w-6xl mx-auto">
      <div className="mb-6">
        <Link href="/dashboard/journal" className="text-xs text-emerald-600 hover:underline">
          ← Back to journal
        </Link>
        <h1 className="text-3xl font-bold text-gray-900 mt-2">My Trades</h1>
        <p className="text-gray-500 mt-2 max-w-2xl">
          Every buy and sell in your journal, whether you logged it yourself or it was found on a CDSC statement you
          uploaded. Upload a newer statement from the journal page to bring this list up to date.
        </p>
      </div>

      {error && <div className="mb-6 bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700">{error}</div>}

      {s && s.estimatedCount > 0 && (
        <div className="mb-6 bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-900">
          <EstimateBadge /> <span className="ml-1">
            {s.estimatedCount} of these trade{s.estimatedCount === 1 ? "" : "s"} came from a CDSC statement, which shows
            quantities but no prices, so they use the market price on the day. Enter the price from your contract note on
            each one, and your realized gains become exact.
          </span>
        </div>
      )}

      {s && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
          <Tile label={filtered ? "Trades matching" : "Trades"} value={s.count.toLocaleString()} note={`${s.buys} buys, ${s.sells} sells`} />
          <Tile label="Bought" value={`KES ${KES0.format(s.boughtKes)}`} note="including fees" />
          <Tile label="Sold" value={`KES ${KES0.format(s.soldKes)}`} note="after fees" />
          <Tile label="Fees paid" value={`KES ${KES0.format(s.feesKes)}`} />
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-end gap-3" role="group" aria-label="Filter trades">
        <label className="text-xs text-gray-500">
          Stock
          <select value={filters.ticker} onChange={(e) => change({ ticker: e.target.value })} className={`${inputClass} block mt-1`}>
            <option value="">All stocks</option>
            {tickers.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-gray-500">
          Type
          <select value={filters.side} onChange={(e) => change({ side: e.target.value as Filters["side"] })} className={`${inputClass} block mt-1`}>
            <option value="">Buys and sells</option>
            <option value="BUY">Buys</option>
            <option value="SELL">Sells</option>
          </select>
        </label>
        <label className="text-xs text-gray-500">
          Broker
          <select value={filters.brokerId} onChange={(e) => change({ brokerId: e.target.value })} className={`${inputClass} block mt-1`}>
            <option value="">All brokers</option>
            {brokers.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-gray-500">
          Where it came from
          <select value={filters.source} onChange={(e) => change({ source: e.target.value as Filters["source"] })} className={`${inputClass} block mt-1`}>
            <option value="">Anywhere</option>
            <option value="MANUAL">Logged by me</option>
            <option value="CDSC_IMPORT">Found on a statement</option>
          </select>
        </label>
        <label className="text-xs text-gray-500">
          From
          <input type="date" value={filters.from} max={filters.to || undefined} onChange={(e) => change({ from: e.target.value })} className={`${inputClass} block mt-1`} />
        </label>
        <label className="text-xs text-gray-500">
          To
          <input type="date" value={filters.to} min={filters.from || undefined} onChange={(e) => change({ to: e.target.value })} className={`${inputClass} block mt-1`} />
        </label>
        {filtered && (
          <button onClick={() => change(NO_FILTERS)} className="h-10 px-3 text-sm font-semibold text-gray-600 hover:underline">
            Clear filters
          </button>
        )}
      </div>

      {trades.length === 0 ? (
        <div className="bg-white border border-gray-200 rounded-2xl p-10 text-center text-gray-500 shadow-sm">
          {filtered ? (
            <p>No trades match these filters.</p>
          ) : (
            <>
              <p className="font-semibold text-gray-700">No trades yet</p>
              <p className="text-sm mt-1">
                Log a trade on the{" "}
                <Link href="/dashboard/journal" className="text-emerald-700 underline">
                  journal page
                </Link>
                , or upload a CDSC statement and the buys and sells on it are recorded for you.
              </p>
            </>
          )}
        </div>
      ) : (
        <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-gray-400 uppercase border-b border-gray-100">
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Stock</th>
                <th className="px-4 py-3">Broker</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3 text-right">Quantity</th>
                <th className="px-4 py-3 text-right">Price</th>
                <th className="px-4 py-3 text-right">Fees</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {trades.map((t) => (
                <tr key={t.id} className="border-b border-gray-50 last:border-0 align-top">
                  <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{new Date(t.tradeDate).toLocaleDateString("en-KE", { timeZone: "UTC" })}</td>
                  <td className="px-4 py-3">
                    <Link href={`/companies/${encodeURIComponent(t.ticker)}`} className="font-semibold text-gray-900 hover:underline">
                      {t.ticker}
                    </Link>
                    {t.companyName && <p className="text-xs text-gray-400">{t.companyName}</p>}
                  </td>
                  <td className="px-4 py-3 text-gray-500">{t.broker.name}</td>
                  <td className="px-4 py-3">
                    <span className={`text-[10px] font-black uppercase px-2 py-1 rounded-full ${t.side === "BUY" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
                      {t.side === "BUY" ? "Buy" : "Sell"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right text-gray-900">{t.quantity.toLocaleString()}</td>
                  <td className="px-4 py-3 text-right">
                    <PriceCell trade={t} onSaved={load} />
                  </td>
                  <td className="px-4 py-3 text-right text-gray-500">{KES.format(t.feesKes)}</td>
                  <td className="px-4 py-3 text-right font-semibold text-gray-900">{KES.format(t.totalKes)}</td>
                  <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">{t.source === "CDSC_IMPORT" ? "CDSC statement" : "Logged by you"}</td>
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => remove(t)} className="text-xs text-red-500 hover:text-red-700">
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {result && result.totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 mt-4">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1}
            className="px-4 py-2 rounded-lg border border-gray-200 text-sm hover:bg-gray-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            ← Previous
          </button>
          <span className="px-4 py-2 text-sm text-gray-500">
            Page {result.page} of {result.totalPages}
          </span>
          <button
            onClick={() => setPage((p) => Math.min(result.totalPages, p + 1))}
            disabled={page >= result.totalPages}
            className="px-4 py-2 rounded-lg border border-gray-200 text-sm hover:bg-gray-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Next →
          </button>
        </div>
      )}
    </div>
  );
}
