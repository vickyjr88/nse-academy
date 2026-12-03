import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface ArticleInput {
  title: string;
  slug: string;
  excerpt: string;
  body: string;
  category: string;
  readTimeMinutes: number;
  tags: string[];
  /** published goes live at once; draft waits in the CMS for someone to publish it. */
  mode: 'publish' | 'draft';
}

/**
 * Writes articles into the CMS. It prefers its own Strapi token (CMS_WRITE_TOKEN), which can be limited to creating and
 * updating articles. Until that is set it falls back to the CMS_API_TOKEN the API already holds; if that token may not write,
 * the CMS refuses and the refusal is reported in plain words.
 */
/** The CMS said the token may not do this (401 or 403): a settings problem, not something retrying can fix. */
export class CmsRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CmsRefusedError';
  }
}

@Injectable()
export class StrapiArticlesService {
  private readonly logger = new Logger(StrapiArticlesService.name);

  constructor(private config: ConfigService) {}

  private base(): string {
    return (this.config.get<string>('CMS_URL') || 'http://localhost:1337').replace(/\/$/, '');
  }

  private token(): { value: string; name: 'CMS_WRITE_TOKEN' | 'CMS_API_TOKEN' } | null {
    const write = this.config.get<string>('CMS_WRITE_TOKEN');
    if (write) return { value: write, name: 'CMS_WRITE_TOKEN' };
    const shared = this.config.get<string>('CMS_API_TOKEN');
    return shared ? { value: shared, name: 'CMS_API_TOKEN' } : null;
  }

  configured(): boolean {
    return this.token() !== null;
  }

  /** Which token would be used, for the admin page: the dedicated one is better. */
  tokenName(): string | null {
    return this.token()?.name ?? null;
  }

  /** Creates the article and returns its document id. Throws with the CMS's own words when it refuses. */
  async create(input: ArticleInput): Promise<{ documentId: string }> {
    const token = this.token()?.value;
    if (!token) throw new Error('CMS_WRITE_TOKEN is not set');
    const res = await fetch(`${this.base()}/api/articles?status=${input.mode === 'publish' ? 'published' : 'draft'}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        data: {
          title: input.title,
          slug: input.slug,
          excerpt: input.excerpt,
          body: input.body,
          category: input.category,
          author_name: 'NSE Academy',
          read_time_minutes: input.readTimeMinutes,
          tags: input.tags.join(', '),
          is_premium: false,
        },
      }),
      signal: AbortSignal.timeout(30_000),
    });
    const json = (await res.json().catch(() => ({}))) as { data?: { documentId?: string }; error?: { message?: string } };
    if (!res.ok || !json.data?.documentId) {
      const message = `The CMS refused the article (HTTP ${res.status}): ${json.error?.message ?? 'no reason given'}`;
      throw res.status === 401 || res.status === 403 ? new CmsRefusedError(message) : new Error(message);
    }
    this.logger.log(`Created "${input.title}" as ${input.mode === 'publish' ? 'published' : 'a draft'}`);
    return { documentId: json.data.documentId };
  }

  /** A company's profile text, for a deep dive. Null when there is none or the CMS cannot be reached: it is only enrichment. */
  async companyDescription(ticker: string): Promise<string | null> {
    try {
      const res = await fetch(`${this.base()}/api/stock-profiles?filters[ticker][$eq]=${encodeURIComponent(ticker)}&fields[0]=description`, { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) return null;
      const json = (await res.json()) as { data?: { description?: string; attributes?: { description?: string } }[] };
      const d = json.data?.[0]?.description ?? json.data?.[0]?.attributes?.description;
      return d?.trim() || null;
    } catch {
      return null;
    }
  }
}
