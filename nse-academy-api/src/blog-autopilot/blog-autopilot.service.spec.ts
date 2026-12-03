import { NotFoundException } from '@nestjs/common';
import type { MarketFacts } from '../market-report/market-facts';
import { BlogAutopilotService, MAX_ATTEMPTS } from './blog-autopilot.service';
import { CmsRefusedError } from './strapi-articles.service';
import { DEFAULT_CONFIG, EDUCATION_TOPICS } from './categories';

// Thursday 3 December 2026, 22:30 Nairobi: after the daily report is out.
const NOW = new Date('2026-12-03T19:30:00Z');
const FRIDAY = new Date('2026-12-04T19:30:00Z');

const mover = (ticker: string, changePct: number) => ({ ticker, name: `${ticker} Ltd`, price: 30, changePct, valueKes: 5_000_000, volume: 1000 });
const facts = (ymd: string): MarketFacts => ({
  sessionYmd: ymd, label: ymd, shortLabel: ymd, breadth: { advancers: 20, decliners: 15, unchanged: 5, traded: 40 }, valueTradedKes: 400_000_000, avgValueTradedKes: null, valueVsAvgPct: null, valueVsAvgNote: null,
  previous: null, gainers: [mover('SCOM', 3)], losers: [mover('KCB', -2)], active: [mover('EQTY', 0.4)], volumeSpikes: [], limitMoves: [], sectors: [], concentration: null,
});
const report = (ymd: string) => ({ sessionYmd: ymd, label: `Day ${ymd}`, url: `https://nseacademy.co.ke/market-report/${ymd}`, headline: `Headline ${ymd}`, summary: 'Twenty stocks rose.', story: ['One.'], lessons: [], facts: facts(ymd), correction: null });

const goodAnswer = JSON.stringify({ lead: null, sections: [{ heading: 'In the news', paragraphs: [{ text: 'According to Business Daily, the bank reported profit of 40 billion.', cites: [1] }] }] });
const source = (n = 1) => ({ title: `Source ${n}`, url: `https://www.businessdailyafrica.com/${n}`, content: 'The bank reported profit of 40 billion shillings for the year.' });

interface Opts {
  config?: Record<string, unknown>;
  token?: boolean;
  reports?: Record<string, ReturnType<typeof report>>;
  results?: ReturnType<typeof source>[];
  ai?: string[] | 'unconfigured';
  actions?: Record<string, unknown>[];
  createFails?: boolean;
  preset?: { category: string; key: string; status: string; attempts?: number; updatedAt?: Date }[];
}

