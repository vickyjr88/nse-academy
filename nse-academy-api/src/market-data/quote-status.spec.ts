import { currencyFor, staleSince } from './quote-status';

describe('currencyFor', () => {
  it('prices the two dollar REITs in USD and everything else in KES, whatever the case', () => {
    expect(currencyFor('ALP')).toBe('USD');
    expect(currencyFor(' trfc ')).toBe('USD');
    expect(currencyFor('KCB')).toBe('KES');
    expect(currencyFor('SMWF')).toBe('KES');
  });
});

describe('staleSince', () => {
  const now = new Date('2026-12-02T10:00:00Z');

  it('is null for a price that moved this week, including across a long weekend', () => {
    expect(staleSince('2026-12-02', now)).toBeNull();
    expect(staleSince('2026-11-27', now)).toBeNull();
    expect(staleSince('2026-11-25', now)).toBeNull(); // exactly 7 days
  });

  it('gives back the last day once the price has not moved for more than a week', () => {
    expect(staleSince('2026-11-24', now)).toBe('2026-11-24');
    expect(staleSince('2026-08-26', now)).toBe('2026-08-26');
  });

  it('counts the day in Nairobi, not UTC', () => {
    // 21:30 UTC on 2 Dec is already 3 Dec in Nairobi.
    expect(staleSince('2026-11-25', new Date('2026-12-02T21:30:00Z'))).toBe('2026-11-25');
  });

  it('is null when there is no usable date, so a missing history never marks a stock stale', () => {
    expect(staleSince(null, now)).toBeNull();
    expect(staleSince(undefined, now)).toBeNull();
    expect(staleSince('yesterday', now)).toBeNull();
  });
});
