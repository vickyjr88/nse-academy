import { summarizeOutcomes } from './report';

const t0 = new Date('2026-12-01T07:00:00Z');
const plus = (d: number) => new Date(t0.getTime() + d * 86_400_000);

describe('summarizeOutcomes', () => {
  it('compares what nudged and held-back members did next', () => {
    const decisions = [
      { userId: 'a', rule: 'lapsed-7', status: 'sent', createdAt: t0 },
      { userId: 'b', rule: 'lapsed-7', status: 'sent', createdAt: t0 },
      { userId: 'c', rule: 'lapsed-7', status: 'holdout', createdAt: t0 },
      { userId: 'd', rule: 'lapsed-7', status: 'holdout', createdAt: t0 },
      { userId: 'e', rule: 'lapsed-7', status: 'failed', createdAt: t0 },
    ];
    const visits = new Map([
      ['a', [plus(2)]],
      ['b', [plus(9)]], // after the 7-day window
      ['c', [plus(1)]],
    ]);
    const payments = [{ userId: 'a', at: plus(3), amountKes: 950 }];
    const { total, byRule } = summarizeOutcomes(decisions, visits, payments);
    expect(total.nudged).toMatchObject({ members: 2, returned: 1, upgraded: 1, revenueKes: 950, returnRatePct: 50, upgradeRatePct: 50 });
    expect(total.heldBack).toMatchObject({ members: 2, returned: 1, upgraded: 0, returnRatePct: 50, upgradeRatePct: 0 });
    expect(total.failed).toBe(1);
    expect(total.returnLiftPts).toBe(0);
    expect(total.upgradeLiftPts).toBe(50);
    expect(byRule).toHaveLength(1);
  });

  it('a visit before the nudge does not count as a return', () => {
    const { total } = summarizeOutcomes([{ userId: 'a', rule: 'x', status: 'sent', createdAt: t0 }], new Map([['a', [plus(-1)]]]), []);
    expect(total.nudged.returned).toBe(0);
  });

  it('credits one payment to one nudge only', () => {
    const decisions = [
      { userId: 'a', rule: 'stalled-learner', status: 'sent', createdAt: t0 },
      { userId: 'a', rule: 'paywall-interest', status: 'sent', createdAt: plus(4) },
    ];
    const { total } = summarizeOutcomes(decisions, new Map(), [{ userId: 'a', at: plus(5), amountKes: 2500 }]);
    expect(total.nudged.upgraded).toBe(1);
    expect(total.nudged.revenueKes).toBe(2500);
  });

  it('leaves rates and lift empty while a group has no members', () => {
    const { total } = summarizeOutcomes([{ userId: 'a', rule: 'x', status: 'sent', createdAt: t0 }], new Map(), []);
    expect(total.heldBack.returnRatePct).toBeNull();
    expect(total.returnLiftPts).toBeNull();
  });
});