function make(o: Opts = {}) {
  const posts = new Map<string, any>();
  let n = 0;
  for (const p of o.preset ?? []) posts.set(`${p.category}|${p.key}`, { id: `p${++n}`, title: '', slug: '', attempts: 1, createdAt: new Date(), updatedAt: new Date(), ...p });
  const find = (where: any) => (where.id ? [...posts.values()].find((p) => p.id === where.id) : posts.get(`${where.category_key.category}|${where.category_key.key}`));
  const match = (w: any, p: any) =>
    (!w.status || (w.status.in ? w.status.in.includes(p.status) : w.status === p.status)) && (!w.createdAt || p.createdAt >= w.createdAt.gte) && (!w.category || w.category === p.category) && (!w.key?.in || w.key.in.includes(p.key));
  const prisma: any = {
    blogAutopilotConfig: {
      findUnique: jest.fn(async () => (o.config ? { config: o.config } : null)),
      create: jest.fn(async () => ({})),
      upsert: jest.fn(async () => ({})),
    },
    blogAutopost: {
      findUnique: jest.fn(async ({ where }: any) => find(where) ?? null),
      create: jest.fn(async ({ data }: any) => {
        if (posts.has(`${data.category}|${data.key}`)) throw Object.assign(new Error('dup'), { code: 'P2002' });
        const row = { id: `p${++n}`, attempts: 1, slug: '', createdAt: new Date(), updatedAt: new Date(), ...data };
        posts.set(`${data.category}|${data.key}`, row);
        return row;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const row = find(where);
        for (const [k, v] of Object.entries(data)) row[k] = v && typeof v === 'object' && 'increment' in (v as object) ? row[k] + (v as any).increment : v && typeof v === 'object' && 'decrement' in (v as object) ? row[k] - (v as any).decrement : v;
        row.updatedAt = new Date();
        return row;
      }),
      count: jest.fn(async ({ where }: any) => [...posts.values()].filter((p) => match(where, p)).length),
      findMany: jest.fn(async ({ where }: any) => [...posts.values()].filter((p) => match(where ?? {}, p))),
    },
    corporateAction: { findMany: jest.fn(async () => o.actions ?? []) },
    $queryRaw: jest.fn(async () => []),
  };
  const reports: any = { getPublic: jest.fn(async (ymd: string) => { const r = o.reports?.[ymd]; if (!r) throw new NotFoundException(); return r; }) };
  const marketData: any = { listQuotes: jest.fn(async () => []), listListed: jest.fn(async () => [{ ticker: 'COOP', name: 'Co-operative Bank', sector: 'Banking' }]) };
  const actions: any = { forTicker: jest.fn(async () => []) };
  const tavily: any = { hasCredentials: () => true, search: jest.fn(async () => o.results ?? []) };
  const answers = Array.isArray(o.ai) ? [...o.ai] : [goodAnswer];
  const openRouter: any = { hasCredentials: () => o.ai !== 'unconfigured', chatCompletionDetailed: jest.fn(async () => ({ content: answers.length > 1 ? answers.shift() : answers[0], model: 'm1', usage: {} })) };
  const strapi: any = {
    configured: () => o.token ?? true,
    tokenName: () => ((o.token ?? true) ? 'CMS_API_TOKEN' : null),
    create: jest.fn(async () => { if (o.createFails) throw new Error('The CMS refused the article (HTTP 403): Forbidden'); return { documentId: 'doc1' }; }),
    companyDescription: jest.fn(async () => null),
  };
  const notifier: any = { notify: jest.fn(async () => undefined), notifyOnce: jest.fn(async () => true) };
  const config: any = { get: (k: string) => (k === 'SITE_URL' ? 'https://nseacademy.co.ke' : undefined) };
  const svc = new BlogAutopilotService(prisma, config, reports, marketData, actions, tavily, openRouter, strapi, notifier);
  return { svc, prisma, posts, reports, tavily, openRouter, strapi, notifier };
}

const withReport = (extra: Opts = {}) => make({ reports: { '2026-12-03': report('2026-12-03') }, ...extra });

describe('the switches', () => {
  it('does nothing at all when the kill switch is off', async () => {
    const { svc, strapi, reports } = withReport({ config: { ...DEFAULT_CONFIG, enabled: false } });
    expect((await svc.run('Daily Update', { now: NOW })).status).toBe('disabled');
    expect(reports.getPublic).not.toHaveBeenCalled();
    expect(strapi.create).not.toHaveBeenCalled();
  });

  it('does nothing for a category that is off', async () => {
    const { svc, strapi } = withReport({ config: { ...DEFAULT_CONFIG, categories: { ...DEFAULT_CONFIG.categories, 'Daily Update': { mode: 'off' } } } });
    expect((await svc.run('Daily Update', { now: NOW })).status).toBe('off');
    expect(strapi.create).not.toHaveBeenCalled();
  });

  it('says so, and spends nothing, until the CMS token is set', async () => {
    const { svc, posts, tavily, openRouter } = withReport({ token: false });
    const r = await svc.run('Daily Update', { now: NOW });
    expect(r).toMatchObject({ status: 'not-configured', note: 'CMS_WRITE_TOKEN is not set' });
    expect(posts.size).toBe(0);
    expect(tavily.search).not.toHaveBeenCalled();
    expect(openRouter.chatCompletionDetailed).not.toHaveBeenCalled();
  });

  it('stops at the daily cap', async () => {
    const { svc, strapi } = withReport({ config: { ...DEFAULT_CONFIG, dailyCap: 2 }, preset: [{ category: 'NSE News', key: 'a', status: 'published' }, { category: 'IPO Watch', key: 'b', status: 'draft' }] });
    expect((await svc.run('Daily Update', { now: NOW })).status).toBe('capped');
    expect(strapi.create).not.toHaveBeenCalled();
  });
});

