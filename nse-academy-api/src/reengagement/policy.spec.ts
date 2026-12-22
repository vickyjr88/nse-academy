import { capReason, decide, inHoldout, nairobiHour, PolicyConfig, sendsLive, withinSendingHours } from './policy';
import { daysAgo, hoursAgo, member, NOW } from './fixtures';

const open: PolicyConfig = { promotionalAllowed: true, disabledRules: [], holdoutPct: 0 };

describe('re-engagement policy', () => {
  describe('sending hours (Nairobi)', () => {
    it('reads the Nairobi hour', () => {
      expect(nairobiHour(new Date('2026-12-22T05:00:00Z'))).toBe(8);
    });
    it('sends from 08:00 until 20:00 only', () => {
      expect(withinSendingHours(new Date('2026-12-22T04:59:00Z'))).toBe(false); // 07:59
      expect(withinSendingHours(new Date('2026-12-22T05:00:00Z'))).toBe(true); // 08:00
      expect(withinSendingHours(new Date('2026-12-22T16:59:00Z'))).toBe(true); // 19:59
      expect(withinSendingHours(new Date('2026-12-22T17:00:00Z'))).toBe(false); // 20:00
    });
  });

  describe('caps', () => {
    it('an opted-out member gets nothing', () => {
      expect(capReason(member({ optedOut: true }), NOW)).toMatch(/opted out/);
    });
    it('at most one nudge every 3 days', () => {
      expect(capReason(member({ history: [{ rule: 'lapsed-7', at: daysAgo(2) }] }), NOW)).toMatch(/3 days/);
      expect(capReason(member({ history: [{ rule: 'lapsed-7', at: daysAgo(4) }] }), NOW)).toBeNull();
    });
    it('at most two in any 7 days', () => {
      const h = [{ rule: 'stalled-learner', at: daysAgo(3.5) }, { rule: 'lapsed-7', at: daysAgo(6) }];
      expect(capReason(member({ history: h }), NOW)).toMatch(/2 nudges/);
    });
    it('not within a day of another automatic email', () => {
      expect(capReason(member({ lastLifecycleEmailAt: hoursAgo(5) }), NOW)).toMatch(/24 hours/);
      expect(capReason(member({ lastLifecycleEmailAt: hoursAgo(30) }), NOW)).toBeNull();
    });
  });

  describe('decide', () => {
    it('picks the best matching rule', () => {
      const d = decide(member({ lastSeenAt: daysAgo(8), activeDaysLast30: 9 }), NOW, open);
      expect(d).toMatchObject({ action: 'nudge', match: { rule: 'lapsed-7' }, holdout: false });
    });
    it('keeps promotional rules off until the owner allows them', () => {
      const m = member({ openCheckout: { plan: 'premium', months: 1, createdAt: hoursAgo(5) } });
      expect(decide(m, NOW, { ...open, promotionalAllowed: false })).toMatchObject({ action: 'none', reason: 'matches no rule' });
      expect(decide(m, NOW, open)).toMatchObject({ action: 'nudge', match: { rule: 'checkout-abandoned' } });
    });
    it('honours rules the admin switched off', () => {
      const m = member({ lastSeenAt: daysAgo(8) });
      expect(decide(m, NOW, { ...open, disabledRules: ['lapsed-7'] })).toMatchObject({ action: 'none' });
    });
    it('skips a rule still cooling down for this member and falls through to the next', () => {
      const m = member({ activeDaysLast30: 9, completedLessons: 2, lastLessonCompletedAt: daysAgo(6), lastSeenAt: daysAgo(5), history: [{ rule: 'stalled-learner', at: daysAgo(5) }] });
      expect(decide(m, NOW, open)).toMatchObject({ action: 'nudge', match: { rule: 'power-user-referral' } });
    });
    it('reports why nothing goes, with what matched', () => {
      const d = decide(member({ lastSeenAt: daysAgo(8), optedOut: true }), NOW, open);
      expect(d).toEqual({ action: 'none', reason: 'opted out of reminders', matched: ['lapsed-7'] });
    });
  });

  describe('holdout', () => {
    it('is stable for a member and close to the asked share', () => {
      expect(inHoldout('member-1', 10)).toBe(inHoldout('member-1', 10));
      const n = Array.from({ length: 2000 }, (_, i) => inHoldout(`m${i}`, 10)).filter(Boolean).length;
      expect(n).toBeGreaterThan(140);
      expect(n).toBeLessThan(260);
    });
    it('0% holds back nobody', () => {
      expect(Array.from({ length: 50 }, (_, i) => inHoldout(`m${i}`, 0)).some(Boolean)).toBe(false);
    });
  });

  describe('sendsLive', () => {
    it('needs both the admin switch and the server switch', () => {
      expect(sendsLive({ enabled: false }, 'true').live).toBe(false);
      expect(sendsLive({ enabled: true }, undefined).live).toBe(false);
      expect(sendsLive({ enabled: true }, 'false').live).toBe(false);
      expect(sendsLive({ enabled: true }, 'true').live).toBe(true);
    });
  });
});
