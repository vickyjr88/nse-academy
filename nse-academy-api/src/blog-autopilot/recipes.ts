import type { MarketFacts, MoverFact } from '../market-report/market-facts';
import type { DailyClose } from '../market-data/price-history';
import { currencyFor } from '../market-data/quote-status';
import { Draft, SearchSpec } from './article';
import { addDays, dayLabel, isoWeek, shortDay, weekStart, weekdayShort } from './categories';

/** The part of a published daily report a post needs. */
export interface ReportLite {
  sessionYmd: string;
  label: string;
  url: string;
  headline: string;
  summary: string;
  story: string[];
  lessons: { title: string; body: string }[];
  facts: MarketFacts;
  correction?: string | null;
}

/** Sites worth reading for Kenyan market news: the exchange, the regulators and the business press. */
export const NEWS_DOMAINS = [
  'nse.co.ke', 'cma.or.ke', 'centralbank.go.ke', 'treasury.go.ke', 'businessdailyafrica.com', 'nation.africa', 'theeastafrican.co.ke',
  'the-star.co.ke', 'capitalfm.co.ke', 'kenyanwallstreet.com', 'standardmedia.co.ke', 'kenyans.co.ke', 'africanfinancials.com', 'reuters.com', 'bloomberg.com',
];

/** Where to learn how markets work: the Kenyan authorities and reputable explainers. */
export const EDUCATION_DOMAINS = ['nse.co.ke', 'cma.or.ke', 'centralbank.go.ke', 'kra.go.ke', 'investor.gov', 'investopedia.com', 'fca.org.uk', 'sec.gov', 'worldbank.org', 'imf.org'];

// ---------------------------------------------------------------- formatting

/** "KSh 405.8 million": the way a turnover figure is said, never as a gain or a loss. */
export function kshWords(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e9) return `KSh ${+(n / 1e9).toFixed(2)} billion`;
  if (a >= 1e6) return `KSh ${+(n / 1e6).toFixed(1)} million`;
  return `KSh ${Math.round(n).toLocaleString('en-KE')}`;
}

const money = (ticker: string, n: number) => `${currencyFor(ticker) === 'USD' ? 'US$' : 'KSh'} ${n.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const signedPct = (n: number) => `${n > 0 ? '+' : n < 0 ? '-' : ''}${Math.abs(n).toFixed(2)}%`;

function moversTable(list: MoverFact[], withValue = false): string {
  if (list.length === 0) return '_None today._';
  const head = withValue ? '| Stock | Price | Change | Value traded |\n|---|---:|---:|---:|' : '| Stock | Price | Change |\n|---|---:|---:|';
  const rows = list.map((m) => `| ${m.name} (${m.ticker}) | ${money(m.ticker, m.price)} | ${signedPct(m.changePct)} |${withValue ? ` ${kshWords(m.valueKes)} |` : ''}`);
  return [head, ...rows].join('\n');
}

// -------------------------------------------------------------- Daily Update

export function dailyUpdateDraft(r: ReportLite): Draft {
  const f = r.facts;
  const b = f.breadth;
  const parts: string[] = [];
  if (r.correction) parts.push(`> **Correction:** ${r.correction}`);
  parts.push(
    `## Key numbers\n\n- **Breadth:** ${b.advancers} stocks rose, ${b.decliners} fell and ${b.unchanged} were unchanged, out of ${b.traded} that traded.\n- **Value traded:** ${kshWords(f.valueTradedKes)}${f.valueVsAvgNote ? `, ${f.valueVsAvgNote}` : ''}.`,
  );
  parts.push(`## Biggest gainers\n\n${moversTable(f.gainers)}`);
  parts.push(`## Biggest losers\n\n${moversTable(f.losers)}`);
  parts.push(`## Most active by value traded\n\n${moversTable(f.active, true)}`);
  if (r.story.length) parts.push(`## The day in brief\n\n${r.story.join('\n\n')}`);
  if (r.lessons.length) parts.push(`## What to take from it\n\n${r.lessons.map((l) => `**${l.title}.** ${l.body}`).join('\n\n')}`);
  parts.push(`[Read the full market report](${r.url})`);
  return {
    category: 'Daily Update',
    key: r.sessionYmd,
    title: r.headline,
    lead: r.summary,
    factsMarkdown: parts.join('\n\n'),
    fixedSources: [{ title: `NSE Academy market report, ${r.label}`, url: r.url }],
    searches: [{ query: `Nairobi Securities Exchange NSE Kenya stocks news ${f.shortLabel}`, topic: 'news', timeRange: 'day', maxResults: 5, includeDomains: NEWS_DOMAINS }],
    brief: `Write an "In the news" section of one to three short paragraphs about news in the sources that bears on the NSE, its listed companies or the Kenyan market on ${r.label}. Only include what a source clearly reports. If nothing is relevant, return no sections.`,
    needsContext: false,
    minSources: 0,
    tags: ['daily update', 'NSE', 'market report'],
  };
}