describe('Daily Update', () => {
  it('has nothing to do before the report is out, or at the weekend', async () => {
    const { svc } = make();
    expect((await svc.run('Daily Update', { now: NOW })).status).toBe('nothing-due');
    expect((await withReport().svc.run('Daily Update', { now: new Date('2026-12-05T19:30:00Z') })).status).toBe('nothing-due');
  });

  it('publishes the report as a post, records it, and emails a copy', async () => {
    const { svc, strapi, posts, notifier } = withReport();
    const r = await svc.run('Daily Update', { now: NOW });
    expect(r.status).toBe('published');
    expect(r.url).toMatch(/^https:\/\/nseacademy\.co\.ke\/blog\/headline-2026-12-03-/);
    expect(strapi.create).toHaveBeenCalledWith(expect.objectContaining({ category: 'Daily Update', title: 'Headline 2026-12-03', mode: 'publish', tags: expect.arrayContaining(['daily update']) }));
    const row = posts.get('Daily Update|2026-12-03');
    expect(row).toMatchObject({ status: 'published', strapiDocumentId: 'doc1' });
    expect(row.emailedAt).toBeInstanceOf(Date);
    expect(notifier.notify).toHaveBeenCalledTimes(1);
    expect(notifier.notify.mock.calls[0][0]).toMatchObject({ subject: 'Published on the blog: Headline 2026-12-03', tags: ['blog-autopilot'] });
  });

  it('posts the same day only once, however many times the schedule runs', async () => {
    const { svc, strapi } = withReport();
    await svc.run('Daily Update', { now: NOW });
    expect((await svc.run('Daily Update', { now: NOW })).status).toBe('already-done');
    expect(strapi.create).toHaveBeenCalledTimes(1);
  });

  it('adds web context that passed checking, and lists only the sources it used', async () => {
    const { svc, strapi, openRouter } = withReport({ results: [source(1), source(2)] });
    await svc.run('Daily Update', { now: NOW });
    expect(openRouter.chatCompletionDetailed).toHaveBeenCalledTimes(1);
    const body = strapi.create.mock.calls[0][0].body;
    expect(body).toContain('## In the news');
    expect(body).toContain('According to Business Daily, the bank reported profit of 40 billion. [2]');
    expect(body).toMatch(/2\. \[Source 1\]/);
    expect(body).not.toContain('Source 2');
  });

  it('asks again with the problems when the writer invents a number, then posts without context if it never gets it right', async () => {
    const bad = JSON.stringify({ lead: null, sections: [{ heading: 'In the news', paragraphs: [{ text: 'According to Business Daily, profit hit 99 billion.', cites: [1] }] }] });
    const { svc, strapi, openRouter, posts } = withReport({ results: [source()], ai: [bad] });
    const r = await svc.run('Daily Update', { now: NOW });
    expect(openRouter.chatCompletionDetailed).toHaveBeenCalledTimes(3);
    expect(openRouter.chatCompletionDetailed.mock.calls[1][0].messages.at(-1).content).toMatch(/rejected.*number 99/s);
    expect(r.status).toBe('published');
    expect(r.note).toMatch(/posted without web context/);
    expect(strapi.create.mock.calls[0][0].body).not.toContain('In the news');
    expect(posts.get('Daily Update|2026-12-03').note).toMatch(/without web context/);
  });

  it('succeeds on a corrected second answer', async () => {
    const bad = JSON.stringify({ lead: null, sections: [{ heading: 'In the news', paragraphs: [{ text: 'According to Business Daily, profit hit 99 billion.', cites: [1] }] }] });
    const { svc, openRouter, strapi } = withReport({ results: [source()], ai: [bad, goodAnswer] });
    await svc.run('Daily Update', { now: NOW });
    expect(openRouter.chatCompletionDetailed).toHaveBeenCalledTimes(2);
    expect(strapi.create.mock.calls[0][0].body).toContain('In the news');
  });

  it('saves a draft instead when the category is on draft', async () => {
    const { svc, strapi, posts, notifier } = withReport({ config: { ...DEFAULT_CONFIG, categories: { ...DEFAULT_CONFIG.categories, 'Daily Update': { mode: 'draft' } } } });
    const r = await svc.run('Daily Update', { now: NOW });
    expect(r.status).toBe('draft');
    expect(strapi.create).toHaveBeenCalledWith(expect.objectContaining({ mode: 'draft' }));
    expect(posts.get('Daily Update|2026-12-03').status).toBe('draft');
    expect(notifier.notify.mock.calls[0][0].subject).toMatch(/^Draft on the blog/);
  });

  it('sends no email when emailing is off', async () => {
    const { svc, notifier } = withReport({ config: { ...DEFAULT_CONFIG, emailCopy: false } });
    await svc.run('Daily Update', { now: NOW });
    expect(notifier.notify).not.toHaveBeenCalled();
  });
});

