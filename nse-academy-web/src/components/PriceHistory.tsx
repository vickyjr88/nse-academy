"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { currencyPrefix } from "@/lib/market-quote";
import { DailyPoint, PERIODS, Period, compact, fmtPct, fmtPrice, fullDay, monthYear, pickDays, priceAxis, shortDay, summarise } from "@/lib/price-history";

const PRICE_H = 230;
const VOL_H = 56;
const GAP = 14;
const PAD = { l: 46, r: 10, t: 12, b: 24 };
const GREEN = "#047857";

/**
 * A stock's closing price over a period the visitor picks, with the shares traded under it. Drawn as plain SVG: no chart
 * library, so it is light and the server already renders the figures a search engine reads.
 */
export default function PriceHistory({ name, ticker, points, repeatedDays, currency }: { name: string; ticker: string; points: DailyPoint[]; repeatedDays: number; currency?: "KES" | "USD" }) {
  const unit = currencyPrefix(currency);
  const [period, setPeriod] = useState<Period>("3M");
  const [hover, setHover] = useState<number | null>(null);
  const [width, setWidth] = useState(680);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const update = () => setWidth(Math.max(280, Math.floor(el.clientWidth)));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const days = useMemo(() => pickDays(points, period), [points, period]);
  const s = useMemo(() => summarise(days), [days]);
  if (!s) return null;

  const up = s.change > 0;
  const down = s.change < 0;
  const tone = up ? "text-emerald-700 bg-emerald-50" : down ? "text-rose-600 bg-rose-50" : "text-gray-600 bg-gray-100";
  const { domain, ticks, decimals } = priceAxis(s.low.price, s.high.price);

  const plotW = width - PAD.l - PAD.r;
  const n = days.length;
  // Each day gets an equal slot and sits in the middle of it, so a price and its volume bar line up.
  const slot = plotW / n;
  const x = (i: number) => PAD.l + slot * (i + 0.5);
  const y = (v: number) => PAD.t + (1 - (v - domain[0]) / (domain[1] - domain[0])) * (PRICE_H - PAD.t);
  const volMax = Math.max(...days.map((d) => d.volume), 1);
  const volTop = PRICE_H + GAP;
  const vy = (v: number) => volTop + (1 - v / volMax) * (VOL_H - 4);
  const totalH = PRICE_H + GAP + VOL_H + PAD.b;

  const line = days.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d.price).toFixed(1)}`).join("");
  const area = `${line}L${x(n - 1).toFixed(1)},${PRICE_H}L${x(0).toFixed(1)},${PRICE_H}Z`;
  const long = Date.parse(s.last.date) - Date.parse(s.first.date) > 200 * 86_400_000;
  const labelCount = Math.max(2, Math.min(6, Math.floor(plotW / 90)));
  const labelAt = Array.from({ length: labelCount }, (_, k) => Math.round((k * (n - 1)) / (labelCount - 1)));
  const startsLate = period !== "ALL" && s.first.date === points[0].date && ["6M", "1Y"].includes(period);
  const h = hover != null ? days[hover] : null;

  function move(e: React.PointerEvent<SVGRectElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.floor(((e.clientX - r.left) / r.width) * n);
    setHover(Math.min(n - 1, Math.max(0, i)));
  }

  return (
    <section aria-labelledby="price-history" className="rounded-3xl border border-gray-100 bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 id="price-history" className="text-xl font-bold text-gray-900">{name} share price history</h2>
          <p className="mt-1 text-sm text-gray-500">
            Closing price on the NSE, in {unit}. {s.days > 1 ? `From the ${shortDay(s.first.date)} close to the ${shortDay(s.last.date)} close.` : `Close on ${fullDay(s.last.date)}.`}
          </p>
        </div>
        <div role="group" aria-label="Period" className="inline-flex flex-wrap overflow-hidden rounded-lg border border-gray-200 text-sm font-semibold">
          {PERIODS.map((p) => (
            <button
              key={p.value}
              type="button"
              aria-pressed={p.value === period}
              onClick={() => {
                setPeriod(p.value);
                setHover(null);
              }}
              className={`px-3 py-1.5 ${p.value === period ? "bg-emerald-50 text-emerald-800" : "text-gray-600 hover:bg-gray-50"}`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-baseline gap-3" aria-live="polite">
        <span className="text-3xl font-extrabold tabular-nums text-gray-900">{fmtPrice(s.last.price)}</span>
        {s.days > 1 ? (
          <span className={`rounded-full px-3 py-1 text-sm font-bold tabular-nums ${tone}`}>
            <span aria-hidden="true">{up ? "▲ " : down ? "▼ " : ""}</span>
            {s.change > 0 ? "+" : ""}
            {s.change.toFixed(2)} ({fmtPct(s.changePct)})
          </span>
        ) : null}
      </div>
      {startsLate ? <p className="mt-1 text-xs text-gray-400">Our records start on {fullDay(points[0].date)}.</p> : null}

      <div ref={box} className="relative mt-3 w-full">
        <svg
          width={width}
          height={totalH}
          role="img"
          aria-label={`${name} closing price from ${fullDay(s.first.date)} to ${fullDay(s.last.date)}: ${fmtPrice(s.first.price)} to ${fmtPrice(s.last.price)}, ${fmtPct(s.changePct)}. High ${fmtPrice(s.high.price)}, low ${fmtPrice(s.low.price)}.`}
          className="block max-w-full select-none"
        >
          <defs>
            <linearGradient id={`wash-${ticker}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={GREEN} stopOpacity="0.18" />
              <stop offset="100%" stopColor={GREEN} stopOpacity="0" />
            </linearGradient>
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.l} x2={width - PAD.r} y1={y(t)} y2={y(t)} stroke="#f1f5f4" />
              <text x={PAD.l - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#6b7280">{t.toFixed(decimals)}</text>
            </g>
          ))}
          <path d={area} fill={`url(#wash-${ticker})`} />
          <path d={line} fill="none" stroke={GREEN} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          {n > 1 ? (
            <>
              <circle cx={x(days.indexOf(s.high))} cy={y(s.high.price)} r="4" fill="#fff" stroke={GREEN} strokeWidth="2" />
              <circle cx={x(days.indexOf(s.low))} cy={y(s.low.price)} r="4" fill="#fff" stroke={GREEN} strokeWidth="2" />
            </>
          ) : (
            <circle cx={x(0)} cy={y(s.last.price)} r="5" fill={GREEN} stroke="#fff" strokeWidth="2" />
          )}
          {days.map((d, i) => (
            <rect key={d.date} x={x(i) - Math.max(1, slot * 0.36)} width={Math.max(2, slot * 0.72)} y={vy(d.volume)} height={volTop + VOL_H - 4 - vy(d.volume)} fill={GREEN} fillOpacity={hover === i ? 0.8 : 0.35} rx="2" />
          ))}
          <text x={PAD.l - 8} y={volTop + 10} textAnchor="end" fontSize="10" fill="#6b7280">{compact(volMax)}</text>
          <line x1={PAD.l} x2={width - PAD.r} y1={volTop + VOL_H - 4} y2={volTop + VOL_H - 4} stroke="#e5e7eb" />
          {labelAt.map((i, k) => (
            <text key={i} x={x(i)} y={totalH - 6} textAnchor={k === 0 ? "start" : k === labelAt.length - 1 ? "end" : "middle"} fontSize="11" fill="#6b7280">
              {long ? monthYear(days[i].date) : shortDay(days[i].date)}
            </text>
          ))}
          {h && hover != null ? (
            <>
              <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={volTop + VOL_H - 4} stroke="#9ca3af" strokeDasharray="3 3" />
              <circle cx={x(hover)} cy={y(h.price)} r="5" fill={GREEN} stroke="#fff" strokeWidth="2" />
            </>
          ) : null}
          <rect x={PAD.l} y={0} width={plotW} height={totalH - PAD.b} fill="transparent" onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHover(null)} />
        </svg>
        {h && hover != null ? (
          <div
            className="pointer-events-none absolute top-2 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs shadow-lg"
            style={{ left: Math.min(Math.max(x(hover) + 12, 0), width - 170) }}
          >
            <div className="text-gray-500">{fullDay(h.date)}</div>
            <div className="text-base font-bold tabular-nums text-gray-900">{unit} {fmtPrice(h.price)}</div>
            <div className={`tabular-nums font-semibold ${h.changePct > 0 ? "text-emerald-700" : h.changePct < 0 ? "text-rose-600" : "text-gray-500"}`}>{fmtPct(h.changePct)} on the day</div>
            <div className="tabular-nums text-gray-500">{h.volume.toLocaleString("en-KE")} shares</div>
          </div>
        ) : null}
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        {[
          ["Highest close", `${unit} ${fmtPrice(s.high.price)}`, fullDay(s.high.date)],
          ["Lowest close", `${unit} ${fmtPrice(s.low.price)}`, fullDay(s.low.date)],
          ["Average shares a day", compact(s.avgVolume), `Over ${s.days} trading day${s.days === 1 ? "" : "s"}`],
          ["Change", `${s.change > 0 ? "+" : ""}${s.change.toFixed(2)} (${fmtPct(s.changePct)})`, PERIODS.find((p) => p.value === period)!.long],
        ].map(([k, v, note]) => (
          <div key={k} className="rounded-xl bg-gray-50 p-3">
            <dt className="text-xs font-medium text-gray-500">{k}</dt>
            <dd className="mt-0.5 font-bold tabular-nums text-gray-900">{v}</dd>
            <dd className="text-xs text-gray-500">{note}</dd>
          </div>
        ))}
      </dl>

      <details className="mt-4 text-sm">
        <summary className="cursor-pointer font-semibold text-emerald-700">Show the daily prices</summary>
        <div className="mt-2 max-h-72 overflow-auto rounded-lg border border-gray-100">
          <table className="w-full text-left">
            <thead className="sticky top-0 bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-3 py-2">Day</th>
                <th className="px-3 py-2 text-right">Close ({unit})</th>
                <th className="px-3 py-2 text-right">On the day</th>
                <th className="px-3 py-2 text-right">Shares traded</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 tabular-nums">
              {[...days].reverse().map((d) => (
                <tr key={d.date}>
                  <td className="px-3 py-1.5">{fullDay(d.date)}</td>
                  <td className="px-3 py-1.5 text-right">{fmtPrice(d.price)}</td>
                  <td className={`px-3 py-1.5 text-right ${d.changePct > 0 ? "text-emerald-700" : d.changePct < 0 ? "text-rose-600" : "text-gray-500"}`}>{fmtPct(d.changePct)}</td>
                  <td className="px-3 py-1.5 text-right">{d.volume.toLocaleString("en-KE")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      <p className="mt-3 text-xs text-gray-400">
        Each point is the last price our feed gave that day. Prices are delayed and for information only, not investment advice.
        {repeatedDays > 0 ? ` ${repeatedDays} day${repeatedDays === 1 ? " is" : "s are"} left out because the feed repeated the day before, such as a holiday.` : ""}
      </p>
    </section>
  );
}
