import { alertSubject, creditFindings, digestFindings, reportFindings, tokenFindings } from './findings';

const now = new Date('2026-12-02T08:00:00Z');
const token = (over: Record<string, unknown> = {}) => ({ platform: 'facebook', accountName: 'Page', isActive: true, expiresAt: null, test: null, ...over }) as Parameters<typeof tokenFindings>[0][number];

describe('tokenFindings', () => {
  it('is quiet for a healthy token and for an inactive account', () => {
    expect(tokenFindings([token({ expiresAt: new Date('2027-01-25'), test: { success: true, message: 'ok' } }), token({ isActive: false, test: { success: false, message: 'x' } })], now)).toEqual([]);
  });
  it('flags a token Meta rejects, once, without also nagging about its date', () => {
    const f = tokenFindings([token({ expiresAt: new Date('2026-12-03'), test: { success: false, message: 'Meta API 190: expired' } })], now);
    expect(f).toHaveLength(1);
    expect(f[0].level).toBe('bad');
    expect(f[0].detail).toContain('190');
  });
  it('warns inside the last week and says bad once it has passed', () => {
    expect(tokenFindings([token({ expiresAt: new Date('2026-12-06T08:00:00Z') })], now)[0]).toMatchObject({ level: 'warn', title: expect.stringContaining('ends in 4 days') });
    expect(tokenFindings([token({ expiresAt: new Date('2026-12-10T08:00:00Z') })], now)).toEqual([]);
    expect(tokenFindings([token({ expiresAt: new Date('2026-11-30T08:00:00Z') })], now)[0]).toMatchObject({ level: 'bad', title: expect.stringContaining('ended 2 days ago') });
  });
  it('tells you when a Threads token has no end date, because it will not renew', () => {
    expect(tokenFindings([token({ platform: 'threads', accountName: 'T' })], now)[0].title).toContain('no end date');
    expect(tokenFindings([token({ platform: 'x' })], now)).toEqual([]);
  });
});

describe('creditFindings', () => {
  it('is quiet with enough room, and when the count is unknown', () => {
    expect(creditFindings(200, 131)).toEqual([]);
    expect(creditFindings(null, 131)).toEqual([]);
  });
  it('warns when tight and goes bad when the digest cannot all be sent', () => {
    expect(creditFindings(140, 131)[0].level).toBe('warn');
    expect(creditFindings(100, 131)[0].level).toBe('bad');
  });
});

describe('reportFindings', () => {
  it('says nothing once the report is out', () => expect(reportFindings('new', true, '2026-12-02')).toEqual([]));
  it('treats a held report as a heads-up with nothing to do', () => {
    const f = reportFindings('repeat', false, '2026-12-02');
    expect(f[0].level).toBe('warn');
    expect(f[0].action).toContain('09:20');
  });
  it('treats missing report with new prices as a failure', () => expect(reportFindings('new', false, '2026-12-02')[0].level).toBe('bad'));
});

describe('digestFindings', () => {
  it('reports a failed run, and failed emails, but not a clean one', () => {
    expect(digestFindings(null)).toEqual([]);
    expect(digestFindings({ ok: true, summary: '131 sent, 12 blocked, 0 failed, 0 already had it, of 143', error: null })).toEqual([]);
    expect(digestFindings({ ok: true, summary: '120 sent, 12 blocked, 3 failed', error: null })[0].title).toContain('3 digest emails');
    expect(digestFindings({ ok: false, summary: null, error: 'boom' })[0].level).toBe('bad');
  });
});

describe('alertSubject', () => {
  it('leads with the worst finding and counts the rest', () => {
    const s = alertSubject([{ level: 'warn', title: 'A', detail: '', action: '' }, { level: 'bad', title: 'B', detail: '', action: '' }]);
    expect(s).toBe('Needs action: B (+1 more)');
  });
});
