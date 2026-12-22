// Test fixtures for the re-engagement specs.
import { MemberSnapshot } from './rules';

export const NOW = new Date('2026-12-22T07:00:00Z'); // 10:00 Nairobi
export const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);
export const hoursAgo = (n: number) => new Date(NOW.getTime() - n * 3_600_000);

export function member(over: Partial<MemberSnapshot> = {}): MemberSnapshot {
  return {
    id: 'u1',
    name: 'Amina Wanjiru',
    email: 'amina@example.com',
    createdAt: daysAgo(60),
    emailVerified: true,
    tier: 'free',
    corporate: false,
    planEndsAt: null,
    lastSeenAt: hoursAgo(1),
    activeDaysLast30: 3,
    completedLessons: 0,
    lastLessonCompletedAt: null,
    hasInvestorProfile: true,
    referralsMade: 0,
    paywall: [],
    openCheckout: null,
    lastPaidAt: null,
    optedOut: false,
    hasPushDevice: false,
    history: [],
    lastLifecycleEmailAt: null,
    ...over,
  };
}

