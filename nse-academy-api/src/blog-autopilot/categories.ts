/** The blog's seven categories, exactly as the CMS enumeration spells them. */
export const BLOG_CATEGORIES = ['NSE News', 'Weekly Roundup', 'Daily Update', 'Market Analysis', 'Stock Deep Dive', 'IPO Watch', 'Investor Education'] as const;
export type BlogCategory = (typeof BLOG_CATEGORIES)[number];

export type Mode = 'off' | 'draft' | 'publish';

export interface AutopilotConfig {
  /** The kill switch: false stops every category. */
  enabled: boolean;
  /** At most this many posts (published or drafted) in one Nairobi day. */
  dailyCap: number;
  /** Email each post to the admin address as it goes out, so it can be checked. */
  emailCopy: boolean;
  categories: Record<BlogCategory, { mode: Mode }>;
}

export const DEFAULT_CONFIG: AutopilotConfig = {
  enabled: true,
  dailyCap: 6,
  emailCopy: true,
  categories: Object.fromEntries(BLOG_CATEGORIES.map((c) => [c, { mode: 'publish' as Mode }])) as AutopilotConfig['categories'],
};

const MODES: Mode[] = ['off', 'draft', 'publish'];

/** The only parser of a stored or submitted config: an unknown category or mode can never get through. */
export function normalizeConfig(raw: unknown): AutopilotConfig {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>;
  const cats = (r.categories && typeof r.categories === 'object' ? r.categories : {}) as Record<string, any>;
  const cap = Number(r.dailyCap);
  return {
    enabled: typeof r.enabled === 'boolean' ? r.enabled : DEFAULT_CONFIG.enabled,
    dailyCap: Number.isFinite(cap) ? Math.min(Math.max(Math.floor(cap), 0), 20) : DEFAULT_CONFIG.dailyCap,
    emailCopy: typeof r.emailCopy === 'boolean' ? r.emailCopy : DEFAULT_CONFIG.emailCopy,
    categories: Object.fromEntries(BLOG_CATEGORIES.map((c) => [c, { mode: MODES.includes(cats[c]?.mode) ? (cats[c].mode as Mode) : DEFAULT_CONFIG.categories[c].mode }])) as AutopilotConfig['categories'],
  };
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '');
}

/** Monday of the week a Nairobi date (YYYY-MM-DD) falls in. */
export function weekStart(ymd: string): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  const back = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - back * 86_400_000).toISOString().slice(0, 10);
}

/** "2026-W49": the ISO week a date falls in, used as the once-only key of a weekly post. */
export function isoWeek(ymd: string): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  const thursday = new Date(d.getTime() + (3 - ((d.getUTCDay() + 6) % 7)) * 86_400_000);
  const yearStart = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((thursday.getTime() - yearStart) / 86_400_000 + 1) / 7);
  return `${thursday.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export function addDays(ymd: string, n: number): string {
  return new Date(new Date(`${ymd}T00:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);
}