describe('failure and retry', () => {
  it('records a CMS refusal and does not retry straight away', async () => {
    const { svc, posts, strapi } = withReport({ createFails: true });
    const r = await svc.run('Daily Update', { now: NOW });
    expect(r).toMatchObject({ status: 'failed' });
    expect(r.note).toMatch(/refused the article/);
    expect(posts.get('Daily Update|2026-12-03')).toMatchObject({ status: 'failed', attempts: 1 });
    expect((await svc.run('Daily Update', { now: NOW })).status).toBe('already-done');
    expect(strapi.create).toHaveBeenCalledTimes(1);
  });

  it('emails the admin about a failed post, once a day per category', async () => {
    const { svc, notifier } = withReport({ createFails: true });
    await svc.run('Daily Update', { now: NOW });
    expect(notifier.notifyOnce).toHaveBeenCalledTimes(1);
    expect(notifier.notifyOnce.mock.calls[0][0]).toBe('blog-autopilot-failed:Daily Update:2026-12-03');
    expect(notifier.notifyOnce.mock.calls[0][2]).toMatchObject({ subject: 'Blog autopilot could not post: Headline 2026-12-03', tags: ['blog-autopilot'] });
  });

  it('treats a refused CMS token as a setting to fix: pauses, spends nothing meanwhile and does not use up the post\'s attempts', async () => {
    const { svc, strapi, posts, tavily, openRouter, notifier } = withReport({ results: [source()] });
    strapi.create.mockRejectedValue(new CmsRefusedError('The CMS refused the article (HTTP 403): Forbidden'));
    const first = await svc.run('Daily Update', { now: NOW });
    expect(first.status).toBe('failed');
    expect(posts.get('Daily Update|2026-12-03').attempts).toBe(0);
    expect((await svc.status()).cmsRefused).toBe(true);
    expect(notifier.notifyOnce).toHaveBeenCalledTimes(1);

    tavily.search.mockClear();
    openRouter.chatCompletionDetailed.mockClear();
    const second = await svc.run('Daily Update', { now: NOW });
    expect(second).toMatchObject({ status: 'not-configured', note: expect.stringMatching(/refused the token/) });
    expect(tavily.search).not.toHaveBeenCalled();
    expect(openRouter.chatCompletionDetailed).not.toHaveBeenCalled();
  });

  it('still lets a preview run while the CMS token is refused', async () => {
    const { svc, strapi } = withReport();
    strapi.create.mockRejectedValue(new CmsRefusedError('HTTP 403'));
    await svc.run('Daily Update', { now: NOW });
    expect((await svc.run('Daily Update', { now: NOW, dryRun: true })).status).toBe('preview');
  });

  it('does not email about a failed preview', async () => {
    const { svc, notifier } = withReport({ createFails: true });
    await svc.run('Daily Update', { now: NOW, dryRun: true });
    expect(notifier.notifyOnce).not.toHaveBeenCalled();
  });

  it('tries a failed post again after a pause, counting the attempt', async () => {
    const old = new Date(Date.now() - 30 * 60_000);
    const { svc, posts, strapi } = withReport({ preset: [{ category: 'Daily Update', key: '2026-12-03', status: 'failed', attempts: 1, updatedAt: old }] });
    expect((await svc.run('Daily Update', { now: NOW })).status).toBe('published');
    expect(posts.get('Daily Update|2026-12-03')).toMatchObject({ status: 'published', attempts: 2 });
    expect(strapi.create).toHaveBeenCalledTimes(1);
  });

  it('gives up after the maximum number of attempts', async () => {
    const old = new Date(Date.now() - 60 * 60_000);
    const { svc, strapi } = withReport({ preset: [{ category: 'Daily Update', key: '2026-12-03', status: 'failed', attempts: MAX_ATTEMPTS, updatedAt: old }] });
    expect((await svc.run('Daily Update', { now: NOW })).status).toBe('already-done');
    expect(strapi.create).not.toHaveBeenCalled();
  });

  it('leaves alone a post another run is in the middle of, but picks up one that was abandoned', async () => {
    const fresh = withReport({ preset: [{ category: 'Daily Update', key: '2026-12-03', status: 'working', updatedAt: new Date() }] });
    expect((await fresh.svc.run('Daily Update', { now: NOW })).status).toBe('already-done');
    const stale = withReport({ preset: [{ category: 'Daily Update', key: '2026-12-03', status: 'working', updatedAt: new Date(Date.now() - 40 * 60_000) }] });
    expect((await stale.svc.run('Daily Update', { now: NOW })).status).toBe('published');
  });
});

