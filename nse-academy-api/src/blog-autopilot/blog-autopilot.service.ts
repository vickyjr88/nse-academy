import { Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MarketReportService } from '../market-report/market-report.service';
import { MarketDataService } from '../market-data/market-data.service';
import { CorporateActionsService } from '../corporate-actions/corporate-actions.service';
import { TavilyService } from '../tavily/tavily.service';
import { ChatMessage, OpenRouterService } from '../openrouter/openrouter.service';
import { AdminNotifierService } from '../admin-notifier/admin-notifier.service';
import { escapeHtml } from '../brevo/email-template';
import { JobMonitorService } from '../monitoring/job-monitor.service';
import { AiUsageService } from '../monitoring/ai-usage.service';
import { tracked } from '../monitoring/track';
import { loadDailyCloses } from '../market-data/price-history';
import { currencyFor } from '../market-data/quote-status';
import { eatDayBounds } from '../reports/report-helpers';
import { publicSiteUrl } from '../site-url';
import { Assembled, Draft, assemble, buildPrompt } from './article';
import { Context, Source, parseContext, paragraphsOf, verifyContext } from './article-verify';
import { AutopilotConfig, BLOG_CATEGORIES, BlogCategory, EDUCATION_TOPICS, addDays, isoWeek, normalizeConfig, DEFAULT_CONFIG, slugify, weekStart } from './categories';
import {
  IPO_MAX_AGE_DAYS, ReportLite, dailyUpdateDraft, deepDiveDraft, deepDiveFacts, educationDraft, ipoWatchDraft, marketAnalysisDraft, nseNewsDraft, pickDeepDiveTicker,
  weekSummaries, weeklyMoves, weeklyRoundupDraft,
} from './recipes';
import { CmsRefusedError, StrapiArticlesService } from './strapi-articles.service';

const CONFIG_ID = 'default';
/** A failed or skipped post is tried again at most this many times, so a persistent problem cannot burn AI credit all night. */
export const MAX_ATTEMPTS = 5;
const RETRY_AFTER_MS = 25 * 60_000;
const WORKING_STALE_MS = 20 * 60_000;
const WRITE_ATTEMPTS = 3;
/** After the CMS refuses the token, posting waits this long before trying the CMS again, spending nothing meanwhile. */
const CMS_REFUSED_PAUSE_MS = 30 * 60_000;
const MAX_SOURCES = 8;

export type RunStatus = 'published' | 'draft' | 'skipped' | 'failed' | 'nothing-due' | 'already-done' | 'capped' | 'off' | 'disabled' | 'not-configured' | 'preview';

export interface RunResult {
  status: RunStatus;
  category: BlogCategory;
  title?: string;
  url?: string;
  note?: string;
  /** Only for a preview: what would have been posted. */
  preview?: { title: string; excerpt: string; body: string; sources: { title: string; url: string }[]; problems: string[] };
}

export interface RunOptions {
  now?: Date;
  /** Build the post and check it, but publish nothing, record nothing and send nothing. */
  dryRun?: boolean;
  /** Ignore the day-of-week a category normally runs on (the admin's "run now"). */
  force?: boolean;
}

const nairobiYmd = (now: Date) => eatDayBounds(now, 0).ymd;
const weekday = (ymd: string) => new Date(`${ymd}T00:00:00Z`).getUTCDay(); // 0 = Sunday

