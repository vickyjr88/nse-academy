// The rules behind the blog editor, kept free of React so they can be tested on their own.

/** Must match the "category" enumeration in api/article/content-types/article/schema.json (a test checks this). */
export const CATEGORIES = ['NSE News', 'Weekly Roundup', 'Daily Update', 'Market Analysis', 'Stock Deep Dive', 'IPO Watch', 'Investor Education', 'Forex', 'Crypto', 'Derivatives'] as const;

export const SITE = 'https://nseacademy.co.ke';

export interface MediaFile {
  id: number;
  documentId?: string;
  name: string;
  url: string;
  mime: string;
  ext?: string;
  size: number; // kilobytes
  width: number | null;
  height: number | null;
  alternativeText: string | null;
  caption: string | null;
  createdAt: string;
  formats?: Record<string, { url: string }> | null;
}

export interface Draft {
  title: string;
  slug: string;
  excerpt: string;
  body: string;
  category: string;
  author_name: string;
  read_time_minutes: number | null; // null = worked out from the text
  tags: string;
  investor_types: string;
  is_premium: boolean;
  cover_image: MediaFile | null;
  og_image_url: string;
  scheduled_publish_at: string | null; // ISO time
  is_sponsored: boolean;
  sponsor_name: string;
  sponsor_logo_url: string;
  sponsor_url: string;
  sponsor_cta: string;
}

export const EMPTY_DRAFT: Draft = {
  title: '',
  slug: '',
  excerpt: '',
  body: '',
  category: 'Investor Education',
  author_name: 'NSE Academy',
  read_time_minutes: null,
  tags: '',
  investor_types: '',
  is_premium: false,
  cover_image: null,
  og_image_url: '',
  scheduled_publish_at: null,
  is_sponsored: false,
  sponsor_name: '',
  sponsor_logo_url: '',
  sponsor_url: '',
  sponsor_cta: '',
};

/** A stored article as the form holds it. */
export function fromApi(a: any): Draft {
  const text = (v: unknown) => (typeof v === 'string' ? v : '');
  return {
    title: text(a.title),
    slug: text(a.slug),
    excerpt: text(a.excerpt),
    body: text(a.body),
    category: a.category || EMPTY_DRAFT.category,
    author_name: text(a.author_name),
    read_time_minutes: a.read_time_minutes ?? null,
    tags: text(a.tags),
    investor_types: text(a.investor_types),
    is_premium: Boolean(a.is_premium),
    cover_image: a.cover_image ?? null,
    og_image_url: text(a.og_image_url),
    scheduled_publish_at: a.scheduled_publish_at ?? null,
    is_sponsored: Boolean(a.is_sponsored),
    sponsor_name: text(a.sponsor_name),
    sponsor_logo_url: text(a.sponsor_logo_url),
    sponsor_url: text(a.sponsor_url),
    sponsor_cta: text(a.sponsor_cta),
  };
}

/** What is sent to the CMS. Empty text goes as null so that a cleared field really is cleared. */
export function toApi(d: Draft) {
  const orNull = (s: string) => (s.trim() === '' ? null : s.trim());
  return {
    title: d.title.trim(),
    slug: d.slug.trim(),
    excerpt: orNull(d.excerpt),
    body: d.body,
    category: d.category,
    author_name: orNull(d.author_name) ?? 'NSE Academy',
    read_time_minutes: d.read_time_minutes ?? readTime(d.body),
    tags: orNull(d.tags),
    investor_types: orNull(d.investor_types),
    is_premium: d.is_premium,
    cover_image: d.cover_image?.id ?? null,
    og_image_url: orNull(d.og_image_url),
    scheduled_publish_at: d.scheduled_publish_at,
    is_sponsored: d.is_sponsored,
    sponsor_name: orNull(d.sponsor_name),
    sponsor_logo_url: orNull(d.sponsor_logo_url),
    sponsor_url: orNull(d.sponsor_url),
    sponsor_cta: orNull(d.sponsor_cta),
  };
}

export const slugify = (title: string) =>
  title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90)
    .replace(/-+$/g, '');