describe('dry run', () => {
  it('builds and checks the post for reading, and touches nothing', async () => {
    const { svc, strapi, posts, notifier } = withReport({ results: [source()] });
    const r = await svc.run('Daily Update', { now: NOW, dryRun: true });
    expect(r.status).toBe('preview');
    expect(r.preview?.body).toContain('## Key numbers');
    expect(r.preview?.body).toContain('## In the news');
    expect(r.preview?.sources.map((s) => s.title)).toContain('Source 1');
    expect(strapi.create).not.toHaveBeenCalled();
    expect(notifier.notify).not.toHaveBeenCalled();
    expect(posts.size).toBe(0);
  });

  it('works before the CMS token is set, so the first post can be read before anything is switched on', async () => {
    const { svc } = withReport({ token: false });
    expect((await svc.run('Daily Update', { now: NOW, dryRun: true })).status).toBe('preview');
  });
});

describe('posts that need sources', () => {
  const ipoDay = new Date('2026-11-30T09:00:00Z'); // Monday

  it('IPO Watch is skipped, not published bare, when the search finds fewer than two sources', async () => {
    const { svc, strapi, openRouter, posts } = make({ results: [source(1)] });
    const r = await svc.run('IPO Watch', { now: ipoDay });
    expect(r.status).toBe('skipped');
    expect(r.note).toMatch(/only 1 usable source/);
    expect(openRouter.chatCompletionDetailed).not.toHaveBeenCalled();
    expect(strapi.create).not.toHaveBeenCalled();
    expect(posts.get('IPO Watch|2026-W49').status).toBe('skipped');
  });

  it('IPO Watch publishes what the writer produced from its sources, with the opening written by the model', async () => {
    const answer = JSON.stringify({ lead: { text: 'According to Business Daily, one offer is open.', cites: [1] }, sections: [{ heading: 'The offer', paragraphs: [{ text: 'According to Business Daily, the bank reported profit of 40 billion.', cites: [2] }] }] });
    const { svc, strapi } = make({ results: [source(1), source(2)], ai: [answer] });
    const r = await svc.run('IPO Watch', { now: ipoDay });
    expect(r.status).toBe('published');
    const body = strapi.create.mock.calls[0][0].body;
    expect(body.startsWith('According to Business Daily, one offer is open. [1]')).toBe(true);
    expect(body).toContain('## Sources');
  });

  it('IPO Watch is skipped when the writer never produces text that passes the checks', async () => {
    const bad = JSON.stringify({ lead: { text: 'An IPO raises 5,000 million.', cites: [1] }, sections: [{ heading: 'H', paragraphs: [{ text: 'You should buy this.', cites: [1] }] }] });
    const { svc, strapi } = make({ results: [source(1), source(2)], ai: [bad] });
    const r = await svc.run('IPO Watch', { now: ipoDay });
    expect(r.status).toBe('skipped');
    expect(strapi.create).not.toHaveBeenCalled();
  });

  it('IPO Watch only runs on Mondays unless it is forced', async () => {
    const { svc } = make({ results: [source(1), source(2)] });
    expect((await svc.run('IPO Watch', { now: NOW })).status).toBe('nothing-due');
  });

  it('is skipped, saying why, when the AI key is missing', async () => {
    const { svc } = make({ results: [source(1), source(2)], ai: 'unconfigured' });
    const r = await svc.run('IPO Watch', { now: ipoDay });
    expect(r).toMatchObject({ status: 'skipped', note: 'OPENROUTER_API_KEY is not set' });
  });
});

