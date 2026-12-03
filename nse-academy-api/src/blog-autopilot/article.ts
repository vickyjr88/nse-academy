import { BlogCategory } from './categories';
import { Context, Paragraph, Source } from './article-verify';

/** One web search to run for a post. */
export interface SearchSpec {
  query: string;
  topic?: 'general' | 'news' | 'finance';
  timeRange?: 'day' | 'week' | 'month' | 'year';
  maxResults?: number;
  includeDomains?: string[];
}

/** Everything known about a post before the AI is asked for anything: the part that is worked out by code. */
export interface Draft {
  category: BlogCategory;
  /** What makes this post this post: the trading day, the week, the announcement. The once-only key. */
  key: string;
  title: string;
  /** A sentence or two that opens the post, written by code. Null when the AI has to write it from the sources. */
  lead: string | null;
  /** Tables and figures, in Markdown, worked out from stored data. */
  factsMarkdown: string;
  /** Links the post rests on whatever the search finds (the report, the company's own announcement). */
  fixedSources: { title: string; url: string }[];
  searches: SearchSpec[];
  /** Plain-language brief to the writer: what the context section is for. */
  brief: string;
  /** True when a post is worthless without verified written context (IPO Watch, Investor Education): skip rather than publish bare. */
  needsContext: boolean;
  /** At least this many distinct sources are needed before the writer is asked. */
  minSources: number;
  tags: string[];
}

export interface Assembled {
  title: string;
  excerpt: string;
  body: string;
  readTimeMinutes: number;
}

const DISCLAIMER =
  '*Educational content, not investment advice. Prices are delayed and come from NSE Academy\'s own records. Context from other sites is summarised with a link to where it came from; check the original before you act on it.*';

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};

/** Whole words, for the read-time estimate. */
const wordCount = (s: string) => (s.match(/\S+/g) ?? []).length;

/** Markdown for a paragraph with its source numbers as superscript-style links: "text [1][2]". */
function paragraphMd(p: Paragraph, sourceNo: (cite: number) => number): string {
  const marks = [...new Set(p.cites)].map(sourceNo).sort((a, b) => a - b);
  return `${p.text.trim()}${marks.length ? ' ' + marks.map((n) => `[${n}]`).join('') : ''}`;
}

/**
 * The finished Markdown post. The numbered sources in the text are renumbered to the order they first appear, and only the
 * sources actually cited are listed, after the ones the post always rests on.
 */
export function assemble(draft: Draft, context: Context | null, sources: Source[], researchedOn: string): Assembled {
  const order: number[] = [];
  const no = (cite: number) => {
    let i = order.indexOf(cite);
    if (i < 0) {
      order.push(cite);
      i = order.length - 1;
    }
    return draft.fixedSources.length + i + 1;
  };

  const lead = draft.lead ?? (context?.lead ? paragraphMd(context.lead, no) : '');
  const parts: string[] = [];
  if (lead) parts.push(lead);
  if (draft.factsMarkdown.trim()) parts.push(draft.factsMarkdown.trim());
  for (const s of context?.sections ?? []) {
    parts.push(`## ${s.heading.trim()}\n\n${s.paragraphs.map((p) => paragraphMd(p, no)).join('\n\n')}`);
  }

  const list: string[] = [];
  draft.fixedSources.forEach((s, i) => list.push(`${i + 1}. [${s.title}](${s.url})`));
  order.forEach((cite, i) => {
    const s = sources[cite - 1];
    list.push(`${draft.fixedSources.length + i + 1}. [${s.title.trim() || host(s.url)}](${s.url}) (${host(s.url)})`);
  });
  if (list.length) parts.push(`## Sources\n\n${list.join('\n')}\n\nResearched on ${researchedOn}.`);
  parts.push(DISCLAIMER);

  const body = parts.join('\n\n');
  const plainLead = lead.replace(/\[\d+\]/g, '').replace(/[*_`>#]/g, '').replace(/\s+/g, ' ').trim();
  const excerpt = plainLead.length > 200 ? `${plainLead.slice(0, 197).replace(/\s+\S*$/, '')}…` : plainLead;
  return { title: draft.title, excerpt, body, readTimeMinutes: Math.max(2, Math.round(wordCount(body) / 200)) };
}

/** The brief to the writing model. It sees numbered sources and the facts, and nothing else. */
export function buildPrompt(draft: Draft, sources: Source[], factsText: string, researchedOn: string): { system: string; user: string } {
  const system = [
    'You write short, plain-English blog context for NSE Academy, which teaches Kenyan retail investors about the Nairobi Securities Exchange.',
    'You are given FACTS (worked out by NSE Academy from its own price records) and numbered SOURCES (what a web search returned).',
    'Rules, all of them strict:',
    '1. Use only the facts and the sources. Never add anything from memory. If the sources do not say it, do not write it.',
    '2. Every paragraph must end up resting on at least one source: list the numbers of the sources it uses in "cites". A paragraph with no source is thrown away.',
    '3. Never write a number, date, name or amount that is not in the facts or in the sources you cite. Do not round, convert or combine figures.',
    '4. Paraphrase. Never copy a phrase of more than a few words from a source.',
    '5. Say who said it: "According to <outlet>", "<Outlet> reports". Do not state a source\'s claim as your own finding.',
    '6. No advice, no predictions, no opinions on whether something is cheap or expensive, no "will rise" or "should buy". Describe; do not recommend.',
    '7. Do not explain why prices moved unless a source says so, and then attribute it.',
    '8. Calm, factual tone. Short paragraphs of one to three sentences. No hype, no emojis.',
    '9. If the sources contain nothing relevant, answer with empty "sections" and a null "lead". That is a correct answer.',
    'Answer with JSON only, in exactly this shape:',
    '{"lead": {"text": "...", "cites": [1]} | null, "sections": [{"heading": "...", "paragraphs": [{"text": "...", "cites": [1, 2]}]}]}',
  ].join('\n');

  const src = sources.map((s, i) => `[${i + 1}] ${s.title}\nURL: ${s.url}${s.publishedDate ? `\nPublished: ${s.publishedDate}` : ''}\n${s.content.slice(0, 1800)}`).join('\n\n');
  const user = [
    `Post: ${draft.title}`,
    `Category: ${draft.category}`,
    `Today's date: ${researchedOn}`,
    '',
    `Your task: ${draft.brief}`,
    draft.lead ? 'The opening of the post is already written, so set "lead" to null.' : 'Write the opening of the post as "lead": one or two sentences that say what the post is about.',
    '',
    'FACTS:',
    factsText.trim() || '(none for this post)',
    '',
    'SOURCES:',
    src || '(none found)',
  ].join('\n');
  return { system, user };
}
