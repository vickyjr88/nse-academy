import type { MarketFacts, MoverFact } from '../market-report/market-facts';
import { Draft, assemble, buildPrompt } from './article';
import { Context, Source } from './article-verify';
import {
  ActionLite, ReportLite, dailyUpdateDraft, deepDiveDraft, deepDiveFacts, educationDraft, ipoWatchDraft, kshWords, marketAnalysisDraft, nseNewsDraft, pickDeepDiveTicker, sectorAverages,
  weekSummaries, weeklyMoves, weeklyRoundupDraft,
} from './recipes';
import { EDUCATION_TOPICS } from './categories';

const mover = (ticker: string, changePct: number, price = 30, valueKes = 5_000_000): MoverFact => ({ ticker, name: `${ticker} Ltd`, price, changePct, valueKes, volume: 1000 });

function facts(ymd: string, over: Partial<MarketFacts> = {}): MarketFacts {
  return {
    sessionYmd: ymd, label: ymd, shortLabel: ymd, breadth: { advancers: 20, decliners: 15, unchanged: 5, traded: 40 }, valueTradedKes: 400_000_000, avgValueTradedKes: 350_000_000, valueVsAvgPct: 14,
    valueVsAvgNote: '14% above its recent average', previous: null, gainers: [mover('SCOM', 3.2, 28.5)], losers: [mover('KCB', -2.1, 38.9)], active: [mover('EQTY', 0.4, 52.5, 90_000_000)],
    volumeSpikes: [], limitMoves: [], sectors: [{ sector: 'Banking', changePct: 0.6, valueKes: 1, stocks: 9 }, { sector: 'Telecommunications', changePct: -0.2, valueKes: 1, stocks: 1 }], concentration: null, ...over,
  };
}
const report = (ymd: string, over: Partial<ReportLite> = {}): ReportLite => ({
  sessionYmd: ymd, label: `Day ${ymd}`, url: `https://nseacademy.co.ke/market-report/${ymd}`, headline: `Headline ${ymd}`, summary: 'Twenty stocks rose.', story: ['Para one.'], lessons: [{ title: 'Lesson', body: 'Body.' }], facts: facts(ymd), correction: null, ...over,
});

describe('kshWords', () => {
  it('says turnover the way a person would', () => {
    expect(kshWords(405_800_000)).toBe('KSh 405.8 million');
    expect(kshWords(2_340_000_000)).toBe('KSh 2.34 billion');
    expect(kshWords(850_000)).toBe('KSh 850,000');
  });
});

describe('assemble', () => {
  const draft: Draft = {
    category: 'Daily Update', key: '2026-12-03', title: 'T', lead: 'Twenty stocks rose.', factsMarkdown: '## Key numbers\n\n- x', fixedSources: [{ title: 'Report', url: 'https://nseacademy.co.ke/r' }],
    searches: [], brief: '', needsContext: false, minSources: 0, tags: [],
  };
  const sources: Source[] = [
    { title: 'First', url: 'https://www.businessdailyafrica.com/a', content: 'a' },
    { title: 'Second', url: 'https://www.nation.africa/b', content: 'b' },
    { title: 'Unused', url: 'https://example.com/c', content: 'c' },
  ];
  const context: Context = { lead: null, sections: [{ heading: 'In the news', paragraphs: [{ text: 'According to Second, a thing happened.', cites: [2] }, { text: 'According to First, another.', cites: [1, 2] }] }] };

  it('lists the fixed sources first, then only the cited ones, numbered in order of first use', () => {
    const a = assemble(draft, context, sources, '2026-12-03');
    expect(a.body).toContain('According to Second, a thing happened. [2]');
    expect(a.body).toContain('According to First, another. [2][3]');
    expect(a.body).toMatch(/1\. \[Report\]\(https:\/\/nseacademy.co.ke\/r\)/);
    expect(a.body).toMatch(/2\. \[Second\].*nation.africa/);
    expect(a.body).toMatch(/3\. \[First\].*businessdailyafrica.com/);
    expect(a.body).not.toContain('Unused');
    expect(a.body).toContain('Researched on 2026-12-03.');
    expect(a.body).toContain('not investment advice');
  });

  it('works without any context: the facts and the disclaimer only', () => {
    const a = assemble(draft, null, [], '2026-12-03');
    expect(a.body).toContain('Twenty stocks rose.');
    expect(a.body).toContain('## Key numbers');
    expect(a.body).not.toContain('In the news');
    expect(a.excerpt).toBe('Twenty stocks rose.');
  });

  it('takes the opening from the writer when the recipe has none', () => {
    const a = assemble({ ...draft, lead: null, factsMarkdown: '', fixedSources: [] }, { lead: { text: 'An IPO is open.', cites: [1] }, sections: [] }, sources, '2026-12-03');
    expect(a.body.startsWith('An IPO is open. [1]')).toBe(true);
    expect(a.excerpt).toBe('An IPO is open.');
  });

  it('shortens a long opening for the excerpt and estimates a read time', () => {
    const a = assemble({ ...draft, lead: 'word '.repeat(80).trim() }, null, [], '2026-12-03');
    expect(a.excerpt.length).toBeLessThanOrEqual(201);
    expect(a.excerpt.endsWith('…')).toBe(true);
    expect(a.readTimeMinutes).toBeGreaterThanOrEqual(2);
  });
});