describe('Investor Education', () => {
  const saturday = new Date('2026-12-05T08:00:00Z');
  const answer = JSON.stringify({ lead: { text: 'According to Business Daily, the bank reported profit of 40 billion.', cites: [1] }, sections: [{ heading: 'How it works', paragraphs: [{ text: 'According to Business Daily, the bank reported profit of 40 billion.', cites: [2] }] }] });

  it('writes the first topic that has not been posted, then the next', async () => {
    const first = make({ results: [source(1), source(2)], ai: [answer] });
    const r1 = await first.svc.run('Investor Education', { now: saturday });
    expect(r1.title).toBe(EDUCATION_TOPICS[0].title);

    const second = make({ results: [source(1), source(2)], ai: [answer], preset: [{ category: 'Investor Education', key: EDUCATION_TOPICS[0].slug, status: 'published' }] });
    const r2 = await second.svc.run('Investor Education', { now: saturday });
    expect(r2.title).toBe(EDUCATION_TOPICS[1].title);
  });

  it('only runs on Saturdays', async () => {
    expect((await make({ results: [source(1), source(2)] }).svc.run('Investor Education', { now: NOW })).status).toBe('nothing-due');
  });
});

describe('NSE News', () => {
  const action = (id: string, createdAt = new Date()) => ({ id, ticker: 'COOP', kind: 'DIVIDEND', headline: 'Interim dividend of KSh 1.50 per share', amountKes: 1.5, announcedOn: null, booksCloseOn: new Date('2026-12-15T00:00:00Z'), paymentOn: null, sourceUrl: null, status: 'published', createdAt });

  it('writes one post per confirmed announcement, from the record', async () => {
    const { svc, strapi, posts } = make({ actions: [action('c1')] });
    const r = await svc.run('NSE News', { now: NOW });
    expect(r.status).toBe('published');
    expect(strapi.create.mock.calls[0][0].title).toBe('Co-operative Bank: Interim dividend of KSh 1.50 per share');
    expect(strapi.create.mock.calls[0][0].body).toContain('| Register closes | Tuesday, 15 December 2026 |');
    expect(posts.has('NSE News|action:c1')).toBe(true);
  });

  it('moves on to the next announcement once one is posted, and has nothing when all are', async () => {
    const { svc, strapi } = make({ actions: [action('c1'), action('c2')], preset: [{ category: 'NSE News', key: 'action:c1', status: 'published' }] });
    await svc.run('NSE News', { now: NOW });
    expect(strapi.create).toHaveBeenCalledTimes(1);
    const done = make({ actions: [action('c1')], preset: [{ category: 'NSE News', key: 'action:c1', status: 'published' }] });
    expect((await done.svc.run('NSE News', { now: NOW })).status).toBe('nothing-due');
  });

  it('has nothing when no announcement is recent', async () => {
    expect((await make({ actions: [] }).svc.run('NSE News', { now: NOW })).status).toBe('nothing-due');
  });
});

describe('Weekly Roundup', () => {
  const week = (...days: string[]) => Object.fromEntries(days.map((d) => [d, report(d)]));

  it('waits for Friday\'s report before writing the week', async () => {
    const { svc } = make({ reports: week('2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03') });
    expect((await svc.run('Weekly Roundup', { now: FRIDAY })).status).toBe('nothing-due');
  });

  it('is written once the whole week is in', async () => {
    const { svc, strapi, posts } = make({ reports: week('2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04') });
    const r = await svc.run('Weekly Roundup', { now: FRIDAY });
    expect(r.status).toBe('published');
    expect(strapi.create.mock.calls[0][0].title).toBe('NSE weekly roundup: 30 Nov to 4 Dec 2026');
    expect(posts.has('Weekly Roundup|2026-W49')).toBe(true);
  });

  it('is not written from fewer than three sessions', async () => {
    const { svc } = make({ reports: week('2026-11-30', '2026-12-04') });
    expect((await svc.run('Weekly Roundup', { now: FRIDAY })).status).toBe('nothing-due');
  });

  it('only runs from Friday', async () => {
    const { svc } = make({ reports: week('2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04') });
    expect((await svc.run('Weekly Roundup', { now: NOW })).status).toBe('nothing-due');
  });
});

