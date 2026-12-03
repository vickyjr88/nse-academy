"use client";

import { useEffect, useMemo, useState } from "react";
import { type PriceAlert, createAlert, updateAlert } from "@/lib/alerts";
import { currencyOfTicker, currencyPrefix } from "@/lib/market-quote";
import { type QuoteLite, getAllQuotes } from "@/lib/watchlist";

interface SetAlertModalProps {
  /** Fixed stock, e.g. from a stock card. Leave out to let the member choose any listed stock. */
  ticker?: string;
  /** Edit this alert (an alert that already fired is armed again when saved). */
  alert?: PriceAlert;
  onClose: () => void;
  onCreated?: () => void;
  /** Called with the saved alert, which says whether the price is already past the target. */
  onSaved?: (alert: PriceAlert) => void;
}

export function SetAlertModal({ ticker: fixedTicker, alert, onClose, onCreated, onSaved }: SetAlertModalProps) {
  const editing = !!alert;
  const [stock, setStock] = useState(alert?.ticker ?? fixedTicker ?? "");
  const [targetPrice, setTargetPrice] = useState(alert ? String(alert.targetPrice) : "");
  const [direction, setDirection] = useState<"ABOVE" | "BELOW">(alert?.direction ?? "ABOVE");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [quotes, setQuotes] = useState<QuoteLite[]>([]);

  useEffect(() => {
    let live = true;
    getAllQuotes().then((q) => live && setQuotes(q));
    return () => {
      live = false;
    };
  }, []);

  const code = stock.trim().toUpperCase();
  const quote = useMemo(() => quotes.find((q) => q.ticker === code), [quotes, code]);
  const chooseStock = !editing && !fixedTicker;
  const reArming = alert?.status === "triggered";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const price = Number(targetPrice);
    if (!code) {
      setError("Choose a stock.");
      return;
    }
    if (!price || price <= 0) {
      setError("Enter a valid target price.");
      return;
    }
    setSaving(true);
    try {
      const saved = alert ? await updateAlert(alert.id, { targetPrice: price, direction }) : await createAlert({ ticker: code, targetPrice: price, direction });
      onCreated?.();
      onSaved?.(saved);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the alert");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={editing ? "Edit price alert" : "New price alert"} className="bg-white rounded-2xl p-6 w-full max-w-sm shadow-xl" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-lg font-bold text-gray-900 mb-1">{reArming ? "Set this alert again" : editing ? "Edit price alert" : "New price alert"}</h3>
        <p className="text-sm text-gray-500 mb-5">
          {reArming
            ? "This alert has already gone off. Saving it arms it again."
            : "We'll email you and notify you in-app when the price hits your target."}
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          {chooseStock ? (
            <div>
              <label htmlFor="set-alert-stock" className="block text-xs font-semibold text-gray-500 mb-1">Stock</label>
              <input
                id="set-alert-stock"
                autoFocus
                list="set-alert-stocks"
                value={stock}
                onChange={(e) => {
                  setStock(e.target.value);
                  setError("");
                }}
                placeholder="Search by code or name, e.g. SCOM"
                autoComplete="off"
                className="w-full h-11 px-3 border border-gray-200 rounded-lg text-sm uppercase placeholder:normal-case"
              />
              <datalist id="set-alert-stocks">
                {quotes.map((q) => (
                  <option key={q.ticker} value={q.ticker}>
                    {q.name}
                  </option>
                ))}
              </datalist>
            </div>
          ) : (
            <p className="text-sm text-gray-700">
              Stock: <span className="font-semibold">{code}</span>
            </p>
          )}
          {quote && (
            <p className="text-xs text-gray-500">
              {quote.name}. Last price {currencyPrefix(currencyOfTicker(quote.ticker))} {quote.price.toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.
            </p>
          )}

          <div>
            <label className="block text-xs font-semibold text-gray-500 mb-1">Alert me when price is</label>
            <div className="flex gap-2">
              <button
                type="button"
                aria-pressed={direction === "ABOVE"}
                onClick={() => setDirection("ABOVE")}
                className={`flex-1 h-11 rounded-lg text-sm font-semibold border transition-colors ${
                  direction === "ABOVE" ? "bg-emerald-600 text-white border-emerald-600" : "bg-white text-gray-600 border-gray-200 hover:border-gray-300"
                }`}
              >
                Above ↑
              </button>
              <button
                type="button"
                aria-pressed={direction === "BELOW"}
                onClick={() => setDirection("BELOW")}
                className={`flex-1 h-11 rounded-lg text-sm font-semibold border transition-colors ${
                  direction === "BELOW" ? "bg-red-600 text-white border-red-600" : "bg-white text-gray-600 border-gray-200 hover:border-gray-300"
                }`}
              >
                Below ↓
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="set-alert-target-price" className="block text-xs font-semibold text-gray-500 mb-1">
              Target price ({currencyOfTicker(code) === "USD" ? "US$" : "KES"})
            </label>
            <input
              id="set-alert-target-price"
              autoFocus={!chooseStock}
              type="number"
              min={0.01}
              step={0.01}
              value={targetPrice}
              onChange={(e) => setTargetPrice(e.target.value)}
              placeholder="e.g. 18.50"
              className="w-full h-11 px-3 border border-gray-200 rounded-lg text-sm"
            />
          </div>

          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="flex-1 h-11 rounded-xl text-sm font-semibold text-gray-600 border border-gray-200 hover:bg-gray-50">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="flex-1 h-11 rounded-xl text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50">
              {saving ? "Saving…" : reArming ? "Set again" : editing ? "Save changes" : "Set alert"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
