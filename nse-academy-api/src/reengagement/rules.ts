// The re-engagement rules: who is in which segment, decided from one member's recent behaviour. Pure functions, so the
// daily run, the admin's preview and the tests all use exactly the same logic.

const DAY = 86_400_000;
const HOUR = 3_600_000;

export type Tier = 'free' | 'intermediary' | 'premium';
export const TIER_RANK: Record<Tier, number> = { free: 0, intermediary: 1, premium: 2 };

/**
 * `learning` nudges help a member use what they already have (covered by the privacy policy's "learning emails").
 * `promotional` nudges ask for money or a referral, and only run once the owner confirms members agreed to them.
 */
export type RuleKind = 'learning' | 'promotional';

export const RULE_KEYS = [
  'checkout-abandoned',
  'paywall-interest',
  'paid-dormant',
  'stalled-learner',
  'new-not-activated',
  'lapsed-7',
  'lapsed-14',
  'lapsed-30',
  'power-user-referral',
] as const;
export type RuleKey = (typeof RULE_KEYS)[number];

export interface PaywallInterest {
  feature: string;
  requiredTier: Tier;
  /** Days with a refusal in the last 7 days, summed over hits on those days. */
  hits: number;
}

export interface OpenCheckout {
  plan: Tier;
  months: number;
  createdAt: Date;
}

/** Everything the rules need to know about one member, loaded in bulk by the engine. */
export interface MemberSnapshot {
  id: string;
  name: string;
  email: string;
  createdAt: Date;
  emailVerified: boolean;
  tier: Tier;
  /** True for a member whose plan comes from their organisation's licence. */
  corporate: boolean;
  planEndsAt: Date | null;
  /** The latest of last visit, last sign-in and sign-up. */
  lastSeenAt: Date;
  activeDaysLast30: number;
  completedLessons: number;
  lastLessonCompletedAt: Date | null;
  hasInvestorProfile: boolean;
  referralsMade: number;
  paywall: PaywallInterest[];
  /** The newest unpaid checkout from the last 48 hours, when nothing was paid after it. */
  openCheckout: OpenCheckout | null;
  /** When the member last paid for a plan, if ever (to keep a just-paid member out of upgrade nudges). */
  lastPaidAt: Date | null;
  optedOut: boolean;
  hasPushDevice: boolean;
  /** Earlier nudge decisions (sent or held back), newest first. */
  history: { rule: string; at: Date }[];
  /** When the member was last sent one of the older automatic lifecycle emails. */
  lastLifecycleEmailAt: Date | null;
}

export interface RuleMatch {
  rule: RuleKey;
  /** Facts the message is written from, kept with the decision for the admin page. */
  facts: Record<string, string | number | boolean | null>;
}

export interface RuleDef {
  key: RuleKey;
  label: string;
  kind: RuleKind;
  /** Lower runs first: one nudge per member per run, so the most valuable one wins. */
  priority: number;
  /** Days before this rule may pick the same member again. */
  cooldownDays: number;
  describe: string;
  match(m: MemberSnapshot, now: Date): RuleMatch | null;
}

const daysSince = (d: Date | null, now: Date) => (d ? (now.getTime() - d.getTime()) / DAY : Infinity);
const lastOf = (m: MemberSnapshot, rule: RuleKey) => m.history.find((h) => h.rule === rule)?.at ?? null;
/** True when this rule already acted on the member since they were last active, so one absence gets one message. */
const firedThisLapse = (m: MemberSnapshot, rule: RuleKey) => {
  const at = lastOf(m, rule);
  return !!at && at.getTime() >= m.lastSeenAt.getTime();
};

export const FEATURE_TIER_LABEL: Record<Tier, string> = { free: 'Free', intermediary: 'Intermediary', premium: 'Premium' };

