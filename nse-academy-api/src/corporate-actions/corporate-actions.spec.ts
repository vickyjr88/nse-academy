import { ActionRow, alertDue, checkAction, daysBetween, nextDate, recent, upcoming } from './corporate-actions';

const ok = (over: Record<string, unknown> = {}) => checkAction({ ticker: 'scom', kind: 'DIVIDEND', headline: 'Final dividend of KSh 1.50 per share', amountKes: 1.5, booksCloseOn: '2026-12-18', paymentOn: '2027-01-15', ...over });

describe('checkAction', () => {
  it('tidies a good announcement', () => {
    const r = ok({ ticker: ' scom ', headline: '  Final   dividend of KSh 1.50  ', sourceUrl: 'https://www.nse.co.ke/x' });
    expect(r).toEqual({ ok: true, value: expect.objectContaining({ ticker: 'SCOM', headline: 'Final dividend of KSh 1.50', amountKes: 1.5, booksCloseOn: '2026-12-18', status: 'published', sourceUrl: 'https://www.nse.co.ke/x' }) });
  });
  it('lists every problem at once', () => {
    const r = ok({ ticker: 'bad code', kind: 'GIFT', headline: 'x', amountKes: -2, booksCloseOn: '2026-02-31', sourceUrl: 'javascript:alert(1)' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.problems.join(' | ')).toMatch(/ticker.*kind.*headline.*amount.*books close date.*source/);
  });
  it('keeps payment after the books close, and the books after the announcement', () => {
    expect(ok({ paymentOn: '2026-12-01' }).ok).toBe(false);
    expect(ok({ announcedOn: '2026-12-20' }).ok).toBe(false);
  });
  it('does not let a published dividend say nothing at all, but a draft may', () => {
    expect(ok({ amountKes: null, booksCloseOn: null, paymentOn: null }).ok).toBe(false);
    expect(ok({ amountKes: null, booksCloseOn: null, paymentOn: null, status: 'draft' }).ok).toBe(true);
    expect(ok({ kind: 'RIGHTS', amountKes: null, booksCloseOn: null, paymentOn: null }).ok).toBe(true);
  });
  it('accepts a date with a time on it, as the admin form may send', () => {
    expect(ok({ booksCloseOn: '2026-12-18T00:00:00.000Z' })).toMatchObject({ ok: true, value: { booksCloseOn: '2026-12-18' } });
  });
});

const row = (over: Partial<ActionRow>): ActionRow => ({ id: 'a', ticker: 'SCOM', kind: 'DIVIDEND', headline: 'h', amountKes: 1, announcedOn: null, booksCloseOn: null, paymentOn: null, sourceUrl: null, ...over });

describe('upcoming and recent', () => {
  const today = '2026-12-10';
  it('puts the soonest next date first (a payment tomorrow beats a register closing in two days), and drops what is finished', () => {
    const a = row({ id: 'late', ticker: 'KCB', booksCloseOn: '2026-12-30' });
    const b = row({ id: 'soon', ticker: 'EQTY', booksCloseOn: '2026-12-12' });
    const c = row({ id: 'paying', ticker: 'ABSA', booksCloseOn: '2026-12-01', paymentOn: '2026-12-11' });
    const done = row({ id: 'done', booksCloseOn: '2026-11-01', paymentOn: '2026-11-20' });
    expect(upcoming([a, b, c, done], today).map((x) => x.id)).toEqual(['paying', 'soon', 'late']);
    expect(nextDate(c, today)).toBe('2026-12-11');
  });
  it('shows the last two months of finished ones, newest first', () => {
    const newer = row({ id: 'newer', booksCloseOn: '2026-11-25', paymentOn: '2026-12-05' });
    const older = row({ id: 'older', booksCloseOn: '2026-10-20', paymentOn: '2026-11-10' });
    const ancient = row({ id: 'ancient', booksCloseOn: '2026-05-01', paymentOn: '2026-06-01' });
    expect(recent([ancient, older, newer], today).map((x) => x.id)).toEqual(['newer', 'older']);
  });
});

describe('alertDue', () => {
  const today = '2026-12-10';
  it('asks for the week reminder from 7 days to 2, and the day reminder for the last day or two', () => {
    expect(alertDue('2026-12-17', today)).toBe('week');
    expect(alertDue('2026-12-12', today)).toBe('week');
    expect(alertDue('2026-12-11', today)).toBe('day');
    expect(alertDue('2026-12-10', today)).toBe('day');
  });
  it('is silent too early, too late, and with no date', () => {
    expect(alertDue('2026-12-18', today)).toBeNull();
    expect(alertDue('2026-12-09', today)).toBeNull();
    expect(alertDue(null, today)).toBeNull();
  });
  it('counts days across a month end', () => expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3));
});

describe('checkAction, codes with a hyphen', () => {
  it('accepts a preference share code', () => {
    expect(ok({ ticker: 'kplc-p4' })).toMatchObject({ ok: true, value: { ticker: 'KPLC-P4' } });
  });
});
