const CMS_URL = process.env.CMS_INTERNAL_URL || process.env.NEXT_PUBLIC_CMS_URL || "http://localhost:1337";
const CMS_TOKEN = process.env.CMS_API_TOKEN || "";

const headers: Record<string, string> = CMS_TOKEN
  ? { Authorization: `Bearer ${CMS_TOKEN}` }
  : {};

export interface Article {
  id: number;
  title: string;
  slug: string;
  excerpt: string | null;
  body: string;
  category: string;
  author_name: string;
  read_time_minutes: number;
  tags: string[] | null;
  investor_types: string[] | null;
  is_premium: boolean;
  og_image_url: string | null;
  cover_image: { url: string; alternativeText: string | null } | null;
  publishedAt: string;
  createdAt: string;
  updatedAt: string;
  is_sponsored: boolean;
  sponsor_name: string | null;
  sponsor_logo_url: string | null;
  sponsor_url: string | null;
  sponsor_cta: string | null;
}

function parseArrayField(field: any): string[] | null {
  if (Array.isArray(field)) return field;
  if (typeof field === "string") return field.split(",").map(s => s.trim()).filter(Boolean);
  return null;
}

/** Strapi 5 gives an uploaded picture as a plain object; Strapi 4 nested it under data.attributes. */
function mapCover(media: any): Article["cover_image"] {
  const file = media?.data?.attributes ?? media;
  return file?.url ? { url: file.url, alternativeText: file.alternativeText || null } : null;
}

function mapArticle(raw: any): Article {
  const a = raw.attributes ?? raw;
  return {
    id: raw.id,
    title: a.title,
    slug: a.slug,
    excerpt: a.excerpt ?? null,
    body: a.body ?? "",
    category: a.category ?? "NSE News",
    author_name: a.author_name ?? "NSE Academy",
    read_time_minutes: a.read_time_minutes ?? 5,
    tags: parseArrayField(a.tags),
    investor_types: parseArrayField(a.investor_types),
    is_premium: a.is_premium ?? false,
    og_image_url: a.og_image_url ?? null,
    cover_image: mapCover(a.cover_image),
    publishedAt: a.publishedAt ?? a.createdAt,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt ?? a.publishedAt ?? a.createdAt,
    is_sponsored: a.is_sponsored ?? false,
    sponsor_name: a.sponsor_name ?? null,
    sponsor_logo_url: a.sponsor_logo_url ?? null,
    sponsor_url: a.sponsor_url ?? null,
    sponsor_cta: a.sponsor_cta ?? null,
  };
}

export async function getArticles(params?: {
  category?: string;
  limit?: number;
  page?: number;
}): Promise<{ articles: Article[]; total: number; pageCount: number }> {
  const qs = new URLSearchParams({
    "pagination[page]": String(params?.page ?? 1),
    "pagination[pageSize]": String(params?.limit ?? 12),
    "sort[0]": "publishedAt:desc",
    "populate[cover_image]": "true",
    ...(params?.category ? { "filters[category][$eq]": params.category } : {}),
  });

  try {
    const res = await fetch(`${CMS_URL}/api/articles?${qs}`, {
      headers,
      next: { revalidate: 60 },
    });

    if (!res.ok) return { articles: [], total: 0, pageCount: 0 };

    const json = await res.json();
    const articles = (json.data ?? []).map(mapArticle);
    return {
      articles,
      total: json.meta?.pagination?.total ?? 0,
      pageCount: json.meta?.pagination?.pageCount ?? 1,
    };
  } catch (error) {
    console.warn("CMS Fetch (getArticles) failed:", error);
    return { articles: [], total: 0, pageCount: 0 };
  }
}

export async function getArticleBySlug(slug: string): Promise<Article | null> {
  const qs = new URLSearchParams({
    "filters[slug][$eq]": slug,
    "populate[cover_image]": "true",
  });

  try {
    const res = await fetch(`${CMS_URL}/api/articles?${qs}`, {
      headers,
      next: { revalidate: 60 },
    });

    if (!res.ok) return null;

    const json = await res.json();
    const item = json.data?.[0];
    return item ? mapArticle(item) : null;
  } catch (error) {
    console.warn(`CMS Fetch (getArticleBySlug: ${slug}) failed:`, error);
    return null;
  }
}

/** Every published article with the fields asked for. The CMS returns at most 100 rows a request, so this pages through. */
async function allArticleRows(fields: string[]): Promise<any[]> {
  const rows: any[] = [];
  for (let page = 1; page <= 50; page++) {
    const qs = new URLSearchParams({ "pagination[page]": String(page), "pagination[pageSize]": "100", "sort[0]": "publishedAt:desc" });
    fields.forEach((f, i) => qs.set(`fields[${i}]`, f));
    const res = await fetch(`${CMS_URL}/api/articles?${qs}`, { headers, next: { revalidate: 3600 } });
    if (!res.ok) break;
    const json = await res.json();
    rows.push(...(json.data ?? []).map((a: any) => a.attributes ?? a));
    if (page >= (json.meta?.pagination?.pageCount ?? 1)) break;
  }
  return rows;
}

export async function getAllArticleSlugs(): Promise<string[]> {
  try {
    return (await allArticleRows(["slug"])).map((a) => a.slug).filter(Boolean);
  } catch (error) {
    console.warn("CMS Fetch (getAllArticleSlugs) failed:", error);
    return [];
  }
}