export const RULES: RuleDef[] = [
  {
    key: 'checkout-abandoned',
    label: 'Unfinished checkout',
    kind: 'promotional',
    priority: 10,
    cooldownDays: 14,
    describe: 'Started paying for a plan 2 to 48 hours ago and did not finish.',
    match(m, now) {
      const c = m.openCheckout;
      if (!c) return null;
      const age = now.getTime() - c.createdAt.getTime();
      if (age < 2 * HOUR || age > 48 * HOUR) return null;
      if (TIER_RANK[m.tier] >= TIER_RANK[c.plan]) return null;
      return { rule: 'checkout-abandoned', facts: { plan: c.plan, months: c.months } };
    },
  },
  {
    key: 'paid-dormant',
    label: 'Quiet paying member',
    kind: 'learning',
    priority: 20,
    cooldownDays: 21,
    describe: 'Pays for a plan but has not visited in 10 or more days, with more than 3 days left on the plan.',
    match(m, now) {
      if (m.tier === 'free' || m.corporate) return null;
      const away = daysSince(m.lastSeenAt, now);
      if (away < 10) return null;
      if (m.planEndsAt && m.planEndsAt.getTime() - now.getTime() <= 3 * DAY) return null;
      return { rule: 'paid-dormant', facts: { tier: m.tier, daysAway: Math.floor(away) } };
    },
  },
  {
    key: 'paywall-interest',
    label: 'Tried a paid feature',
    kind: 'promotional',
    priority: 30,
    cooldownDays: 21,
    describe: 'Was stopped by a paid-only feature at least twice in the last 7 days and has not started a checkout.',
    match(m, now) {
      if (m.corporate) return null;
      if (m.openCheckout) return null;
      if (daysSince(m.lastPaidAt, now) < 7) return null;
      const wanted = m.paywall.filter((p) => TIER_RANK[p.requiredTier] > TIER_RANK[m.tier]);
      const total = wanted.reduce((n, p) => n + p.hits, 0);
      if (total < 2) return null;
      const top = [...wanted].sort((a, b) => b.hits - a.hits)[0];
      return { rule: 'paywall-interest', facts: { feature: top.feature, requiredTier: top.requiredTier, hits: total } };
    },
  },
  {
    key: 'stalled-learner',
    label: 'Stopped mid-course',
    kind: 'learning',
    priority: 40,
    cooldownDays: 14,
    describe: 'Has finished at least one lesson, finished none in the last 5 days, and has not visited in 5 days.',
    match(m, now) {
      if (m.completedLessons < 1 || !m.lastLessonCompletedAt) return null;
      const sinceLesson = daysSince(m.lastLessonCompletedAt, now);
      if (sinceLesson < 5 || sinceLesson > 45) return null;
      if (daysSince(m.lastSeenAt, now) < 5) return null;
      return { rule: 'stalled-learner', facts: { completedLessons: m.completedLessons, daysSinceLesson: Math.floor(sinceLesson) } };
    },
  },
  {
    key: 'new-not-activated',
    label: 'New, not started',
    kind: 'learning',
    priority: 50,
    cooldownDays: 3650,
    describe: 'Joined 3 to 14 days ago, has not taken the investor quiz or finished a lesson, and has been away 2 days.',
    match(m, now) {
      const age = daysSince(m.createdAt, now);
      if (age < 3 || age > 14) return null;
      if (m.hasInvestorProfile || m.completedLessons > 0) return null;
      if (daysSince(m.lastSeenAt, now) < 2) return null;
      return { rule: 'new-not-activated', facts: { daysSinceJoining: Math.floor(age) } };
    },
  },
  {
    key: 'lapsed-7',
    label: 'Away 7 days',
    kind: 'learning',
    priority: 60,
    cooldownDays: 7,
    describe: 'Free member, away 7 to 13 days. Once per absence.',
    match(m, now) {
      if (m.tier !== 'free' || m.corporate) return null;
      const away = daysSince(m.lastSeenAt, now);
      if (away < 7 || away >= 14 || daysSince(m.createdAt, now) < 7) return null;
      if (firedThisLapse(m, 'lapsed-7')) return null;
      return { rule: 'lapsed-7', facts: { daysAway: Math.floor(away), completedLessons: m.completedLessons } };
    },
  },
  {
    key: 'lapsed-14',
    label: 'Away 14 days',
    kind: 'promotional',
    priority: 61,
    cooldownDays: 14,
    describe: 'Free member, away 14 to 29 days. Once per absence.',
    match(m, now) {
      if (m.tier !== 'free' || m.corporate) return null;
      const away = daysSince(m.lastSeenAt, now);
      if (away < 14 || away >= 30) return null;
      if (firedThisLapse(m, 'lapsed-14')) return null;
      return { rule: 'lapsed-14', facts: { daysAway: Math.floor(away), hasInvestorProfile: m.hasInvestorProfile } };
    },
  },
  {
    key: 'lapsed-30',
    label: 'Away 30 days (last try)',
    kind: 'promotional',
    priority: 62,
    cooldownDays: 30,
    describe: 'Free member, away 30 to 90 days. The last nudge until they come back.',
    match(m, now) {
      if (m.tier !== 'free' || m.corporate) return null;
      const away = daysSince(m.lastSeenAt, now);
      if (away < 30 || away > 90) return null;
      if (firedThisLapse(m, 'lapsed-30')) return null;
      return { rule: 'lapsed-30', facts: { daysAway: Math.floor(away) } };
    },
  },
  {
    key: 'power-user-referral',
    label: 'Regular, could refer',
    kind: 'promotional',
    priority: 70,
    cooldownDays: 60,
    describe: 'Active on 8 or more of the last 30 days, a member for 14+ days, and has not referred anyone.',
    match(m, now) {
      if (m.activeDaysLast30 < 8 || m.referralsMade > 0) return null;
      if (daysSince(m.createdAt, now) < 14) return null;
      return { rule: 'power-user-referral', facts: { activeDaysLast30: m.activeDaysLast30 } };
    },
  },
];

export const RULES_BY_KEY: Record<RuleKey, RuleDef> = Object.fromEntries(RULES.map((r) => [r.key, r])) as Record<RuleKey, RuleDef>;

/** True once the last-try lapsed nudge has gone and the member has not been back since: they get nothing more. */
export function isSunset(m: MemberSnapshot): boolean {
  return firedThisLapse(m, 'lapsed-30');
}

/** Every rule the member matches right now, best first, before caps and cooldowns. */
export function matchingRules(m: MemberSnapshot, now: Date, rules: RuleDef[] = RULES): RuleMatch[] {
  return [...rules]
    .sort((a, b) => a.priority - b.priority)
    .map((r) => r.match(m, now))
    .filter((x): x is RuleMatch => x !== null);
}