@Injectable()
export class BlogAutopilotService implements OnModuleInit {
  private readonly logger = new Logger(BlogAutopilotService.name);
  private warnedUnconfigured = false;
  /** Set when the CMS refused the token: posting pauses until then. */
  private cmsRefusedUntil = 0;
  private cmsRefusedAt: Date | null = null;

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
    private reports: MarketReportService,
    private marketData: MarketDataService,
    private actions: CorporateActionsService,
    private tavily: TavilyService,
    private openRouter: OpenRouterService,
    private strapi: StrapiArticlesService,
    private notifier: AdminNotifierService,
    @Optional() private monitor?: JobMonitorService,
    @Optional() private aiUsage?: AiUsageService,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      if (await this.prisma.blogAutopilotConfig.findUnique({ where: { id: CONFIG_ID } })) return;
      await this.prisma.blogAutopilotConfig.create({ data: { id: CONFIG_ID, config: DEFAULT_CONFIG as unknown as Prisma.InputJsonValue } });
      this.logger.log('Seeded the blog autopilot: every category on publish. It posts nothing until CMS_WRITE_TOKEN is set. Change it on the Blog autopilot admin page.');
    } catch (err) {
      if ((err as { code?: string }).code !== 'P2002') this.logger.error(`Could not seed the blog autopilot config. Apply migration 43_blog_autopilot. ${(err as Error).message}`);
    }
  }

  // ------------------------------------------------------------------ config

  async getConfig(): Promise<AutopilotConfig> {
    try {
      const row = await this.prisma.blogAutopilotConfig.findUnique({ where: { id: CONFIG_ID } });
      return normalizeConfig(row?.config ?? DEFAULT_CONFIG);
    } catch (err) {
      this.logger.error(`Blog autopilot config could not be read: ${(err as Error).message}`);
      return { ...DEFAULT_CONFIG, enabled: false };
    }
  }

  async saveConfig(raw: unknown): Promise<AutopilotConfig> {
    const config = normalizeConfig(raw);
    await this.prisma.blogAutopilotConfig.upsert({ where: { id: CONFIG_ID }, update: { config: config as unknown as Prisma.InputJsonValue }, create: { id: CONFIG_ID, config: config as unknown as Prisma.InputJsonValue } });
    return config;
  }

  async status() {
    const todayStart = new Date(`${nairobiYmd(new Date())}T00:00:00+03:00`);
    return {
      cmsTokenSet: this.strapi.configured(),
      cmsTokenName: this.strapi.tokenName(),
      /** The CMS has refused the token lately: it can read but may not create articles. */
      cmsRefused: this.cmsRefusedAt !== null && Date.now() - this.cmsRefusedAt.getTime() < 6 * 3_600_000,
      searchConfigured: this.tavily.hasCredentials(),
      aiConfigured: this.openRouter.hasCredentials(),
      postedToday: await this.prisma.blogAutopost.count({ where: { status: { in: ['published', 'draft'] }, createdAt: { gte: todayStart } } }),
    };
  }

  recent(limit = 40) {
    return this.prisma.blogAutopost.findMany({ orderBy: { createdAt: 'desc' }, take: limit });
  }

  // --------------------------------------------------------------- schedules
  // Every tick is safe to repeat: the once-only claim in `claim` means a second run finds the post already done. They
  // run on the Nairobi clock, after the daily report (21:00) is out.

  @Cron('*/10 21-23 * * 1-5', { timeZone: 'Africa/Nairobi' })
  dailyUpdate() { return this.tick('Daily Update'); }

  @Cron('*/15 21-23 * * 5', { timeZone: 'Africa/Nairobi' })
  weeklyRoundup() { return this.tick('Weekly Roundup'); }

  @Cron('*/30 10-14 * * 0', { timeZone: 'Africa/Nairobi' })
  marketAnalysis() { return this.tick('Market Analysis'); }

  @Cron('*/30 8-20 * * 1-5', { timeZone: 'Africa/Nairobi' })
  nseNews() { return this.tick('NSE News'); }

  @Cron('*/30 9-13 * * 1', { timeZone: 'Africa/Nairobi' })
  ipoWatch() { return this.tick('IPO Watch'); }

  @Cron('*/30 10-14 * * 3', { timeZone: 'Africa/Nairobi' })
  stockDeepDive() { return this.tick('Stock Deep Dive'); }

  @Cron('*/30 9-13 * * 6', { timeZone: 'Africa/Nairobi' })
  investorEducation() { return this.tick('Investor Education'); }

  private async tick(category: BlogCategory): Promise<void> {
    try {
      await tracked(this.monitor, 'blog-autopilot', () => this.run(category), (r) => `${category}: ${r.status}${r.note ? ` (${r.note})` : ''}`);
    } catch (err) {
      this.logger.error(`Blog autopilot ${category} failed: ${(err as Error).message}`);
    }
  }

  // --------------------------------------------------------------------- run

  async run(category: BlogCategory, opts: RunOptions = {}): Promise<RunResult> {
    const now = opts.now ?? new Date();
    const cfg = await this.getConfig();
    if (!cfg.enabled) return { status: 'disabled', category };
    const mode = cfg.categories[category].mode;
    if (mode === 'off') return { status: 'off', category };
    if (!opts.dryRun && !this.strapi.configured()) {
      if (!this.warnedUnconfigured) {
        this.logger.warn('Blog autopilot has posts due but no CMS token is set (CMS_WRITE_TOKEN), so it cannot write to the CMS.');
        this.warnedUnconfigured = true;
      }
      return { status: 'not-configured', category, note: 'CMS_WRITE_TOKEN is not set' };
    }

    if (!opts.dryRun && Date.now() < this.cmsRefusedUntil) {
      return { status: 'not-configured', category, note: 'The CMS refused the token: give it permission to create and update Articles' };
    }

    if (!opts.dryRun) {
      const todayStart = new Date(`${nairobiYmd(now)}T00:00:00+03:00`);
      const done = await this.prisma.blogAutopost.count({ where: { status: { in: ['published', 'draft'] }, createdAt: { gte: todayStart } } });
      if (done >= cfg.dailyCap) return { status: 'capped', category, note: `already ${done} posts today` };
    }

    const draft = await this.plan(category, now, opts.force ?? false);
    if (!draft) return { status: 'nothing-due', category };

    const claim = opts.dryRun ? { id: '' } : await this.claim(category, draft.key, draft.title);
    if (!claim) return { status: 'already-done', category, title: draft.title };

    try {
      const outcome = await this.write(draft, now);
      if (opts.dryRun) {
        return { status: 'preview', category, title: draft.title, note: outcome.note, preview: outcome.assembled ? { ...outcome.assembled, sources: outcome.used, problems: outcome.problems } : { title: draft.title, excerpt: '', body: '', sources: outcome.used, problems: outcome.problems } };
      }
      if (!outcome.assembled) {
        await this.finish(claim.id, { status: 'skipped', title: draft.title, note: outcome.note, sources: outcome.used });
        return { status: 'skipped', category, title: draft.title, note: outcome.note };
      }
      const slug = this.slugFor(draft);
      const { documentId } = await this.strapi.create({ title: outcome.assembled.title, slug, excerpt: outcome.assembled.excerpt, body: outcome.assembled.body, category, readTimeMinutes: outcome.assembled.readTimeMinutes, tags: draft.tags, mode });
      const status = mode === 'publish' ? 'published' : 'draft';
      await this.finish(claim.id, { status, title: draft.title, slug, strapiDocumentId: documentId, sources: outcome.used, aiModel: outcome.model, note: outcome.note });
      const url = `${this.siteUrl()}/blog/${slug}`;
      if (cfg.emailCopy) await this.email(claim.id, category, status, outcome.assembled, url, outcome.used, outcome.note);
      return { status, category, title: draft.title, url, note: outcome.note };
    } catch (err) {
      const message = (err as Error).message;
      this.logger.error(`Blog autopilot ${category} "${draft.key}" failed: ${message}`);
      if (!opts.dryRun) {
        await this.finish(claim.id, { status: 'failed', title: draft.title, note: message.slice(0, 500) });
        if (err instanceof CmsRefusedError) {
          // A refused token is a setting to fix, not a post that failed: pause, and do not count it against the post.
          this.cmsRefusedUntil = Date.now() + CMS_REFUSED_PAUSE_MS;
          this.cmsRefusedAt = new Date();
          await this.prisma.blogAutopost.update({ where: { id: claim.id }, data: { attempts: { decrement: 1 } } });
        }
        // One email a day per category, so a stuck post is noticed without a flood of retries.
        await this.notifier.notifyOnce(`blog-autopilot-failed:${category}:${nairobiYmd(now)}`, 24 * 3_600_000, {
          subject: `Blog autopilot could not post: ${draft.title}`,
          eyebrow: 'Blog autopilot',
          heading: `Could not post the ${category}`,
          bodyHtml: [escapeHtml(message), 'It will try again for a few more attempts. Check the Blog autopilot page in the admin.'],
          bodyText: [message, 'It will try again for a few more attempts. Check the Blog autopilot page in the admin.'],
          tags: ['blog-autopilot'],
        });
      }
      return { status: 'failed', category, title: draft.title, note: message };
    }
  }

  // ------------------------------------------------------------------- claim

  /** The once-only claim. Null when the post is already done, in hand, or has failed too many times to go on trying. */
  async claim(category: BlogCategory, key: string, title: string): Promise<{ id: string } | null> {
    const where = { category_key: { category, key } };
    const existing = await this.prisma.blogAutopost.findUnique({ where });
    if (existing) {
      if (existing.status === 'published' || existing.status === 'draft') return null;
      const idleMs = Date.now() - existing.updatedAt.getTime();
      if (existing.status === 'working' && idleMs < WORKING_STALE_MS) return null;
      if (existing.status !== 'working' && (existing.attempts >= MAX_ATTEMPTS || idleMs < RETRY_AFTER_MS)) return null;
      const row = await this.prisma.blogAutopost.update({ where, data: { status: 'working', attempts: { increment: 1 }, title } });
      return { id: row.id };
    }
    try {
      const row = await this.prisma.blogAutopost.create({ data: { category, key, title, status: 'working' } });
      return { id: row.id };
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002') return null; // another run claimed it first
      throw err;
    }
  }

  private async finish(id: string, data: { status: string; title: string; slug?: string; strapiDocumentId?: string; sources?: { title: string; url: string }[]; aiModel?: string | null; note?: string }) {
    await this.prisma.blogAutopost.update({
      where: { id },
      data: { status: data.status, title: data.title, ...(data.slug ? { slug: data.slug } : {}), ...(data.strapiDocumentId ? { strapiDocumentId: data.strapiDocumentId } : {}), sources: (data.sources ?? []) as unknown as Prisma.InputJsonValue, aiModel: data.aiModel ?? null, note: data.note ?? null },
    });
  }

  private slugFor(d: Draft): string {
    return `${slugify(d.title)}-${slugify(d.key).slice(-24)}`.replace(/-+/g, '-').slice(0, 110).replace(/-$/, '');
  }

  private siteUrl(): string {
    return publicSiteUrl((k) => this.config.get<string>(k));
  }

  // ------------------------------------------------------------------- write

  /** Research, write and check. Never throws for a content reason: it says why in `note` and leaves `assembled` null. */
  async write(draft: Draft, now: Date): Promise<{ assembled: Assembled | null; used: { title: string; url: string }[]; model: string | null; note?: string; problems: string[] }> {
    const researchedOn = nairobiYmd(now);
    const sources = await this.research(draft, researchedOn);
    const fixed = draft.fixedSources;
    if (sources.length < draft.minSources) {
      return { assembled: null, used: fixed, model: null, problems: [], note: `only ${sources.length} usable source${sources.length === 1 ? '' : 's'} found, ${draft.minSources} needed` };
    }

    const factsText = [draft.title, draft.lead ?? '', draft.factsMarkdown, ...fixed.map((f) => `${f.title} ${f.url}`)].join('\n');
    let context: Context | null = null;
    let model: string | null = null;
    let problems: string[] = [];
    if (sources.length > 0 && this.openRouter.hasCredentials()) {
      const written = await this.askWriter(draft, sources, factsText, researchedOn, now);
      context = written.context;
      model = written.model;
      problems = written.problems;
    } else if (draft.needsContext) {
      return { assembled: null, used: fixed, model: null, problems: [], note: this.openRouter.hasCredentials() ? 'no sources to write from' : 'OPENROUTER_API_KEY is not set' };
    }

    const hasText = context ? paragraphsOf(context).length > 0 : false;
    if (draft.needsContext && !hasText) return { assembled: null, used: sources.map(({ title, url }) => ({ title, url })), model, problems, note: problems.length ? `the writer could not produce text that passed checking: ${problems.slice(0, 3).join('; ')}` : 'the sources had nothing relevant' };
    if (draft.lead === null && !context?.lead) return { assembled: null, used: sources.map(({ title, url }) => ({ title, url })), model, problems, note: 'no opening paragraph could be written from the sources' };

    const assembled = assemble(draft, hasText ? context : null, sources, researchedOn);
    const cited = new Set(paragraphsOf(context ?? { lead: null, sections: [] }).flatMap((p) => p.cites));
    const used = [...fixed, ...[...cited].sort((a, b) => a - b).map((n) => ({ title: sources[n - 1].title, url: sources[n - 1].url }))];
    return { assembled, used, model, problems, note: !hasText && sources.length > 0 ? `posted without web context${problems.length ? `: ${problems.slice(0, 2).join('; ')}` : ''}` : undefined };
  }

  /** The web searches for a post, de-duplicated by address, with anything too old for a "what is open now" post dropped. */
  async research(draft: Draft, today: string): Promise<Source[]> {
    if (!this.tavily.hasCredentials()) return [];
    const seen = new Set<string>();
    const out: Source[] = [];
    for (const spec of draft.searches) {
      const results = await this.tavily.search({ query: spec.query, topic: spec.topic, timeRange: spec.timeRange, maxResults: spec.maxResults, includeDomains: spec.includeDomains });
      for (const r of results) {
        const url = r.url?.trim();
        if (!url || seen.has(url) || !r.content?.trim()) continue;
        if (draft.category === 'IPO Watch' && r.publishedDate && r.publishedDate.slice(0, 10) < addDays(today, -IPO_MAX_AGE_DAYS)) continue;
        seen.add(url);
        out.push({ title: r.title ?? '', url, content: r.content, publishedDate: r.publishedDate });
      }
    }
    return out.slice(0, MAX_SOURCES);
  }

  private modelChain(): { model?: string; fallbackModels?: string[] } {
    const model = (this.config.get<string>('BLOG_AUTOPILOT_MODEL') || this.config.get<string>('MARKET_REPORT_MODEL') || '').trim();
    if (!model) return {};
    const fallbackModels = (this.config.get<string>('BLOG_AUTOPILOT_FALLBACK_MODELS') ?? this.config.get<string>('MARKET_REPORT_FALLBACK_MODELS') ?? '').split(',').map((m) => m.trim()).filter(Boolean);
    return { model, fallbackModels };
  }

  /** Asks the model, checks the answer, and asks again with the problems listed, up to WRITE_ATTEMPTS times. */
  private async askWriter(draft: Draft, sources: Source[], factsText: string, researchedOn: string, now: Date) {
    const { system, user } = buildPrompt(draft, sources, factsText, researchedOn);
    let messages: ChatMessage[] = [{ role: 'system', content: system }, { role: 'user', content: user }];
    let problems: string[] = [];
    let model: string | null = null;
    const startedAt = Date.now();
    for (let attempt = 1; attempt <= WRITE_ATTEMPTS; attempt++) {
      try {
        const res = await this.openRouter.chatCompletionDetailed({ messages, temperature: 0.3, timeoutMs: 90_000, ...this.modelChain() });
        model = res.model;
        const { context, errors } = parseContext(res.content);
        problems = context ? verifyContext(context, sources, factsText, now) : errors;
        const empty = context !== null && paragraphsOf(context).length === 0;
        if (context && problems.length === 0) {
          this.recordAi(draft, model, true, attempt, startedAt, empty ? 'empty answer: nothing relevant in the sources' : 'verified');
          return { context, model, problems: [] };
        }
        messages = [...messages, { role: 'assistant', content: res.content }, { role: 'user', content: `That answer was rejected for these reasons:\n- ${problems.slice(0, 8).join('\n- ')}\nWrite it again, fixing every one. Answer with JSON only.` }];
      } catch (err) {
        problems = [(err as Error).message];
        break;
      }
    }
    this.recordAi(draft, model, false, WRITE_ATTEMPTS, startedAt, problems.slice(0, 2).join('; '));
    return { context: null, model, problems };
  }

  private recordAi(draft: Draft, model: string | null, verified: boolean, attempts: number, startedAt: number, detail: string) {
    void this.aiUsage?.record({ feature: 'blog-autopilot', model, ok: verified, verified, attempts, durationMs: Date.now() - startedAt, detail: `${draft.category} ${draft.key}: ${detail}` });
  }

  // --------------------------------------------------------------------- email

  private async email(id: string, category: BlogCategory, status: string, a: Assembled, url: string, sources: { title: string; url: string }[], note?: string) {
    const live = status === 'published';
    await this.notifier.notify({
      subject: `${live ? 'Published' : 'Draft'} on the blog: ${a.title}`,
      eyebrow: 'Blog autopilot',
      heading: a.title,
      bodyHtml: [escapeHtml(a.excerpt), `Category: <strong>${escapeHtml(category)}</strong>. ${live ? 'It is live on the blog now.' : 'It is saved as a draft in the CMS; publish it there when you are happy.'}`, note ? `Note: ${escapeHtml(note)}` : '', sources.length ? `Sources used:<br>${sources.map((s) => `<a href="${escapeHtml(s.url)}">${escapeHtml(s.title || s.url)}</a>`).join('<br>')}` : ''].filter(Boolean),
      bodyText: [a.excerpt, `Category: ${category}. ${live ? 'Live on the blog now.' : 'Saved as a draft in the CMS.'}`, note ? `Note: ${note}` : '', ...sources.map((s) => `${s.title}: ${s.url}`)].filter(Boolean),
      infoBox: `${category} &middot; ${live ? 'published' : 'draft'} &middot; ${a.readTimeMinutes} min read`,
      button: { label: live ? 'Read the post' : 'Open the blog', url },
      tags: ['blog-autopilot'],
    });
    await this.prisma.blogAutopost.update({ where: { id }, data: { emailedAt: new Date() } });
  }

  // ---------------------------------------------------------------- planning

  /** What is due now for a category, or null. The data is gathered here; the writing of it is in recipes.ts. */
  async plan(category: BlogCategory, now: Date, force: boolean): Promise<Draft | null> {
    const today = nairobiYmd(now);
    const dow = weekday(today);
    switch (category) {
      case 'Daily Update': {
        if (!force && (dow === 0 || dow === 6)) return null;
        const r = await this.report(today);
        return r ? dailyUpdateDraft(r) : null;
      }
      case 'Weekly Roundup': {
        const start = weekStart(today);
        const end = addDays(start, 4);
        if (!force && today < end) return null;
        const sessions = await this.reportsBetween(start, end);
        if (sessions.length < 3) return null;
        // Friday's report is the last of the week. Wait for it unless the week is already over.
        if (!sessions.some((s) => s.sessionYmd === end) && today <= end) return null;
        const prev = await this.reportsBetween(addDays(start, -7), addDays(start, -3));
        const tickers = [...new Set(sessions.flatMap((s) => [...s.facts.gainers, ...s.facts.losers, ...s.facts.active].map((m) => m.ticker)))];
        const names = new Map(sessions.flatMap((s) => [...s.facts.gainers, ...s.facts.losers, ...s.facts.active].map((m) => [m.ticker, m.name] as const)));
        const closes = await loadDailyCloses(this.prisma, tickers, 45);
        return weeklyRoundupDraft({ start, end, sessions, previousValueKes: prev.length >= 3 ? prev.reduce((n, s) => n + s.facts.valueTradedKes, 0) : null, moves: weeklyMoves(closes, names, start, end) });
      }
      case 'Market Analysis': {
        if (!force && dow !== 0 && dow !== 6) return null;
        const start = weekStart(today);
        const end = addDays(start, 4);
        const all = await this.reportsBetween(addDays(start, -21), end);
        if (all.length < 10) return null;
        const week = all.filter((r) => r.sessionYmd >= start);
        if (week.length < 3) return null;
        return marketAnalysisDraft(weekSummaries(all), week, end);
      }
      case 'NSE News': {
        if (!force && (dow === 0 || dow === 6)) return null;
        const since = new Date(now.getTime() - 7 * 86_400_000);
        const rows = await this.prisma.corporateAction.findMany({ where: { status: 'published', createdAt: { gte: since } }, orderBy: { createdAt: 'asc' } });
        if (rows.length === 0) return null;
        const done = await this.prisma.blogAutopost.findMany({ where: { category: 'NSE News', key: { in: rows.map((r) => `action:${r.id}`) }, status: { in: ['published', 'draft'] } }, select: { key: true } });
        const doneKeys = new Set(done.map((d) => d.key));
        const next = rows.find((r) => !doneKeys.has(`action:${r.id}`));
        if (!next) return null;
        const names = new Map((await this.marketData.listListed()).map((l) => [l.ticker, l.name]));
        const ymd = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
        return nseNewsDraft({ id: next.id, ticker: next.ticker, kind: next.kind, headline: next.headline, amountKes: next.amountKes, announcedOn: ymd(next.announcedOn), booksCloseOn: ymd(next.booksCloseOn), paymentOn: ymd(next.paymentOn), sourceUrl: next.sourceUrl }, names.get(next.ticker) ?? next.ticker);
      }
      case 'IPO Watch':
        return !force && dow !== 1 ? null : ipoWatchDraft(today);
      case 'Stock Deep Dive': {
        if (!force && dow !== 3) return null;
        const quotes = (await this.marketData.listQuotes()).filter((q) => currencyFor(q.ticker) === 'KES' && q.volume > 0);
        const ranked = quotes.sort((a, b) => b.price * b.volume - a.price * a.volume).slice(0, 30).map((q) => q.ticker);
        const covered = await this.prisma.blogAutopost.findMany({ where: { category: 'Stock Deep Dive', status: { in: ['published', 'draft'] } }, select: { key: true, createdAt: true } });
        const last = new Map<string, string>();
        for (const c of covered) {
          const t = c.key.split(':')[0];
          const d = c.createdAt.toISOString().slice(0, 10);
          if (!last.has(t) || (last.get(t) as string) < d) last.set(t, d);
        }
        const ticker = pickDeepDiveTicker(ranked, last, today);
        if (!ticker) return null;
        const q = quotes.find((x) => x.ticker === ticker)!;
        const closes = (await loadDailyCloses(this.prisma, [ticker], 180)).get(ticker) ?? [];
        const [description, actions] = await Promise.all([this.strapi.companyDescription(ticker), this.actions.forTicker(ticker)]);
        const facts = deepDiveFacts(ticker, q.name, q.sector, closes, description, actions.slice(0, 4));
        return facts ? deepDiveDraft(facts, weekStart(today)) : null;
      }
      case 'Investor Education': {
        if (!force && dow !== 6) return null;
        const posted = await this.prisma.blogAutopost.findMany({ where: { category: 'Investor Education', status: { in: ['published', 'draft'] } }, select: { key: true } });
        const used = new Set(posted.map((p) => p.key));
        const topic = EDUCATION_TOPICS.find((t) => !used.has(t.slug));
        return topic ? educationDraft(topic) : null;
      }
    }
    return null;
  }

  private async report(ymd: string): Promise<ReportLite | null> {
    try {
      const r = await this.reports.getPublic(ymd);
      return { sessionYmd: r.sessionYmd, label: r.label, url: r.url, headline: r.headline, summary: r.summary, story: r.story, lessons: r.lessons, facts: r.facts, correction: r.correction };
    } catch {
      return null;
    }
  }

  private async reportsBetween(from: string, to: string): Promise<ReportLite[]> {
    const days: string[] = [];
    for (let d = from; d <= to; d = addDays(d, 1)) if (weekday(d) !== 0 && weekday(d) !== 6) days.push(d);
    const found = await Promise.all(days.map((d) => this.report(d)));
    return found.filter((r): r is ReportLite => r !== null);
  }
}

export { BLOG_CATEGORIES, isoWeek };