export function dayLabel(ymd: string): string {
  return new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** "Mon": the weekday of a date. */
export function weekdayShort(ymd: string): string {
  return new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
}

export function shortDay(ymd: string): string {
  return new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/** Evergreen topics for the Investor Education post, one a week in this order. Each is a question a new investor asks. */
export const EDUCATION_TOPICS: { slug: string; title: string; query: string }[] = [
  { slug: 'what-is-the-nse', title: 'What the Nairobi Securities Exchange is and how it works', query: 'Nairobi Securities Exchange how it works trading hours settlement' },
  { slug: 'how-to-open-a-cds-account', title: 'How to open a CDS account and start buying NSE shares', query: 'how to open CDS account Kenya buy shares NSE stockbroker' },
  { slug: 'settlement-t-plus-3', title: 'How a trade settles on the NSE and why it takes three days', query: 'NSE trade settlement T+3 Kenya how shares are delivered' },
  { slug: 'dividends-and-register-closing', title: 'Dividends, the register closing date and when you get paid', query: 'NSE dividend books closure date register closing payment Kenya explained' },
  { slug: 'price-to-earnings-ratio', title: 'What a price-to-earnings ratio tells you, and what it does not', query: 'price to earnings ratio explained for beginners investing' },
  { slug: 'dividend-yield', title: 'How dividend yield is worked out and why a high one can mislead', query: 'dividend yield explained for beginners how calculated' },
  { slug: 'market-capitalisation', title: 'Market capitalisation: what it means for a listed company', query: 'market capitalisation explained listed company share price shares in issue' },
  { slug: 'brokerage-fees-and-levies', title: 'The costs of trading on the NSE: brokerage, levies and taxes', query: 'NSE trading costs brokerage commission levies CMA investor compensation fund Kenya' },
  { slug: 'withholding-tax-on-dividends', title: 'Tax on dividends in Kenya: what is withheld before you are paid', query: 'Kenya withholding tax dividends resident individual rate' },
  { slug: 'diversification', title: 'Diversification: why not putting everything in one share matters', query: 'diversification investing explained portfolio risk' },
  { slug: 'unit-trusts-vs-shares', title: 'Unit trusts and shares compared', query: 'Kenya unit trusts versus buying shares differences CMA' },
  { slug: 'reits-in-kenya', title: 'Real estate investment trusts (REITs) on the NSE', query: 'Kenya REIT I-REIT D-REIT NSE explained how they work' },
  { slug: 'etfs-on-the-nse', title: 'Exchange traded funds on the NSE', query: 'NSE exchange traded fund ETF Kenya how it works' },
  { slug: 'bonds-vs-shares', title: 'Government bonds and shares: how they differ', query: 'Kenya treasury bonds NSE bond market versus shares investors' },
  { slug: 'rights-issues-and-bonus-shares', title: 'Rights issues and bonus shares explained', query: 'rights issue bonus issue explained shareholders what happens' },
  { slug: 'limit-orders-and-price-limits', title: 'Orders and the daily price limit on the NSE', query: 'NSE daily price limit 10% market order limit order Kenya' },
  { slug: 'reading-annual-results', title: 'How to read a listed company\'s results', query: 'how to read company annual results revenue profit earnings per share beginners' },
  { slug: 'dollar-cost-averaging', title: 'Dollar-cost averaging: investing a little each month', query: 'dollar cost averaging explained beginners investing regular' },
  { slug: 'inflation-and-your-savings', title: 'Inflation and what it does to savings and investments', query: 'inflation effect on savings investments real return explained Kenya' },
  { slug: 'central-bank-rate-and-shares', title: 'How interest rates can affect share prices', query: 'central bank rate interest rates effect on stock market explained Kenya CBK' },
  { slug: 'investor-compensation-fund', title: 'Investor protection in Kenya: the compensation fund and the CMA', query: 'Kenya Capital Markets Authority investor protection compensation fund licensed stockbrokers' },
  { slug: 'avoiding-investment-scams', title: 'How to spot an investment scam in Kenya', query: 'Kenya CMA warning investment scams unlicensed how to check licensed' },
  { slug: 'blue-chips-and-small-caps', title: 'Blue chips and small caps: what the labels mean', query: 'blue chip stocks small cap stocks explained difference liquidity risk' },
  { slug: 'liquidity', title: 'Liquidity: why some NSE shares are hard to sell', query: 'stock liquidity explained thinly traded shares NSE Kenya' },
  { slug: 'building-a-first-portfolio', title: 'Thinking about a first portfolio: goals, time and risk', query: 'beginner investor portfolio goals time horizon risk tolerance explained' },
  { slug: 'reading-a-stock-quote', title: 'How to read a stock quote: price, change, volume and value traded', query: 'how to read a stock quote price change volume explained beginners' },
  { slug: 'circuit-breakers-and-suspensions', title: 'Why a share is suspended from trading', query: 'NSE suspension of trading shares reasons Kenya listed company suspended' },
  { slug: 'ipo-explained', title: 'How an IPO works and what to check before you apply', query: 'initial public offering explained how to apply Kenya NSE prospectus' },
  { slug: 'record-keeping-and-statements', title: 'Reading your CDS statement', query: 'CDSC statement of account Kenya how to read holdings balance' },
];