export const wordCount = (body: string) => body.split(/\s+/).filter(Boolean).length;
export const readTime = (body: string) => Math.max(2, Math.ceil(wordCount(body) / 200));

// ---------------------------------------------------------------------------
// Time. The editor always shows Nairobi time (UTC+3, no daylight saving), wherever the editor's computer is.
// ---------------------------------------------------------------------------

const NAIROBI = 3 * 60 * 60 * 1000;

/** "2026-12-14T12:00" as typed (Nairobi) to an ISO time, or null if it is not a time. */
export function nairobiToIso(input: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input)) return null;
  const t = Date.parse(`${input}:00+03:00`);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

export const isoToNairobiInput = (iso: string | null) => (iso ? new Date(Date.parse(iso) + NAIROBI).toISOString().slice(0, 16) : '');

export const nairobiLabel = (iso: string) =>
  `${new Date(iso).toLocaleString('en-GB', { timeZone: 'Africa/Nairobi', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })} Nairobi time`;

// ---------------------------------------------------------------------------
// Markdown
// ---------------------------------------------------------------------------

const FAQ_HEADING = /^##\s+Frequently asked questions\s*$/im;

/** The same reading of the FAQ section as the website uses (web/src/lib/faq-section.ts). */
export function faqQuestions(body: string): string[] {
  const section = body.split(FAQ_HEADING)[1]?.split(/^##\s+(?!#)/m)[0];
  if (!section) return [];
  return section
    .split(/^###\s+/m)
    .slice(1)
    .filter((block) => block.split('\n').slice(1).join(' ').trim() !== '' && block.split('\n')[0].trim() !== '')
    .map((block) => block.split('\n')[0].trim());
}

const SOURCES_HEADING = /^##\s+Sources\s*$/im;

/** Adds a question to the FAQ section, creating the section (above "Sources", if there is one) when it is missing. */
export function addFaq(body: string, question = 'Your question?', answer = 'A short, direct answer.'): string {
  const block = `### ${question}\n\n${answer}\n`;
  const heading = FAQ_HEADING.exec(body);
  if (heading) {
    const from = heading.index + heading[0].length;
    const next = /^##\s+(?!#)/m.exec(body.slice(from));
    const end = next ? from + next.index : body.length;
    return `${body.slice(0, end).trimEnd()}\n\n${block}${next ? `\n${body.slice(end)}` : ''}`;
  }
  const section = `## Frequently asked questions\n\n${block}`;
  const sources = SOURCES_HEADING.exec(body);
  if (sources) return `${body.slice(0, sources.index).trimEnd()}\n\n${section}\n${body.slice(sources.index)}`;
  return `${body.trimEnd()}${body.trim() ? '\n\n' : ''}${section}`;
}

export const SNIPPETS = {
  shortAnswer: '**Short answer:** say it in two or three sentences.',
  question: '## A question the reader would ask?\n\nAnswer it in the first sentence.',
  table: '| Item | What it means |\n|---|---|\n| First | |\n| Second | |',
  sources: '## Sources\n\n- [Name of the source](https://)',
  note: `*Checked on DATE. Education only, not investment advice.*`,
};

export const TEMPLATE = (today: string) =>
  [SNIPPETS.shortAnswer, SNIPPETS.question, '## Frequently asked questions\n\n### Your question?\n\nA short, direct answer.', SNIPPETS.sources, SNIPPETS.note.replace('DATE', today)].join('\n\n') + '\n';

/** Slugs of the site articles a body links to, whether written as /blog/x or as the full address. */
export function internalLinks(body: string): string[] {
  const found = [...body.matchAll(/\]\((?:https?:\/\/(?:www\.)?nseacademy\.co\.ke)?\/blog\/([A-Za-z0-9_-]+)[^)]*\)/g)].map((m) => m[1]);
  return [...new Set(found)];
}

// ---------------------------------------------------------------------------
// Importing a .md file with front matter (the format of scripts/content)
// ---------------------------------------------------------------------------