describe('buildPrompt', () => {
  it('puts the rules, the facts and the numbered sources in front of the writer', () => {
    const { system, user } = buildPrompt(ipoWatchDraft('2026-12-01'), [{ title: 'IPO opens', url: 'https://x.com/a', content: 'The offer opens on 5 December.', publishedDate: '2026-11-30' }], 'a fact', '2026-12-01');
    expect(system).toMatch(/Use only the facts and the sources/);
    expect(system).toMatch(/No advice, no predictions/);
    expect(user).toContain('[1] IPO opens');
    expect(user).toContain('Published: 2026-11-30');
    expect(user).toContain('Write the opening of the post as "lead"');
  });

  it('says the opening is already written when it is', () => {
    const { user } = buildPrompt(educationDraft(EDUCATION_TOPICS[0]), [], '', '2026-12-01');
    expect(user).toContain('Write the opening');
    const withLead = buildPrompt({ ...ipoWatchDraft('2026-12-01'), lead: 'Already.' }, [], '', '2026-12-01');
    expect(withLead.user).toContain('already written');
  });
});

describe('weekly roundup', () => {
  const days = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'];
  const sessions = days.map((d) => report(d));

  it('computes week-on-week moves from the last close before the week, and leaves out a stock with no base', () => {
    const closes = new Map([
      ['SCOM', [{ date: '2026-11-27', price: 25 }, { date: '2026-12-02', price: 27 }, { date: '2026-12-04', price: 30 }]],
      ['KCB', [{ date: '2026-11-26', price: 40 }, { date: '2026-12-04', price: 38 }]],
      ['NEW', [{ date: '2026-12-02', price: 5 }, { date: '2026-12-04', price: 9 }]],
    ]);
    const m = weeklyMoves(closes, new Map([['SCOM', 'Safaricom']]), '2026-11-30', '2026-12-04');
    expect(m.gainers).toEqual([{ ticker: 'SCOM', name: 'Safaricom', changePct: 20, price: 30 }]);
    expect(m.losers).toEqual([{ ticker: 'KCB', name: 'KCB', changePct: -5, price: 38 }]);
  });

  it('opens with the week in numbers and compares with the week before when it can', () => {
    const d = weeklyRoundupDraft({ start: '2026-11-30', end: '2026-12-04', sessions, previousValueKes: 1_000_000_000, moves: { gainers: [], losers: [] } });
    expect(d.key).toBe('2026-W49');
    expect(d.lead).toContain('traded on 5 days');
    expect(d.lead).toContain('100 stock rises were recorded against 75 falls');
    expect(d.lead).toContain('KSh 2.00 billion'.replace('2.00', '2'));
    expect(d.lead).toMatch(/100% more than the week before/);
    expect(d.fixedSources).toHaveLength(5);
    expect(d.factsMarkdown).toContain('## Day by day');
    expect(d.factsMarkdown).toContain('| Mon 30 Nov | 20 | 15 |');
  });

  it('does not invent a comparison when the week before is unknown', () => {
    const d = weeklyRoundupDraft({ start: '2026-11-30', end: '2026-12-04', sessions, previousValueKes: null, moves: { gainers: [], losers: [] } });
    expect(d.lead).not.toMatch(/than the week before/);
  });
});