// ------------------------------------------------------------- Weekly Roundup

export interface Move {
  ticker: string;
  name: string;
  /** Close on the last session of the week against the last close before it. */
  changePct: number;
  price: number;
}

/**
 * Week-on-week change for the stocks that mattered: last close in the week against the last close before the week began.
 * A stock with no close before the week has no honest base and is left out.
 */
export function weeklyMoves(closes: Map<string, DailyClose[]>, names: Map<string, string>, start: string, end: string): { gainers: Move[]; losers: Move[] } {
  const moves: Move[] = [];
  for (const [ticker, series] of closes) {
    const inWeek = series.filter((c) => c.date >= start && c.date <= end);
    const before = series.filter((c) => c.date < start);
    if (inWeek.length === 0 || before.length === 0) continue;
    const last = inWeek[inWeek.length - 1];
    const base = before[before.length - 1];
    if (!(base.price > 0) || !(last.price > 0)) continue;
    moves.push({ ticker, name: names.get(ticker) ?? ticker, changePct: Math.round((last.price / base.price - 1) * 10_000) / 100, price: last.price });
  }
  return {
    gainers: moves.filter((m) => m.changePct > 0).sort((a, b) => b.changePct - a.changePct).slice(0, 5),
    losers: moves.filter((m) => m.changePct < 0).sort((a, b) => a.changePct - b.changePct).slice(0, 5),
  };
}

