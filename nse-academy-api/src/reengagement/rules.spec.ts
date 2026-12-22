import { isSunset, matchingRules, MemberSnapshot, RULES_BY_KEY } from './rules';
import { daysAgo, hoursAgo, member, NOW } from './fixtures';

const rules = (m: MemberSnapshot) => matchingRules(m, NOW).map((r) => r.rule);

describe('re-engagement rules', () => {
  it('an active, settled member matches nothing', () => {
    expect(rules(member())).toEqual([]);
  });

  describe('checkout-abandoned', () => {
    it('matches an unpaid checkout between 2 and 48 hours old', () => {
      const m = member({ openCheckout: { plan: 'intermediary', months: 3, createdAt: hoursAgo(5) } });
      expect(rules(m)).toContain('checkout-abandoned');
      expect(RULES_BY_KEY['checkout-abandoned'].match(m, NOW)?.facts).toEqual({ plan: 'intermediary', months: 3 });
    });
    it('waits 2 hours, in case they are still paying', () => {
      expect(rules(member({ openCheckout: { plan: 'premium', months: 1, createdAt: hoursAgo(1) } }))).not.toContain('checkout-abandoned');
    });
    it('gives up after 48 hours', () => {
      expect(rules(member({ openCheckout: { plan: 'premium', months: 1, createdAt: hoursAgo(49) } }))).not.toContain('checkout-abandoned');
    });
    it('ignores a checkout for a plan they already have', () => {
      expect(rules(member({ tier: 'premium', openCheckout: { plan: 'intermediary', months: 1, createdAt: hoursAgo(5) } }))).not.toContain('checkout-abandoned');
    });
  });

  describe('paywall-interest', () => {
    it('matches two refusals at a feature above their plan', () => {
      const m = member({ paywall: [{ feature: 'journal', requiredTier: 'intermediary', hits: 2 }] });
      expect(RULES_BY_KEY['paywall-interest'].match(m, NOW)?.facts).toEqual({ feature: 'journal', requiredTier: 'intermediary', hits: 2 });
    });
    it('names the feature they tried most', () => {
      const m = member({ paywall: [{ feature: 'journal', requiredTier: 'intermediary', hits: 1 }, { feature: 'advisor', requiredTier: 'premium', hits: 3 }] });
      expect(RULES_BY_KEY['paywall-interest'].match(m, NOW)?.facts.feature).toBe('advisor');
    });
    it('one refusal is not enough', () => {
      expect(rules(member({ paywall: [{ feature: 'journal', requiredTier: 'intermediary', hits: 1 }] }))).not.toContain('paywall-interest');
    });
    it('not while a checkout is open, nor within a week of paying', () => {
      const pw = [{ feature: 'advisor', requiredTier: 'premium' as const, hits: 4 }];
      expect(rules(member({ paywall: pw, openCheckout: { plan: 'premium', months: 1, createdAt: hoursAgo(1) } }))).not.toContain('paywall-interest');
      expect(rules(member({ tier: 'intermediary', paywall: pw, lastPaidAt: daysAgo(2) }))).not.toContain('paywall-interest');
    });
    it('counts only features above the plan they have', () => {
      expect(rules(member({ tier: 'intermediary', paywall: [{ feature: 'journal', requiredTier: 'intermediary', hits: 5 }] }))).not.toContain('paywall-interest');
    });
  });

  describe('paid-dormant', () => {
    it('matches a paying member away 10+ days', () => {
      expect(rules(member({ tier: 'intermediary', lastSeenAt: daysAgo(12), planEndsAt: daysAgo(-20) }))).toContain('paid-dormant');
    });
    it('leaves members whose plan ends within 3 days to the expiry reminder', () => {
      expect(rules(member({ tier: 'premium', lastSeenAt: daysAgo(12), planEndsAt: daysAgo(-2) }))).not.toContain('paid-dormant');
    });
    it('skips organisation members, whose plan someone else pays for', () => {
      expect(rules(member({ tier: 'premium', corporate: true, lastSeenAt: daysAgo(12) }))).not.toContain('paid-dormant');
    });
  });

  describe('stalled-learner', () => {
    it('matches a learner who stopped 5+ days ago', () => {
      expect(rules(member({ completedLessons: 3, lastLessonCompletedAt: daysAgo(8), lastSeenAt: daysAgo(6) }))).toContain('stalled-learner');
    });
    it('not if they are still visiting', () => {
      expect(rules(member({ completedLessons: 3, lastLessonCompletedAt: daysAgo(8), lastSeenAt: daysAgo(1) }))).not.toContain('stalled-learner');
    });
    it('not after 45 days: that is a lapsed member, not a stalled course', () => {
      expect(rules(member({ completedLessons: 3, lastLessonCompletedAt: daysAgo(50), lastSeenAt: daysAgo(50) }))).not.toContain('stalled-learner');
    });
  });

  describe('new-not-activated', () => {
    it('matches a 4-day-old account with no quiz and no lesson', () => {
      expect(rules(member({ createdAt: daysAgo(4), hasInvestorProfile: false, lastSeenAt: daysAgo(3) }))).toContain('new-not-activated');
    });
    it('not once they have taken the quiz', () => {
      expect(rules(member({ createdAt: daysAgo(4), hasInvestorProfile: true, lastSeenAt: daysAgo(3) }))).not.toContain('new-not-activated');
    });
  });

  describe('lapsed', () => {
    it('picks the step that fits how long they have been away', () => {
      expect(rules(member({ lastSeenAt: daysAgo(8) }))).toContain('lapsed-7');
      expect(rules(member({ lastSeenAt: daysAgo(20) }))).toContain('lapsed-14');
      expect(rules(member({ lastSeenAt: daysAgo(40) }))).toContain('lapsed-30');
      expect(rules(member({ lastSeenAt: daysAgo(120) }))).toEqual([]);
    });
    it('sends each step once per absence', () => {
      const m = member({ lastSeenAt: daysAgo(9), history: [{ rule: 'lapsed-7', at: daysAgo(1) }] });
      expect(rules(m)).not.toContain('lapsed-7');
    });
    it('a member who came back and lapsed again can get the step again', () => {
      const m = member({ lastSeenAt: daysAgo(9), history: [{ rule: 'lapsed-7', at: daysAgo(40) }] });
      expect(rules(m)).toContain('lapsed-7');
    });
    it('is for free members; paying members get paid-dormant instead', () => {
      expect(rules(member({ tier: 'premium', lastSeenAt: daysAgo(20), planEndsAt: daysAgo(-30) }))).toEqual(['paid-dormant']);
    });
    it('after the last-try message, the member is sunset until they return', () => {
      expect(isSunset(member({ lastSeenAt: daysAgo(45), history: [{ rule: 'lapsed-30', at: daysAgo(10) }] }))).toBe(true);
      expect(isSunset(member({ lastSeenAt: daysAgo(2), history: [{ rule: 'lapsed-30', at: daysAgo(10) }] }))).toBe(false);
    });
  });

  describe('power-user-referral', () => {
    it('matches a regular with no referrals', () => {
      expect(rules(member({ activeDaysLast30: 9 }))).toContain('power-user-referral');
    });
    it('not if they have referred someone, or joined under 2 weeks ago', () => {
      expect(rules(member({ activeDaysLast30: 9, referralsMade: 1 }))).not.toContain('power-user-referral');
      expect(rules(member({ activeDaysLast30: 9, createdAt: daysAgo(10) }))).not.toContain('power-user-referral');
    });
  });

  it('orders matches by value: an unfinished checkout outranks a referral ask', () => {
    const m = member({ activeDaysLast30: 10, openCheckout: { plan: 'premium', months: 1, createdAt: hoursAgo(4) } });
    expect(rules(m)).toEqual(['checkout-abandoned', 'power-user-referral']);
  });
});
