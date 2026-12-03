import { Context, Source, copiesRun, numbersIn, parseContext, verifyContext } from './article-verify';

const src = (content: string, title = 'Source'): Source => ({ title, url: 'https://example.com/a', content });
const ctx = (text: string, cites = [1]): Context => ({ lead: null, sections: [{ heading: 'Background', paragraphs: [{ text, cites }] }] });
const NOW = new Date('2026-12-03T10:00:00Z');

describe('numbersIn', () => {
  it('reads plain, decimal and comma numbers', () => {
    expect(numbersIn('KSh 1,250.50 and 3 days and 12%')).toEqual([1250.5, 3, 12]);
    expect(numbersIn('no figures here')).toEqual([]);
  });
});

describe('copiesRun', () => {
  const source = 'the central bank held its benchmark rate steady on tuesday citing easing inflation and a stable shilling over recent months';
  it('flags a long run copied from a source', () => {
    expect(copiesRun('Officials said the central bank held its benchmark rate steady on tuesday citing easing inflation today', source)).toBe(true);
  });
  it('lets a paraphrase through', () => {
    expect(copiesRun('The bank left its main rate unchanged because inflation is cooling and the shilling is steady.', source)).toBe(false);
  });
  it('ignores a short text', () => {
    expect(copiesRun('rate steady', source)).toBe(false);
  });
});

describe('verifyContext', () => {
  const sources = [src('Safaricom said profit rose to KSh 40.5 billion in the year, according to its results.')];

  it('passes a cited paragraph whose numbers are in its source', () => {
    expect(verifyContext(ctx('According to the company, profit rose to KSh 40.5 billion.'), sources, '', NOW)).toEqual([]);
  });

  it('rejects a number that is in neither the source nor the facts', () => {
    const p = verifyContext(ctx('According to the company, profit rose to KSh 55 billion.'), sources, '', NOW);
    expect(p.join(' ')).toMatch(/number 55/);
  });

  it('accepts a number that is in the facts', () => {
    expect(verifyContext(ctx('According to the company, profit rose to KSh 40.5 billion, with the share at 28.5.'), sources, 'Last close KSh 28.50', NOW)).toEqual([]);
  });

  it('rejects a paragraph with no valid source', () => {
    expect(verifyContext(ctx('Profit rose.', []), sources, '', NOW).join(' ')).toMatch(/cites no source/);
    expect(verifyContext(ctx('Profit rose.', [7]), sources, '', NOW).join(' ')).toMatch(/cites no source/);
  });

  it('rejects a number found only in a source the paragraph does not cite', () => {
    const two = [src('Revenue was 900 million.'), src('Profit was 40.5 billion.')];
    expect(verifyContext(ctx('Revenue was 900 million.', [2]), two, '', NOW).join(' ')).toMatch(/number 900/);
  });

  it.each(['You should buy this stock now.', 'The share will rise next week.', 'It looks undervalued.', 'A guaranteed return for investors.'])('rejects advice or a forecast: %s', (text) => {
    expect(verifyContext(ctx(text), sources, '', NOW).join(' ')).toMatch(/advice or a forecast/);
  });

  it('rejects a paragraph that copies a long run of a source', () => {
    const long = [src('The committee decided to keep the benchmark lending rate unchanged at the current level for the next quarter amid steady prices.')];
    const p = verifyContext(ctx('The committee decided to keep the benchmark lending rate unchanged at the current level for the next quarter.'), long, '', NOW);
    expect(p.join(' ')).toMatch(/copies a long run/);
  });

  it('lets the current year be written', () => {
    expect(verifyContext(ctx('According to the company, results came out in 2026.'), sources, '', NOW)).toEqual([]);
  });

  it('rejects an empty paragraph and an oversized one', () => {
    expect(verifyContext(ctx(' '), sources, '', NOW).join(' ')).toMatch(/empty paragraph/);
    expect(verifyContext(ctx('a '.repeat(500)), sources, '', NOW).join(' ')).toMatch(/longer than/);
  });

  it('checks the lead like any other paragraph', () => {
    const c: Context = { lead: { text: 'Profit rose to 99.', cites: [1] }, sections: [] };
    expect(verifyContext(c, sources, '', NOW).join(' ')).toMatch(/number 99/);
  });

  it('rejects a heading with an invented number', () => {
    const c: Context = { lead: null, sections: [{ heading: 'Why 77 matters', paragraphs: [{ text: 'According to the company, profit rose.', cites: [1] }] }] };
    expect(verifyContext(c, sources, '', NOW).join(' ')).toMatch(/heading/);
  });
});

describe('parseContext', () => {
  it('parses an answer wrapped in a code fence', () => {
    const { context } = parseContext('```json\n{"lead":{"text":"Hello","cites":[1]},"sections":[{"heading":"H","paragraphs":[{"text":"P","cites":[1,2]}]}]}\n```');
    expect(context?.lead).toEqual({ text: 'Hello', cites: [1] });
    expect(context?.sections[0].paragraphs[0].cites).toEqual([1, 2]);
  });

  it('drops a section with no paragraphs, and treats a null lead as none', () => {
    const { context } = parseContext('{"lead":null,"sections":[{"heading":"Empty","paragraphs":[]}]}');
    expect(context).toEqual({ lead: null, sections: [] });
  });

  it('reports text that is not JSON, and JSON that does not parse', () => {
    expect(parseContext('Sorry, I cannot').errors[0]).toMatch(/not JSON/);
    expect(parseContext('{"lead": }').errors[0]).toMatch(/does not parse/);
  });
});