export interface WeekFacts {
  start: string;
  end: string;
  sessions: ReportLite[];
  /** Total value traded in the week before, when its sessions are known. */
  previousValueKes: number | null;
  moves: { gainers: Move[]; losers: Move[] };
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

function moveTable(list: Move[]): string {
  if (list.length === 0) return '_None._';
  return ['| Stock | Close | Change over the week |', '|---|---:|---:|', ...list.map((m) => `| ${m.name} (${m.ticker}) | ${money(m.ticker, m.price)} | ${signedPct(m.changePct)} |`)].join('\n');
}

export function weeklyRoundupDraft(w: WeekFacts): Draft {
  const total = sum(w.sessions.map((s) => s.facts.valueTradedKes));
  const adv = sum(w.sessions.map((s) => s.facts.breadth.advancers));
  const dec = sum(w.sessions.map((s) => s.facts.breadth.decliners));
  const days = w.sessions.length;
  const vs = w.previousValueKes && w.previousValueKes > 0 ? Math.round((total / w.previousValueKes - 1) * 100) : null;
  const week = `${shortDay(w.start)} to ${shortDay(w.end)} ${w.end.slice(0, 4)}`;
  const lead = `The NSE traded on ${days} days in the week of ${week}. Across those sessions ${adv} stock rises were recorded against ${dec} falls, and ${kshWords(total)} changed hands${vs === null ? '' : `, ${Math.abs(vs)}% ${vs >= 0 ? 'more' : 'less'} than the week before`}.`;
  const table = ['| Day | Rose | Fell | Value traded | Headline |', '|---|---:|---:|---:|---|', ...w.sessions.map((s) => `| ${weekdayShort(s.sessionYmd)} ${shortDay(s.sessionYmd)} | ${s.facts.breadth.advancers} | ${s.facts.breadth.decliners} | ${kshWords(s.facts.valueTradedKes)} | [${s.headline}](${s.url}) |`)].join('\n');
  const md = [`## Day by day\n\n${table}`, `## Biggest gainers of the week\n\n${moveTable(w.moves.gainers)}`, `## Biggest losers of the week\n\n${moveTable(w.moves.losers)}`, '_Weekly changes compare each stock\'s last close of the week with its last close before the week began. Stocks that traded rarely can swing sharply on small volumes._'].join('\n\n');
  return {
    category: 'Weekly Roundup',
    key: isoWeek(w.end),
    title: `NSE weekly roundup: ${week}`,
    lead,
    factsMarkdown: md,
    fixedSources: w.sessions.map((s) => ({ title: `NSE Academy market report, ${s.label}`, url: s.url })),
    searches: [{ query: `Nairobi Securities Exchange NSE weekly review Kenya stocks week ${shortDay(w.start)} ${w.end.slice(0, 4)}`, topic: 'news', timeRange: 'week', maxResults: 6, includeDomains: NEWS_DOMAINS }],
    brief: `Write a section called "The week in the news" of two to four short paragraphs on what the sources report about the NSE, its listed companies or the Kenyan economy during the week of ${week}. Only include what a source clearly reports. If nothing is relevant, return no sections.`,
    needsContext: false,
    minSources: 0,
    tags: ['weekly roundup', 'NSE', 'week in review'],
  };
}

// ------------------------------------------------------------ Market Analysis

export interface WeekSummary {
  id: string;
  start: string;
  sessions: number;
  avgAdvancers: number;
  avgDecliners: number;
  valueKes: number;
}

/** Roll the daily reports up into the ISO weeks they belong to, oldest first. */
export function weekSummaries(reports: ReportLite[]): WeekSummary[] {
  const byWeek = new Map<string, ReportLite[]>();
  for (const r of reports) byWeek.set(isoWeek(r.sessionYmd), [...(byWeek.get(isoWeek(r.sessionYmd)) ?? []), r]);
  return [...byWeek.entries()]
    .map(([id, rs]) => ({
      id,
      start: weekStart(rs[0].sessionYmd),
      sessions: rs.length,
      avgAdvancers: Math.round((sum(rs.map((r) => r.facts.breadth.advancers)) / rs.length) * 10) / 10,
      avgDecliners: Math.round((sum(rs.map((r) => r.facts.breadth.decliners)) / rs.length) * 10) / 10,
      valueKes: sum(rs.map((r) => r.facts.valueTradedKes)),
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

/** Each sector's average daily move across a set of sessions: the mean of its daily changes, named as such. */
export function sectorAverages(reports: ReportLite[]): { sector: string; avgDailyPct: number; days: number }[] {
  const acc = new Map<string, number[]>();
  for (const r of reports) for (const s of r.facts.sectors ?? []) acc.set(s.sector, [...(acc.get(s.sector) ?? []), s.changePct]);
  return [...acc.entries()]
    .map(([sector, xs]) => ({ sector, avgDailyPct: Math.round((sum(xs) / xs.length) * 100) / 100, days: xs.length }))
    .sort((a, b) => b.avgDailyPct - a.avgDailyPct);
}

export function marketAnalysisDraft(weeks: WeekSummary[], latestWeekReports: ReportLite[], endYmd: string): Draft {
  const latest = weeks[weeks.length - 1];
  const prior = weeks.slice(0, -1).filter((w) => w.sessions >= 3);
  const priorAvg = prior.length ? sum(prior.map((w) => w.valueKes)) / prior.length : null;
  const vs = priorAvg && priorAvg > 0 ? Math.round((latest.valueKes / priorAvg - 1) * 100) : null;
  const sectors = sectorAverages(latestWeekReports);
  const lead = `This week the NSE averaged ${latest.avgAdvancers} rising and ${latest.avgDecliners} falling stocks a session, with ${kshWords(latest.valueKes)} traded${vs === null ? '' : `, ${Math.abs(vs)}% ${vs >= 0 ? 'above' : 'below'} the average of the previous ${prior.length} weeks`}.`;
  const trend = ['| Week | Sessions | Avg. rising | Avg. falling | Value traded |', '|---|---:|---:|---:|---:|', ...weeks.map((w) => `| ${w.id} (from ${shortDay(w.start)}) | ${w.sessions} | ${w.avgAdvancers} | ${w.avgDecliners} | ${kshWords(w.valueKes)} |`)].join('\n');
  const sectorTable = sectors.length
    ? ['| Sector | Average daily move | Sessions |', '|---|---:|---:|', ...[...sectors.slice(0, 3), ...sectors.slice(-3).filter((s) => !sectors.slice(0, 3).includes(s))].map((s) => `| ${s.sector} | ${signedPct(s.avgDailyPct)} | ${s.days} |`)].join('\n')
    : '_No sector figures were recorded this week._';
  const md = [`## The last ${weeks.length} weeks\n\n${trend}`, `## Sectors this week\n\nEach figure is the average of a sector's daily moves across the week's sessions, not a weekly return.\n\n${sectorTable}`].join('\n\n');
  return {
    category: 'Market Analysis',
    key: isoWeek(endYmd),
    title: `NSE market analysis: breadth, turnover and sectors, week ending ${shortDay(endYmd)}`,
    lead,
    factsMarkdown: md,
    fixedSources: latestWeekReports.slice(-5).map((s) => ({ title: `NSE Academy market report, ${s.label}`, url: s.url })),
    searches: [
      { query: `Kenya economy interest rates shilling inflation Nairobi Securities Exchange outlook ${endYmd.slice(0, 4)}`, topic: 'news', timeRange: 'week', maxResults: 6, includeDomains: NEWS_DOMAINS },
    ],
    brief: `Write a section called "What was shaping the market" of two to four short paragraphs on developments in the sources (interest rates, the shilling, inflation, regulation, results, tax) that bear on NSE-listed companies this week. Only include what a source clearly reports. If nothing is relevant, return no sections.`,
    needsContext: false,
    minSources: 0,
    tags: ['market analysis', 'breadth', 'turnover', 'sectors'],
  };
}

// ------------------------------------------------------------------ NSE News

export interface ActionLite {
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

const KIND: Record<string, string> = { DIVIDEND: 'Dividend', BONUS: 'Bonus issue', RIGHTS: 'Rights issue', SPLIT: 'Share split', OTHER: 'Announcement' };

export function nseNewsDraft(a: ActionLite, name: string): Draft {
  const rows = [
    ['Company', `${name} (${a.ticker})`],
    ['What', KIND[a.kind] ?? 'Announcement'],
    ...(a.amountKes != null ? [['Per share', `KSh ${a.amountKes.toFixed(2)}`]] : []),
    ...(a.announcedOn ? [['Announced', dayLabel(a.announcedOn)]] : []),
    ...(a.booksCloseOn ? [['Register closes', dayLabel(a.booksCloseOn)]] : []),
    ...(a.paymentOn ? [['Paid', dayLabel(a.paymentOn)]] : []),
  ];
  const table = ['| | |', '|---|---|', ...rows.map(([k, v]) => `| ${k} | ${v} |`)].join('\n');
  const explainer = a.booksCloseOn
    ? 'The register closing date is the day the company fixes the list of shareholders who will be paid. To qualify you need to own the shares by then, and trades on the NSE take three trading days to settle, so check the company\'s own announcement for the last day to buy.'
    : '';
  return {
    category: 'NSE News',
    key: `action:${a.id}`,
    title: `${name}: ${a.headline}`,
    lead: `${name} (${a.ticker}) has announced: ${a.headline.replace(/\.$/, '')}.`,
    factsMarkdown: [`## The announcement\n\n${table}`, explainer ? `## Why the dates matter\n\n${explainer}` : ''].filter(Boolean).join('\n\n'),
    fixedSources: a.sourceUrl ? [{ title: `${name} announcement`, url: a.sourceUrl }] : [],
    searches: [{ query: `${name} ${a.ticker} ${KIND[a.kind] ?? 'announcement'} Nairobi Securities Exchange`, topic: 'news', timeRange: 'month', maxResults: 5, includeDomains: NEWS_DOMAINS }],
    brief: `Write a section called "Background" of one to three short paragraphs giving context from the sources about this announcement or ${name}'s recent results or news. Only include what a source clearly reports about ${name}. If nothing is relevant, return no sections.`,
    needsContext: false,
    minSources: 0,
    tags: ['NSE news', a.ticker, KIND[a.kind]?.toLowerCase() ?? 'announcement'],
  };
}

// ------------------------------------------------------------------ IPO Watch

/** The searches behind IPO Watch. A post is written only if they find at least two recent, distinct sources. */
export const IPO_SEARCHES: SearchSpec[] = [
  { query: 'Kenya IPO Nairobi Securities Exchange offer opens subscription closes', topic: 'news', timeRange: 'month', maxResults: 6, includeDomains: NEWS_DOMAINS },
  { query: 'NSE new listing initial public offering Kenya prospectus CMA approval', topic: 'news', timeRange: 'month', maxResults: 6, includeDomains: NEWS_DOMAINS },
];

export function ipoWatchDraft(endYmd: string): Draft {
  return {
    category: 'IPO Watch',
    key: isoWeek(endYmd),
    title: `IPO Watch: new offers and listings on the NSE, week of ${shortDay(weekStart(endYmd))}`,
    lead: null,
    factsMarkdown: '',
    fixedSources: [],
    searches: IPO_SEARCHES,
    brief: `Summarise, as sections with headings, the initial public offers, listings and share offers in Kenya that the sources report on in the past month: who is raising money, how much and at what price if stated, when the offer opens and closes, and which regulator approvals are mentioned. Give each offer its own section. Include only what a source clearly reports. If no source reports a current or upcoming offer, return no sections.`,
    needsContext: true,
    minSources: 2,
    tags: ['IPO', 'new listings', 'NSE'],
  };
}

/** Sources older than this have no place in a "what is open now" post. */
export const IPO_MAX_AGE_DAYS = 45;

// ------------------------------------------------------------- Stock Deep Dive

export interface DeepDiveFacts {
  ticker: string;
  name: string;
  sector: string | null;
  asOf: string;
  price: number;
  change1wPct: number | null;
  change1mPct: number | null;
  /** Records held: the first close we hold and how many sessions that is. */
  firstDate: string;
  sessions: number;
  sincePct: number;
  high: { price: number; date: string };
  low: { price: number; date: string };
  description: string | null;
  actions: { headline: string; amountKes: number | null; booksCloseOn: string | null; paymentOn: string | null }[];
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** The facts of a deep dive from a ticker's daily closes, oldest first. Null when there is too little history to say anything. */
export function deepDiveFacts(
  ticker: string,
  name: string,
  sector: string | null,
  closes: DailyClose[],
  description: string | null,
  actions: DeepDiveFacts['actions'],
): DeepDiveFacts | null {
  if (closes.length < 10) return null;
  const last = closes[closes.length - 1];
  const first = closes[0];
  const at = (back: number) => (closes.length > back ? closes[closes.length - 1 - back] : null);
  const pct = (base: DailyClose | null) => (base && base.price > 0 ? r2((last.price / base.price - 1) * 100) : null);
  const high = closes.reduce((a, c) => (c.price > a.price ? c : a), closes[0]);
  const low = closes.reduce((a, c) => (c.price < a.price ? c : a), closes[0]);
  return {
    ticker, name, sector, asOf: last.date, price: last.price, change1wPct: pct(at(5)), change1mPct: pct(at(21)),
    firstDate: first.date, sessions: closes.length, sincePct: pct(first) ?? 0,
    high: { price: high.price, date: high.date }, low: { price: low.price, date: low.date }, description, actions,
  };
}

/**
 * Which company to write about next: the busiest ones first, never the same one twice within `cooldownDays`, and when all
 * have been covered recently, the one covered longest ago. `ranked` is busiest first.
 */
export function pickDeepDiveTicker(ranked: string[], lastCovered: Map<string, string>, today: string, cooldownDays = 120): string | null {
  const cutoff = addDays(today, -cooldownDays);
  const fresh = ranked.find((t) => !lastCovered.has(t) || (lastCovered.get(t) as string) < cutoff);
  if (fresh) return fresh;
  return [...ranked].sort((a, b) => (lastCovered.get(a) ?? '').localeCompare(lastCovered.get(b) ?? ''))[0] ?? null;
}

export function deepDiveDraft(f: DeepDiveFacts, endYmd: string): Draft {
  const u = currencyFor(f.ticker) === 'USD' ? 'US$' : 'KSh';
  const rows = [
    ['Last close', `${u} ${f.price.toFixed(2)} on ${dayLabel(f.asOf)}`],
    ...(f.change1wPct != null ? [['Over the last 5 sessions', signedPct(f.change1wPct)]] : []),
    ...(f.change1mPct != null ? [['Over the last 21 sessions', signedPct(f.change1mPct)]] : []),
    [`Since ${shortDay(f.firstDate)} (${f.sessions} sessions held)`, signedPct(f.sincePct)],
    ['Highest close in that period', `${u} ${f.high.price.toFixed(2)} on ${shortDay(f.high.date)}`],
    ['Lowest close in that period', `${u} ${f.low.price.toFixed(2)} on ${shortDay(f.low.date)}`],
    ...(f.sector ? [['Sector', f.sector]] : []),
  ];
  const stats = ['| | |', '|---|---|', ...rows.map(([k, v]) => `| ${k} | ${v} |`)].join('\n');
  const parts = [`## The numbers\n\n${stats}\n\n_The price history covers the sessions NSE Academy holds, which begin on ${dayLabel(f.firstDate)}, not the company's whole life._`];
  if (f.description) parts.push(`## About the company\n\n${f.description}`);
  if (f.actions.length) {
    parts.push(`## Dividends and announcements\n\n${f.actions.map((a) => `- ${a.headline}${a.amountKes != null ? ` (KSh ${a.amountKes.toFixed(2)} per share)` : ''}${a.booksCloseOn ? `, register closes ${dayLabel(a.booksCloseOn)}` : ''}${a.paymentOn ? `, paid ${dayLabel(a.paymentOn)}` : ''}`).join('\n')}`);
  }
  return {
    category: 'Stock Deep Dive',
    key: `${f.ticker}:${isoWeek(endYmd)}`,
    title: `${f.name} (${f.ticker}): a closer look`,
    lead: `${f.name} (${f.ticker}) last closed at ${u} ${f.price.toFixed(2)}${f.change1mPct != null ? `, ${signedPct(f.change1mPct)} over the last 21 sessions` : ''}. Here is what NSE Academy's price records, the company's own announcements and recent reporting show.`,
    factsMarkdown: parts.join('\n\n'),
    fixedSources: [{ title: `${f.name} on NSE Academy`, url: `https://nseacademy.co.ke/companies/${f.ticker}` }],
    searches: [{ query: `${f.name} ${f.ticker} Nairobi Securities Exchange results earnings dividend news`, topic: 'news', timeRange: 'year', maxResults: 6, includeDomains: NEWS_DOMAINS }],
    brief: `Write sections with headings on ${f.name}'s recent business and results as the sources report them (for example "Recent results", "In the news"). Only include what a source clearly reports about ${f.name}. Do not repeat the price figures in the facts. If the sources say nothing about this company, return no sections.`,
    needsContext: true,
    minSources: 1,
    tags: ['stock deep dive', f.ticker, f.sector ?? 'NSE'],
  };
}

// ----------------------------------------------------------- Investor Education

export function educationDraft(topic: { slug: string; title: string; query: string }): Draft {
  return {
    category: 'Investor Education',
    key: topic.slug,
    title: topic.title,
    lead: null,
    factsMarkdown: '',
    fixedSources: [],
    searches: [{ query: topic.query, topic: 'general', maxResults: 6, includeDomains: EDUCATION_DOMAINS }],
    brief: `Explain "${topic.title}" for a new Kenyan investor, as three to five sections with plain headings, each of one to three short paragraphs. Use only what the sources say. Where a source describes Kenyan rules, say which body published them. Include a final section called "Things to check" with practical checks from the sources.`,
    needsContext: true,
    minSources: 2,
    tags: ['investor education', 'learn', 'beginner'],
  };
}
