import { getStockProfileByTicker, getStockProfiles, type StockProfile } from "@/lib/cms";
import { canonicalCode, isHiddenCode, legacyCodesFor } from "@/lib/company-codes";

/** A company page's content: a written profile from the CMS, or (listingOnly) the little we know from the market feed. */
export type Company = StockProfile & { listingOnly: boolean };

export interface FeedQuote {
  ticker: string;
  name: string;
  sector?: string | null;
}

/** Every code the feed carries (priced or not), or an empty list on any failure: a company page must never break on a feed outage. */
export async function getFeedQuotes(): Promise<FeedQuote[]> {
  const base = process.env.NEXT_PUBLIC_API_URL;
  if (!base) return [];
  try {
    const res = await fetch(`${base}/public/market-data/listed`, { next: { revalidate: 300 } });
    return res.ok ? ((await res.json()) as FeedQuote[]) : [];
  } catch {
    return [];
  }
}

/** What a company with no written profile shows. It says so plainly and claims nothing it does not know. */
export function listingOnlyProfile(q: FeedQuote): Company {
  const sector = q.sector || "Listed security";
  return {
    id: -1,
    ticker: q.ticker.toUpperCase(),
    company_name: q.name,
    sector,
    description: `${q.name} is listed on the Nairobi Securities Exchange under the code ${q.ticker.toUpperCase()}${q.sector ? `, in the ${q.sector} sector` : ""}. NSE Academy has not written a full profile for it yet. The price, history and dividend information on this page come from market data and company announcements.`,
    dividend_yield: null,
    risk_level: "medium",
    investor_types: [],
    listingOnly: true,
  };
}

const richness = (p: StockProfile) => (p.description?.length ?? 0) + (p.investor_types?.length ?? 0);

/**
 * One entry per company: the written profile when there is one (under the code the feed uses, even if it was saved under an
 * old one), otherwise a listing-only entry from the feed. Profiles for companies the feed does not carry stay, as they were.
 */
export function buildDirectory(profiles: StockProfile[], quotes: FeedQuote[]): Company[] {
  const byCode = new Map<string, StockProfile>();
  for (const p of profiles) {
    if (!p.ticker || isHiddenCode(canonicalCode(p.ticker))) continue;
    const code = canonicalCode(p.ticker);
    const current = byCode.get(code);
    // A profile already saved under the right code wins; between two saved under old codes, the fuller one.
    const exact = p.ticker.toUpperCase() === code;
    const currentExact = current?.ticker.toUpperCase() === code;
    const better = !current || (exact && !currentExact) || (!exact && !currentExact && richness(p) > richness(current));
    if (better) byCode.set(code, p);
  }
  const out: Company[] = [...byCode].map(([code, p]) => ({ ...p, ticker: code, listingOnly: false }));
  const have = new Set(out.map((c) => c.ticker));
  for (const q of quotes) {
    const code = q.ticker.toUpperCase();
    // An old or duplicate code the feed carries belongs to another company's page; a hidden one has no page at all.
    if (canonicalCode(code) !== code || isHiddenCode(code)) continue;
    if (!have.has(code)) {
      out.push(listingOnlyProfile({ ...q, ticker: code }));
      have.add(code);
    }
  }
  return out.sort((a, b) => a.ticker.localeCompare(b.ticker));
}

export async function getCompanyDirectory(): Promise<Company[]> {
  const [{ profiles }, quotes] = await Promise.all([getStockProfiles({ limit: 200 }), getFeedQuotes()]);
  return buildDirectory(profiles, quotes);
}

/** One company by code (old codes accepted), or null when it is neither profiled nor in the market feed. */
export async function getCompany(code: string): Promise<Company | null> {
  const canon = canonicalCode(code);
  if (isHiddenCode(canon)) return null;
  let profile = await getStockProfileByTicker(canon);
  if (!profile) {
    for (const old of legacyCodesFor(canon)) {
      profile = await getStockProfileByTicker(old);
      if (profile) break;
    }
  }
  if (profile) return { ...profile, ticker: canon, listingOnly: false };
  const quote = (await getFeedQuotes()).find((q) => q.ticker.toUpperCase() === canon);
  return quote ? listingOnlyProfile(quote) : null;
}
