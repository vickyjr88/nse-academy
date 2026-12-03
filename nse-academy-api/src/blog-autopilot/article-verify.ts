/**
 * The checks an AI-written passage must pass before it can be published. The model is given a set of sources and facts and
 * told to use nothing else; this is where that is enforced, because an instruction is not a guarantee.
 */

export interface Source {
  title: string;
  url: string;
  /** What the search engine returned for the page: the only text a claim may rest on. */
  content: string;
  publishedDate?: string;
}

export interface Paragraph {
  text: string;
  /** 1-based positions in the sources list. */
  cites: number[];
}

export interface Context {
  lead: Paragraph | null;
  sections: { heading: string; paragraphs: Paragraph[] }[];
}

const MAX_PARAGRAPH = 800;
const MAX_PARAGRAPHS = 14;
const MAX_HEADING = 90;
/** A run of this many words copied from a source is a quotation, not a paraphrase. */
const SHARED_RUN_WORDS = 12;

const ADVICE: RegExp[] = [
  /\byou should (?:buy|sell|invest|hold|avoid)\b/i,
  /\bwe (?:recommend|advise|suggest) (?:you )?(?:buy|sell|invest|hold)/i,
  /\b(?:buy|sell) (?:now|today|immediately)\b/i,
  /\bguaranteed? (?:returns?|profits?|gains?)\b/i,
  /\b(?:sure|safe) bet\b/i,
  /\bcan(?:'|no)t lose\b/i,
  /\bwill (?:rise|fall|jump|crash|soar|double|rebound|recover)\b/i,
  /\b(?:undervalued|overvalued)\b/i,
  /\bgood time to (?:buy|sell|invest)\b/i,
];

/** Numeric tokens in a text, with thousands commas removed: "KSh 1,250.50" gives 1250.5. */
export function numbersIn(text: string): number[] {
  return (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((t) => Number(t.replace(/,/g, ''))).filter((n) => Number.isFinite(n));
}

const words = (t: string) => t.toLowerCase().replace(/[^a-z0-9'\s]/g, ' ').split(/\s+/).filter(Boolean);

/** True when `text` copies a run of SHARED_RUN_WORDS or more words from `source`. */
export function copiesRun(text: string, source: string, run = SHARED_RUN_WORDS): boolean {
  const a = words(text);
  const b = words(source);
  if (a.length < run || b.length < run) return false;
  const seen = new Set<string>();
  for (let i = 0; i + run <= b.length; i++) seen.add(b.slice(i, i + run).join(' '));
  for (let i = 0; i + run <= a.length; i++) if (seen.has(a.slice(i, i + run).join(' '))) return true;
  return false;
}

/** Every paragraph of a context, lead first. */
export function paragraphsOf(c: Context): Paragraph[] {
  return [...(c.lead ? [c.lead] : []), ...c.sections.flatMap((s) => s.paragraphs)];
}

/**
 * What is wrong with a context, in words the model can act on. Empty means it can be published:
 *  - every paragraph cites at least one real source;
 *  - every number in it appears in the cited sources or in the facts (so none is invented);
 *  - nothing reads as advice or a forecast;
 *  - nothing copies a long run of words from a source.
 */
export function verifyContext(c: Context, sources: Source[], factsText: string, now = new Date()): string[] {
  const problems: string[] = [];
  const all = paragraphsOf(c);
  if (all.length > MAX_PARAGRAPHS) problems.push(`more than ${MAX_PARAGRAPHS} paragraphs`);
  const factNumbers = new Set(numbersIn(factsText));
  // The current and next year are fine to write: "in 2026" is a date, not a claim about a company.
  [now.getUTCFullYear(), now.getUTCFullYear() + 1].forEach((y) => factNumbers.add(y));

  for (const s of c.sections) {
    if (!s.heading.trim() || s.heading.length > MAX_HEADING) problems.push(`a heading is empty or longer than ${MAX_HEADING} characters`);
    if (numbersIn(s.heading).some((n) => !factNumbers.has(n))) problems.push(`heading "${s.heading.slice(0, 40)}" has a number that is not in the facts`);
  }

  for (const p of all) {
    const label = `"${p.text.slice(0, 50)}…"`;
    if (!p.text.trim()) {
      problems.push('an empty paragraph');
      continue;
    }
    if (p.text.length > MAX_PARAGRAPH) problems.push(`${label} is longer than ${MAX_PARAGRAPH} characters`);
    const cited = (p.cites ?? []).filter((n) => Number.isInteger(n) && n >= 1 && n <= sources.length);
    if (cited.length === 0) {
      problems.push(`${label} cites no source from the list`);
      continue;
    }
    const allowed = new Set(factNumbers);
    for (const n of cited) numbersIn(`${sources[n - 1].title} ${sources[n - 1].content}`).forEach((x) => allowed.add(x));
    for (const n of numbersIn(p.text)) if (!allowed.has(n)) problems.push(`${label} uses the number ${n}, which is not in its sources or the facts`);
    for (const re of ADVICE) if (re.test(p.text)) problems.push(`${label} reads as advice or a forecast ("${p.text.match(re)![0]}")`);
    for (const n of cited) if (copiesRun(p.text, sources[n - 1].content)) problems.push(`${label} copies a long run of words from source ${n}: paraphrase it`);
  }
  return problems;
}

/** Parses the model's JSON answer into a Context, tolerating a code fence or chatter around it. */
export function parseContext(raw: string): { context: Context | null; errors: string[] } {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) return { context: null, errors: ['the answer is not JSON'] };
  let j: any;
  try {
    j = JSON.parse(raw.slice(start, end + 1));
  } catch (e) {
    return { context: null, errors: [`the JSON does not parse: ${(e as Error).message}`] };
  }
  const para = (p: any): Paragraph | null =>
    p && typeof p.text === 'string' ? { text: p.text.trim(), cites: Array.isArray(p.cites) ? p.cites.map(Number).filter(Number.isInteger) : [] } : null;
  const sections = (Array.isArray(j.sections) ? j.sections : [])
    .map((s: any) => ({ heading: typeof s?.heading === 'string' ? s.heading.trim() : '', paragraphs: (Array.isArray(s?.paragraphs) ? s.paragraphs : []).map(para).filter(Boolean) as Paragraph[] }))
    .filter((s: { paragraphs: Paragraph[] }) => s.paragraphs.length > 0);
  return { context: { lead: para(j.lead), sections }, errors: [] };
}
