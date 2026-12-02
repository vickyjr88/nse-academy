import { buildExtractMessages, parseDraft } from './announcement-extract';

const source = 'Safaricom PLC announces a final dividend of KSh 1.50 per share. The register closes on 18 December 2026 and payment is on 15 January 2027.';

describe('buildExtractMessages', () => {
  it('puts the announcement and today\'s date in front of the model, and asks for JSON only', () => {
    const m = buildExtractMessages(source, '2026-12-02');
    expect(m[0].content).toMatch(/JSON object and nothing else/);
    expect(m[1].content).toContain('Today is 2026-12-02');
    expect(m[1].content).toContain('final dividend of KSh 1.50');
  });
});

describe('parseDraft', () => {
  const reply = (o: object) => 'Here you go:\n```json\n' + JSON.stringify(o) + '\n```';
  it('turns a good answer into a draft, never a published one', () => {
    const d = parseDraft(reply({ ticker: 'scom', kind: 'DIVIDEND', headline: 'Final dividend of KSh 1.50 per share', amountKes: 1.5, announcedOn: null, booksCloseOn: '2026-12-18', paymentOn: '2027-01-15' }), source)!;
    expect(d).toMatchObject({ ticker: 'SCOM', kind: 'DIVIDEND', amountKes: 1.5, booksCloseOn: '2026-12-18', paymentOn: '2027-01-15', status: 'draft' });
    expect(d.notes.join(' ')).toMatch(/Check every date/);
  });
  it('drops an amount that is not in the text, and says so', () => {
    const d = parseDraft(reply({ ticker: 'SCOM', kind: 'DIVIDEND', headline: 'Dividend', amountKes: 15 }), source)!;
    expect(d.amountKes).toBeNull();
    expect(d.notes.join(' ')).toMatch(/does not state that as an amount/);
  });
  it('accepts the other ways an amount is written, and never mistakes a date for one', () => {
    const other = 'Board recommends 2.00 per share, to shareholders on the register by 15 January 2027. Also Sh. 1,500 for rights.';
    expect(parseDraft(reply({ ticker: 'X', headline: 'Dividend', amountKes: 2 }), other)!.amountKes).toBe(2);
    expect(parseDraft(reply({ ticker: 'X', headline: 'Dividend', amountKes: 1500 }), other)!.amountKes).toBe(1500);
    expect(parseDraft(reply({ ticker: 'X', headline: 'Dividend', amountKes: 15 }), other)!.amountKes).toBeNull();
    expect(parseDraft(reply({ ticker: 'X', headline: 'Dividend', amountKes: 2027 }), other)!.amountKes).toBeNull();
  });
  it('asks for the stock code when there is none, and falls back to a plain kind', () => {
    const d = parseDraft(reply({ ticker: null, kind: 'gift', headline: 'Something' }), source)!;
    expect(d.ticker).toBeNull();
    expect(d.kind).toBe('OTHER');
    expect(d.notes.join(' ')).toMatch(/stock code/);
  });
  it('ignores malformed dates and cuts a long headline', () => {
    const d = parseDraft(reply({ ticker: 'SCOM', headline: 'x'.repeat(300), booksCloseOn: '18 December', paymentOn: '2027-01-15T00:00:00Z' }), source)!;
    expect(d.booksCloseOn).toBeNull();
    expect(d.paymentOn).toBe('2027-01-15');
    expect(d.headline).toHaveLength(160);
  });
  it('gives up on an answer with no JSON in it', () => {
    expect(parseDraft('Sorry, I cannot help with that.', source)).toBeNull();
    expect(parseDraft('{ not json }', source)).toBeNull();
  });
});