export function parseImport(source: string): Partial<Draft> {
  const text = source.replace(/^﻿/, '').replace(/\r\n/g, '\n');
  const match = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) {
    const heading = text.match(/^#\s+(.+)\n/);
    return heading ? { title: heading[1].trim(), body: text.slice(heading[0].length).trim() } : { body: text.trim() };
  }
  const meta: Record<string, string> = {};
  for (const line of match[1].split('\n')) {
    const colon = line.indexOf(':');
    if (colon > 0) meta[line.slice(0, colon).trim()] = line.slice(colon + 1).trim();
  }
  const out: Partial<Draft> = { body: match[2].trim() };
  if (meta.title) out.title = meta.title;
  if (meta.slug) out.slug = meta.slug;
  if (meta.excerpt) out.excerpt = meta.excerpt;
  if (meta.tags) out.tags = meta.tags;
  const category = CATEGORIES.find((c) => c.toLowerCase() === meta.category?.toLowerCase());
  if (category) out.category = category;
  const at = meta.publish && meta.publish !== 'now' ? Date.parse(meta.publish) : NaN;
  if (!Number.isNaN(at)) out.scheduled_publish_at = new Date(at).toISOString();
  return out;
}

// ---------------------------------------------------------------------------
// Checks shown beside the editor
// ---------------------------------------------------------------------------

export interface Check {
  level: 'ok' | 'warn' | 'block';
  text: string;
}

/** When each linked article is live: 0 = already, a time = scheduled, null = a draft with no time, missing = unknown slug. */
export type LinkTargets = Record<string, number | null | undefined>;

export function checks(d: Draft, targets: LinkTargets | null, now = Date.now()): Check[] {
  const out: Check[] = [];
  const add = (level: Check['level'], text: string) => out.push({ level, text });

  if (!d.title.trim()) add('block', 'Add a title.');
  else if (d.title.trim().length > 70) add('warn', `The title is ${d.title.trim().length} characters; search results usually cut it after about 60 to 70.`);

  if (!d.slug.trim()) add('block', 'Add a web address (slug).');
  else if (!/^[A-Za-z0-9_.~-]+$/.test(d.slug.trim())) add('block', 'The web address can only use letters, numbers and hyphens.');

  if (!d.body.trim()) add('block', 'Write the article.');

  const excerpt = d.excerpt.trim().length;
  if (!excerpt) add('warn', 'Add an excerpt: it is the description shown in search results and when shared.');
  else if (excerpt > 160) add('warn', `The excerpt is ${excerpt} characters; search results show about 160.`);
  else add('ok', 'Excerpt is a good length.');

  if (!d.cover_image) add('warn', 'No featured image. Set one so the article stands out in lists and shares.');
  else if (!d.cover_image.alternativeText?.trim()) add('warn', 'The featured image has no description (alt text). Add one in the media library.');
  else add('ok', 'Featured image set.');

  if (/^#\s+\S/m.test(d.body.replace(/```[\s\S]*?```/g, ''))) add('warn', 'Remove the single-# heading: the title is already the page heading. Use ## for sections.');
  if (/!\[\s*\]\(/.test(d.body)) add('warn', 'A picture in the article has no description between its [ ] brackets.');

  const faqs = faqQuestions(d.body).length;
  if (faqs) add('ok', `${faqs} FAQ question${faqs === 1 ? '' : 's'} will be marked up for search and AI answers.`);
  else add('warn', 'No "Frequently asked questions" section. Add one to help the article appear in answers.');

  if (targets) {
    const goesLive = d.scheduled_publish_at ? Date.parse(d.scheduled_publish_at) : now;
    for (const slug of internalLinks(d.body)) {
      if (slug === d.slug.trim()) continue;
      const at = targets[slug];
      if (at === undefined) add('warn', `Broken link: no article at /blog/${slug}.`);
      else if (at === null) add('warn', `/blog/${slug} is an unpublished draft, so the link will not work.`);
      else if (at > goesLive) add('warn', `/blog/${slug} goes live after this article, so the link would be broken until then.`);
    }
  }

  if (d.scheduled_publish_at && Date.parse(d.scheduled_publish_at) <= now) add('warn', 'The scheduled time has passed: it will publish at the next check, within five minutes.');
  if (d.is_sponsored && !d.sponsor_name.trim()) add('warn', 'Name the sponsor so readers can see who paid.');
  return out;
}
