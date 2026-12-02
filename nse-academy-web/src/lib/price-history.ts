/** A stock's daily history and the sums the company page's chart is drawn from. Pure apart from the fetch. */

export interface DailyPoint {
  /** Nairobi calendar date, YYYY-MM-DD. */
  date: string;
  price: number;
  /** The feed's own change on the day, in percent. */
  changePct: number;
  /** Shares traded. */
  volume: number;
}

export interface DailyBars {
  ticker: string;
  name: string;
  data: DailyPoint[];
  /** Days left out because the feed only repeated the day before. */
  repeatedDays: number;
  /** What the prices are in; absent from an older API, which means shillings. */
  currency?: "KES" | "USD";
}

/** Every trading day we hold for a stock, or null on any failure: a missing chart must never break a company page. */
export async function getDailyBars(ticker: string): Promise<DailyBars | null> {
  const base = process.env.NEXT_PUBLIC_API_URL;
  if (!base) return null;
  try {
    const res = await fetch(`${base}/public/market-data/${encodeURIComponent(ticker.toUpperCase())}/daily`, { next: { revalidate: 900 } });
    return res.ok ? ((await res.json()) as DailyBars) : null;
  } catch {
    return null;
  }
}

export const PERIODS = [
  { value: "1M", label: "1M", long: "1 month" },
  { value: "3M", label: "3M", long: "3 months" },
  { value: "6M", label: "6M", long: "6 months" },
  { value: "1Y", label: "1Y", long: "1 year" },
  { value: "ALL", label: "All", long: "everything on record" },
] as const;
export type Period = (typeof PERIODS)[number]["value"];

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** The same day `months` earlier; 31 May less 3 months is the last day of February, not early March. */
function monthsBefore(ymd: string, months: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const lastOfTarget = new Date(Date.UTC(y, m - months, 0)).getUTCDate();
  return iso(new Date(Date.UTC(y, m - 1 - months, Math.min(d, lastOfTarget))));
}

/** Counted back from the latest day on record, so a weekend or holiday does not shrink the window. */
export function periodStart(period: Period, latest: string): string | null {
  switch (period) {
    case "1M":
      return monthsBefore(latest, 1);
    case "3M":
      return monthsBefore(latest, 3);
    case "6M":
      return monthsBefore(latest, 6);
    case "1Y":
      return monthsBefore(latest, 12);
    default:
      return null;
  }
}

export function pickDays(points: DailyPoint[], period: Period): DailyPoint[] {
  if (!points.length) return [];
  const start = periodStart(period, points[points.length - 1].date);
  return start ? points.filter((p) => p.date >= start) : points;
}

export interface Summary {
  first: DailyPoint;
  last: DailyPoint;
  change: number;
  changePct: number;
  high: DailyPoint;
  low: DailyPoint;
  avgVolume: number;
  days: number;
}

export function summarise(days: DailyPoint[]): Summary | null {
  if (!days.length) return null;
  const first = days[0];
  const last = days[days.length - 1];
  const high = days.reduce((b, d) => (d.price >= b.price ? d : b), first);
  const low = days.reduce((b, d) => (d.price <= b.price ? d : b), first);
  return {
    first,
    last,
    change: last.price - first.price,
    changePct: ((last.price - first.price) / first.price) * 100,
    high,
    low,
    avgVolume: days.reduce((s, d) => s + d.volume, 0) / days.length,
    days: days.length,
  };
}

/** Round axis limits and evenly spaced ticks, with a little air above and below the prices. */
export function priceAxis(min: number, max: number, count = 5): { domain: [number, number]; ticks: number[]; decimals: number } {
  const span = max - min || Math.max(max * 0.02, 0.1);
  const raw = (span * 1.24) / (count - 1);
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw) ?? 10 * power;
  const lo = Math.max(0, Math.floor((min - span * 0.12) / step) * step);
  const hi = Math.ceil((max + span * 0.12) / step) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Number(v.toFixed(6)));
  const decimals = step >= 1 && Number.isInteger(step) ? 0 : step >= 0.1 && Number.isInteger(Number((step * 10).toFixed(6))) ? 1 : 2;
  return { domain: [ticks[0], ticks[ticks.length - 1]], ticks, decimals };
}

const compactFmt = (n: number) => (n >= 1e9 ? `${+(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${+(n / 1e3).toFixed(1)}K` : String(Math.round(n)));
export const compact = compactFmt;

export const fmtPrice = (n: number) => n.toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmtPct = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(2)}%`;

/** "2026-11-26" -> "Thu 26 Nov 2026", fixed to UTC so the server render and the browser agree. */
export function fullDay(ymd: string): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? ymd : d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
export const shortDay = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
export const monthYear = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });
