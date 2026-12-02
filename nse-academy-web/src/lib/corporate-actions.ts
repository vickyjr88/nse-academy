export interface CorporateAction {
  id: string;
  ticker: string;
  kind: string;
  headline: string;
  amountKes: number | null;
  announcedOn: string | null;
  booksCloseOn: string | null;
  paymentOn: string | null;
  sourceUrl: string | null;
}

export interface Calendar {
  today: string;
  upcoming: CorporateAction[];
  recent: CorporateAction[];
}

export const KIND_LABEL: Record<string, string> = { DIVIDEND: "Dividend", BONUS: "Bonus issue", RIGHTS: "Rights issue", SPLIT: "Share split", OTHER: "Announcement" };

const base = () => process.env.NEXT_PUBLIC_API_URL;

/** The dividend calendar, or null on any failure: a missing calendar must never break a page. */
export async function getCalendar(): Promise<Calendar | null> {
  if (!base()) return null;
  try {
    const res = await fetch(`${base()}/public/corporate-actions`, { next: { revalidate: 600 } });
    return res.ok ? ((await res.json()) as Calendar) : null;
  } catch {
    return null;
  }
}

/** One company's announcements, newest first, or an empty list. */
export async function getActionsFor(ticker: string): Promise<CorporateAction[]> {
  if (!base()) return [];
  try {
    const res = await fetch(`${base()}/public/corporate-actions/${encodeURIComponent(ticker.toUpperCase())}`, { next: { revalidate: 600 } });
    return res.ok ? ((await res.json()) as CorporateAction[]) : [];
  } catch {
    return [];
  }
}

/** "2026-12-18" -> "Fri 18 Dec 2026", fixed to UTC so the server and the browser agree. */
export function dayLabel(ymd: string | null): string {
  if (!ymd) return "-";
  const d = new Date(`${ymd}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? ymd : d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function daysUntil(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export const money = (n: number | null) => (n == null ? "-" : `KSh ${n.toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
