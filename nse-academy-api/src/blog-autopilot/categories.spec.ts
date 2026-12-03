import { BLOG_CATEGORIES, DEFAULT_CONFIG, EDUCATION_TOPICS, addDays, isoWeek, normalizeConfig, slugify, weekStart } from './categories';

describe('normalizeConfig', () => {
  it('gives every category a mode, publish by default', () => {
    const c = normalizeConfig(undefined);
    expect(Object.keys(c.categories)).toEqual([...BLOG_CATEGORIES]);
    expect(Object.values(c.categories).every((x) => x.mode === 'publish')).toBe(true);
    expect(c).toMatchObject({ enabled: true, emailCopy: true, dailyCap: 6 });
  });

  it('keeps valid settings and drops anything it does not know', () => {
    const c = normalizeConfig({ enabled: false, dailyCap: 3, emailCopy: false, categories: { 'IPO Watch': { mode: 'draft' }, 'Daily Update': { mode: 'sideways' }, 'Made Up': { mode: 'publish' } } });
    expect(c).toMatchObject({ enabled: false, dailyCap: 3, emailCopy: false });
    expect(c.categories['IPO Watch'].mode).toBe('draft');
    expect(c.categories['Daily Update'].mode).toBe('publish');
    expect('Made Up' in c.categories).toBe(false);
  });

  it('keeps the cap sensible', () => {
    expect(normalizeConfig({ dailyCap: 500 }).dailyCap).toBe(20);
    expect(normalizeConfig({ dailyCap: -4 }).dailyCap).toBe(0);
    expect(normalizeConfig({ dailyCap: 'lots' }).dailyCap).toBe(DEFAULT_CONFIG.dailyCap);
  });
});

describe('dates', () => {
  it('finds the Monday of a week', () => {
    expect(weekStart('2026-12-03')).toBe('2026-11-30'); // Thursday
    expect(weekStart('2026-11-30')).toBe('2026-11-30'); // Monday
    expect(weekStart('2026-12-06')).toBe('2026-11-30'); // Sunday belongs to the week before it
  });

  it('numbers ISO weeks, across a year end', () => {
    expect(isoWeek('2026-12-03')).toBe('2026-W49');
    expect(isoWeek('2027-01-01')).toBe('2026-W53');
    expect(isoWeek('2027-01-04')).toBe('2027-W01');
  });

  it('adds days', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2026-12-03', -5)).toBe('2026-11-28');
  });
});

describe('slugify and topics', () => {
  it('makes a url-safe slug', () => {
    expect(slugify('NSE weekly roundup: 30 Nov to 4 Dec 2026')).toBe('nse-weekly-roundup-30-nov-to-4-dec-2026');
    expect(slugify('Dividends & the register')).toBe('dividends-and-the-register');
  });

  it('has unique, well-formed education topics', () => {
    const slugs = EDUCATION_TOPICS.map((t) => t.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(EDUCATION_TOPICS.length).toBeGreaterThanOrEqual(25);
    expect(EDUCATION_TOPICS.every((t) => t.title.length > 10 && t.query.length > 10 && t.slug === slugify(t.slug))).toBe(true);
  });
});