describe('market analysis', () => {
  const reports: ReportLite[] = [];
  for (const [week, base] of [['2026-11-09', 300], ['2026-11-16', 300], ['2026-11-23', 300], ['2026-11-30', 450]] as const) {
    for (let i = 0; i < 5; i++) reports.push(report(new Date(Date.parse(`${week}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10), { facts: facts('x', { valueTradedKes: base * 1_000_000 }) }));
  }

  it('rolls reports up into ISO weeks', () => {
    const w = weekSummaries(reports);
    expect(w.map((x) => x.id)).toEqual(['2026-W46', '2026-W47', '2026-W48', '2026-W49']);
    expect(w[0]).toMatchObject({ sessions: 5, avgAdvancers: 20, avgDecliners: 15 });
    expect(w[3].valueKes).toBe(2_250_000_000);
  });

  it('averages each sector\'s daily moves and sorts them', () => {
    const s = sectorAverages(reports.slice(-5));
    expect(s[0]).toEqual({ sector: 'Banking', avgDailyPct: 0.6, days: 5 });
    expect(s[1].sector).toBe('Telecommunications');
  });

  it('compares the latest week with the average of the earlier ones and calls the sector figure what it is', () => {
    const d = marketAnalysisDraft(weekSummaries(reports), reports.slice(-5), '2026-12-04');
    expect(d.lead).toContain('50% above the average of the previous 3 weeks');
    expect(d.factsMarkdown).toContain('not a weekly return');
    expect(d.factsMarkdown).toContain('Average daily move');
    expect(d.key).toBe('2026-W49');
  });
});

describe('daily update', () => {
  it('is the verified report: headline, summary, tables, story and lessons', () => {
    const d = dailyUpdateDraft(report('2026-12-03', { correction: 'Prices were corrected.' }));
    expect(d.key).toBe('2026-12-03');
    expect(d.title).toBe('Headline 2026-12-03');
    expect(d.lead).toBe('Twenty stocks rose.');
    expect(d.factsMarkdown).toContain('> **Correction:** Prices were corrected.');
    expect(d.factsMarkdown).toContain('20 stocks rose, 15 fell and 5 were unchanged, out of 40 that traded');
    expect(d.factsMarkdown).toContain('KSh 400 million, 14% above its recent average');
    expect(d.factsMarkdown).toContain('| SCOM Ltd (SCOM) | KSh 28.50 | +3.20% |');
    expect(d.factsMarkdown).toContain('Read the full market report');
    expect(d.needsContext).toBe(false);
  });

  it('prices a dollar counter in dollars', () => {
    const d = dailyUpdateDraft(report('2026-12-03', { facts: facts('x', { gainers: [mover('ALP', 5, 0.95)] }) }));
    expect(d.factsMarkdown).toContain('US$ 0.95');
  });
});

describe('NSE news', () => {
  const a: ActionLite = { id: 'c1', ticker: 'COOP', kind: 'DIVIDEND', headline: 'Interim dividend of KSh 1.50 per share', amountKes: 1.5, announcedOn: '2026-11-20', booksCloseOn: '2026-11-25', paymentOn: '2026-12-04', sourceUrl: 'https://nse.co.ke/x' };

  it('states the announcement from the confirmed record, and links its source', () => {
    const d = nseNewsDraft(a, 'Co-operative Bank');
    expect(d.key).toBe('action:c1');
    expect(d.title).toBe('Co-operative Bank: Interim dividend of KSh 1.50 per share');
    expect(d.factsMarkdown).toContain('| Per share | KSh 1.50 |');
    expect(d.factsMarkdown).toContain('| Register closes | Wednesday, 25 November 2026 |');
    expect(d.fixedSources).toEqual([{ title: 'Co-operative Bank announcement', url: 'https://nse.co.ke/x' }]);
  });

  it('leaves out what the record does not have', () => {
    const d = nseNewsDraft({ ...a, amountKes: null, booksCloseOn: null, paymentOn: null, sourceUrl: null, kind: 'BONUS' }, 'Co-operative Bank');
    expect(d.factsMarkdown).not.toContain('Per share');
    expect(d.factsMarkdown).not.toContain('Why the dates matter');
    expect(d.fixedSources).toEqual([]);
  });
});

describe('IPO watch and education', () => {
  it('IPO Watch cannot be posted without sources and written text', () => {
    const d = ipoWatchDraft('2026-12-01');
    expect(d).toMatchObject({ category: 'IPO Watch', needsContext: true, minSources: 2, lead: null, key: '2026-W49' });
    expect(d.title).toContain('week of 30 Nov');
  });

  it('Investor Education is one topic from the list, keyed by its slug, from authoritative sites', () => {
    const d = educationDraft(EDUCATION_TOPICS[3]);
    expect(d.key).toBe('dividends-and-register-closing');
    expect(d.needsContext).toBe(true);
    expect(d.searches[0].includeDomains).toContain('cma.or.ke');
  });
});

describe('stock deep dive', () => {
  const closes = Array.from({ length: 40 }, (_, i) => ({ date: new Date(Date.parse('2026-10-01T00:00:00Z') + i * 86_400_000).toISOString().slice(0, 10), price: 20 + i * 0.25 }));

  it('works the figures out from the closes it holds, and says how much history that is', () => {
    const f = deepDiveFacts('SCOM', 'Safaricom', 'Telecommunications', closes, 'Largest telco.', [])!;
    expect(f.price).toBe(29.75);
    expect(f.sessions).toBe(40);
    expect(f.change1wPct).toBeCloseTo((29.75 / 28.5 - 1) * 100, 1);
    expect(f.sincePct).toBeCloseTo((29.75 / 20 - 1) * 100, 1);
    expect(f.high.price).toBe(29.75);
    expect(f.low.price).toBe(20);
  });

  it('declines to write about a stock with too little history', () => {
    expect(deepDiveFacts('NEW', 'New Co', null, closes.slice(0, 5), null, [])).toBeNull();
  });

  it('puts the numbers in a table and is honest about the period', () => {
    const f = deepDiveFacts('SCOM', 'Safaricom', 'Telecommunications', closes, 'Largest telco.', [{ headline: 'Final dividend', amountKes: 1.2, booksCloseOn: '2026-12-10', paymentOn: null }])!;
    const d = deepDiveDraft(f, '2026-12-03');
    expect(d.key).toBe('SCOM:2026-W49');
    expect(d.factsMarkdown).toContain('| Last close | KSh 29.75');
    expect(d.factsMarkdown).toContain('not the company\'s whole life');
    expect(d.factsMarkdown).toContain('## About the company');
    expect(d.factsMarkdown).toContain('KSh 1.20 per share');
    expect(d).toMatchObject({ needsContext: true, minSources: 1 });
  });

  it('picks the busiest company not covered lately, and falls back to the one covered longest ago', () => {
    const ranked = ['SCOM', 'EQTY', 'KCB'];
    expect(pickDeepDiveTicker(ranked, new Map(), '2026-12-03')).toBe('SCOM');
    expect(pickDeepDiveTicker(ranked, new Map([['SCOM', '2026-11-01']]), '2026-12-03')).toBe('EQTY');
    expect(pickDeepDiveTicker(ranked, new Map([['SCOM', '2026-01-01']]), '2026-12-03')).toBe('SCOM');
    expect(pickDeepDiveTicker(ranked, new Map([['SCOM', '2026-11-20'], ['EQTY', '2026-10-01'], ['KCB', '2026-11-25']]), '2026-12-03')).toBe('EQTY');
    expect(pickDeepDiveTicker([], new Map(), '2026-12-03')).toBeNull();
  });
});