/** Slug plus last-edit time, for the sitemap's lastmod. */
export async function getAllArticleEntries(): Promise<{ slug: string; updatedAt: string | null }[]> {
  try {
    return (await allArticleRows(["slug", "updatedAt", "publishedAt"]))
      .map((x) => ({ slug: x.slug as string, updatedAt: (x.updatedAt ?? x.publishedAt ?? null) as string | null }))
      .filter((a) => a.slug);
  } catch (error) {
    console.warn("CMS Fetch (getAllArticleEntries) failed:", error);
    return [];
  }
}

// =============================================================================
// Lead magnets - Strapi-managed PDFs offered as email-capture incentives.
// =============================================================================

export interface LeadMagnet {
  id: number;
  slug: string;
  title: string;
  headline: string;
  description: string | null;
  button_label: string;
  success_message: string;
  /** Absolute URL to the PDF, derived from `file` upload or `download_url`. */
  download_url: string | null;
  cover_image_url: string | null;
}

function absoluteCmsUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  const publicBase = process.env.NEXT_PUBLIC_CMS_URL || "";
  return `${publicBase}${path}`;
}

function mapLeadMagnet(raw: any): LeadMagnet {
  const a = raw.attributes ?? raw;
  const fileUrl =
    a.file?.data?.attributes?.url ?? a.file?.url ?? null;
  const coverUrl =
    a.cover_image?.data?.attributes?.url ?? a.cover_image?.url ?? null;
  return {
    id: raw.id,
    slug: a.slug,
    title: a.title,
    headline: a.headline,
    description: a.description ?? null,
    button_label: a.button_label || "Send me the free chapter",
    success_message:
      a.success_message ||
      "Your free chapter is ready. We've also emailed it to you for safekeeping.",
    download_url: absoluteCmsUrl(fileUrl) || a.download_url || null,
    cover_image_url: absoluteCmsUrl(coverUrl),
  };
}

export async function getLeadMagnet(slug: string): Promise<LeadMagnet | null> {
  const qs = new URLSearchParams({
    "filters[slug][$eq]": slug,
    "filters[is_active][$eq]": "true",
    "populate[file]": "true",
    "populate[cover_image]": "true",
  });
  try {
    const res = await fetch(`${CMS_URL}/api/lead-magnets?${qs}`, {
      headers,
      next: { revalidate: 60 },
    });
    if (!res.ok) return null;
    const json = await res.json();
    const item = json.data?.[0];
    return item ? mapLeadMagnet(item) : null;
  } catch (error) {
    console.warn(`CMS Fetch (getLeadMagnet: ${slug}) failed:`, error);
    return null;
  }
}

export const CATEGORIES = [
  "NSE News",
  "Weekly Roundup",
  "Daily Update",
  "Market Analysis",
  "Stock Deep Dive",
  "IPO Watch",
  "Investor Education",
  "Forex",
  "Crypto",
  "Derivatives",
] as const;

export type Category = typeof CATEGORIES[number];

export interface StockProfile {
  id: number;
  ticker: string;
  company_name: string;
  sector: string;
  description: string;
  dividend_yield: number | null;
  risk_level: "low" | "medium" | "high";
  investor_types: string[] | null;
}

function mapStockProfile(raw: any): StockProfile {
  const a = raw.attributes ?? raw;
  return {
    id: raw.id,
    ticker: a.ticker,
    company_name: a.company_name,
    sector: a.sector,
    description: a.description ?? "",
    dividend_yield: a.dividend_yield ?? null,
    risk_level: a.risk_level ?? "medium",
    investor_types: parseArrayField(a.investor_types) ?? [],
  };
}

export async function getStockProfiles(params?: { limit?: number; page?: number }): Promise<{ profiles: StockProfile[]; total: number; pageCount: number }> {
  const qs = new URLSearchParams({
    "pagination[page]": String(params?.page ?? 1),
    "pagination[pageSize]": String(params?.limit ?? 100),
    "sort[0]": "ticker:asc",
  });

  try {
    const res = await fetch(`${CMS_URL}/api/stock-profiles?${qs}`, {
      headers,
      next: { revalidate: 60 },
    });

    if (!res.ok) return { profiles: [], total: 0, pageCount: 0 };

    const json = await res.json();
    const profiles = (json.data ?? []).map(mapStockProfile);
    return {
      profiles,
      total: json.meta?.pagination?.total ?? 0,
      pageCount: json.meta?.pagination?.pageCount ?? 1,
    };
  } catch (error) {
    console.warn("CMS Fetch (getStockProfiles) failed:", error);
    return { profiles: [], total: 0, pageCount: 0 };
  }
}

export async function getStockProfileByTicker(ticker: string): Promise<StockProfile | null> {
  const qs = new URLSearchParams({
    "filters[ticker][$eq]": ticker,
  });

  try {
    const res = await fetch(`${CMS_URL}/api/stock-profiles?${qs}`, {
      headers,
      next: { revalidate: 60 },
    });

    if (!res.ok) return null;

    const json = await res.json();
    const item = json.data?.[0];
    return item ? mapStockProfile(item) : null;
  } catch (error) {
    console.warn(`CMS Fetch (getStockProfileByTicker: ${ticker}) failed:`, error);
    return null;
  }
}
