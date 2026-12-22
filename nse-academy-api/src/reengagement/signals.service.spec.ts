import { ReengagementSignalsService } from './signals.service';

function make() {
  const prisma = {
    checkoutAttempt: { upsert: jest.fn().mockResolvedValue({}) },
    paywallHit: { upsert: jest.fn().mockResolvedValue({}) },
  };
  return { svc: new ReengagementSignalsService(prisma as never), prisma };
}

describe('ReengagementSignalsService', () => {
  it('names a paid feature from the API path, and ignores anything else', () => {
    expect(ReengagementSignalsService.featureFromPath('/journal/trades?x=1')).toBe('journal');
    expect(ReengagementSignalsService.featureFromPath('/advisor/ai-advice')).toBe('advisor');
    // The notification bell is refused for free members on every page load: that is not interest in a feature.
    expect(ReengagementSignalsService.featureFromPath('/notifications/unread-count')).toBeNull();
    expect(ReengagementSignalsService.featureFromPath(undefined)).toBeNull();
  });

  it('records a refusal once per member, feature and day, counting repeats', async () => {
    const { svc, prisma } = make();
    const at = new Date('2026-12-22T07:00:00Z');
    await svc.recordPaywallHit('u1', 'journal', 'intermediary', at);
    await svc.recordPaywallHit('u1', 'journal', 'intermediary', new Date(at.getTime() + 60_000)); // same session: skipped
    expect(prisma.paywallHit.upsert).toHaveBeenCalledTimes(1);
    expect(prisma.paywallHit.upsert.mock.calls[0][0]).toMatchObject({
      where: { userId_feature_day: { userId: 'u1', feature: 'journal', day: '2026-12-22' } },
      update: { hits: { increment: 1 } },
    });
    await svc.recordPaywallHit('u1', 'journal', 'intermediary', new Date(at.getTime() + 11 * 60_000));
    expect(prisma.paywallHit.upsert).toHaveBeenCalledTimes(2);
  });

  it('ignores calls without a member, a known feature or a paid tier', async () => {
    const { svc, prisma } = make();
    await svc.recordPaywallHit(undefined, 'journal', 'intermediary');
    await svc.recordPaywallHit('u1', null, 'premium');
    await svc.recordPaywallHit('u1', 'journal', 'free');
    expect(prisma.paywallHit.upsert).not.toHaveBeenCalled();
  });

  it('never throws when the database refuses', async () => {
    const { svc, prisma } = make();
    prisma.paywallHit.upsert.mockRejectedValueOnce(new Error('down'));
    prisma.checkoutAttempt.upsert.mockRejectedValueOnce(new Error('down'));
    await expect(svc.recordPaywallHit('u1', 'advisor', 'premium')).resolves.toBeUndefined();
    await expect(svc.recordCheckout({ userId: 'u1', reference: 'r1', plan: 'premium', months: 1, amountKes: 2500 })).resolves.toBeUndefined();
  });

  it('records a checkout by its Paystack reference, once', async () => {
    const { svc, prisma } = make();
    await svc.recordCheckout({ userId: 'u1', reference: 'ref-1', plan: 'intermediary', months: 3, amountKes: 2707 });
    expect(prisma.checkoutAttempt.upsert).toHaveBeenCalledWith({ where: { reference: 'ref-1' }, create: { userId: 'u1', reference: 'ref-1', plan: 'intermediary', months: 3, amountKes: 2707 }, update: {} });
    await svc.recordCheckout({ userId: 'u1', reference: '', plan: 'premium', months: 1, amountKes: 1 });
    expect(prisma.checkoutAttempt.upsert).toHaveBeenCalledTimes(1);
  });
});