describe('Stock Deep Dive', () => {
  const wednesday = new Date('2026-12-02T08:00:00Z');
  const closeRows = (ticker: string) => Array.from({ length: 40 }, (_, i) => ({ ticker, d: new Date(Date.parse('2026-10-20T00:00:00Z') + i * 86_400_000).toISOString().slice(0, 10), price: 20 + i * 0.25 }));
  const answer = JSON.stringify({ lead: null, sections: [{ heading: 'In the news', paragraphs: [{ text: 'According to Business Daily, the bank reported profit of 40 billion.', cites: [1] }] }] });

  function build(preset: Opts['preset'] = []) {
    const h = make({ results: [source(1)], ai: [answer], preset });
    h.prisma.$queryRaw.mockImplementation(async () => closeRows('KCB'));
    (h.svc as any).marketData.listQuotes = jest.fn(async () => [
      { ticker: 'SCOM', name: 'Safaricom', price: 28, volume: 9_000_000, sector: 'Telecommunications' },
      { ticker: 'KCB', name: 'KCB Group', price: 38, volume: 2_000_000, sector: 'Banking' },
      { ticker: 'ALP', name: 'ALP', price: 0.95, volume: 99_999_999, sector: null },
    ]);
    return h;
  }

  it('writes about the busiest company not covered lately, and never a dollar counter', async () => {
    const h = build([{ category: 'Stock Deep Dive', key: 'SCOM:2026-W47', status: 'published' }]);
    h.prisma.$queryRaw.mockImplementation(async () => closeRows('KCB'));
    const r = await h.svc.run('Stock Deep Dive', { now: wednesday });
    expect(r.status).toBe('published');
    expect(h.strapi.create.mock.calls[0][0].title).toBe('KCB Group (KCB): a closer look');
    expect(h.strapi.create.mock.calls[0][0].body).toContain('| Last close | KSh 29.75');
    expect(h.posts.has('Stock Deep Dive|KCB:2026-W49')).toBe(true);
  });

  it('has nothing to write when the stock has too little history', async () => {
    const h = build();
    h.prisma.$queryRaw.mockImplementation(async () => closeRows('SCOM').slice(0, 4));
    expect((await h.svc.run('Stock Deep Dive', { now: wednesday })).status).toBe('nothing-due');
  });

  it('only runs on Wednesdays', async () => {
    expect((await build().svc.run('Stock Deep Dive', { now: NOW })).status).toBe('nothing-due');
  });
});

describe('Market Analysis', () => {
  const sunday = new Date('2026-12-06T09:00:00Z');
  const weekdays = (from: string, n: number) => Array.from({ length: n }, (_, i) => new Date(Date.parse(`${from}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10));
  const reportsFor = (...starts: string[]) => Object.fromEntries(starts.flatMap((s) => weekdays(s, 5)).map((d) => [d, report(d)]));

  it('needs a few weeks of reports before it says anything about a trend', async () => {
    expect((await make({ reports: reportsFor('2026-11-30') }).svc.run('Market Analysis', { now: sunday })).status).toBe('nothing-due');
  });

  it('is written at the weekend from the weeks of reports it holds', async () => {
    const { svc, strapi, posts } = make({ reports: reportsFor('2026-11-16', '2026-11-23', '2026-11-30') });
    const r = await svc.run('Market Analysis', { now: sunday });
    expect(r.status).toBe('published');
    expect(strapi.create.mock.calls[0][0].body).toContain('## The last 3 weeks');
    expect(posts.has('Market Analysis|2026-W49')).toBe(true);
  });

  it('does not run on a weekday', async () => {
    expect((await make({ reports: reportsFor('2026-11-16', '2026-11-23', '2026-11-30') }).svc.run('Market Analysis', { now: NOW })).status).toBe('nothing-due');
  });
});
