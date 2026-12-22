import { ReengagementService } from './reengagement.service';
import { reminderToken } from './reminder-token';

const NOW = new Date('2026-12-22T07:00:00Z'); // 10:00 Nairobi
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);
const hoursAgo = (n: number) => new Date(NOW.getTime() - n * 3_600_000);

function user(over: Record<string, unknown> = {}) {
  return {
    id: 'u1',
    name: 'Amina Wanjiru',
    email: 'amina@example.com',
    createdAt: daysAgo(60),
    emailVerifiedAt: daysAgo(60),
    lastActiveAt: daysAgo(8),
    lastLoginAt: daysAgo(8),
    remindersOptedOutAt: null,
    subscription: null,
    orgMembership: null,
    investorProfile: { id: 'p1' },
    _count: { referralsMade: 0, deviceTokens: 0 },
    ...over,
  };
}

function make(opts: { cfg?: Record<string, unknown>; env?: Record<string, string>; users?: unknown[] } = {}) {
  const cfg = { id: 'default', enabled: true, promotionalAllowed: true, emailEnabled: true, pushEnabled: true, inAppEnabled: true, holdoutPct: 0, disabledRules: [], updatedAt: NOW, updatedBy: null, ...opts.cfg };
  const prisma = {
    reengagementConfig: { upsert: jest.fn().mockResolvedValue(cfg), update: jest.fn().mockResolvedValue(cfg) },
    user: { findMany: jest.fn().mockResolvedValue(opts.users ?? [user()]), findUnique: jest.fn(), update: jest.fn().mockResolvedValue({}), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    lessonProgress: { groupBy: jest.fn().mockResolvedValue([]) },
    activityDay: { groupBy: jest.fn().mockResolvedValue([]), findMany: jest.fn().mockResolvedValue([]) },
    paywallHit: { findMany: jest.fn().mockResolvedValue([]) },
    checkoutAttempt: { findMany: jest.fn().mockResolvedValue([]) },
    processedPayment: { findMany: jest.fn().mockResolvedValue([]) },
    playPurchase: { findMany: jest.fn().mockResolvedValue([]) },
    nudgeSend: { findMany: jest.fn().mockResolvedValue([]), create: jest.fn().mockResolvedValue({}) },
    flowEntry: { groupBy: jest.fn().mockResolvedValue([]) },
    notification: { create: jest.fn().mockResolvedValue({}) },
  };
  const env: Record<string, string> = { REENGAGEMENT_SENDS_ENABLED: 'true', SITE_URL: 'https://nseacademy.co.ke', JWT_SECRET: 'j', ...opts.env };
  const config = { get: jest.fn((k: string) => env[k]) };
  const brevo = { sendTransactional: jest.fn().mockResolvedValue({ sent: true }) };
  const push = { enabled: true, notifyUser: jest.fn().mockResolvedValue(undefined) };
  const svc = new ReengagementService(prisma as never, config as never, brevo as never, push as never);
  return { svc, prisma, brevo, push };
}

describe('ReengagementService.run', () => {
  it('sends nothing while the admin switch is off', async () => {
    const t = make({ cfg: { enabled: false } });
    const r = await t.svc.run(NOW);
    expect(r.live).toBe(false);
    expect(t.prisma.user.findMany).not.toHaveBeenCalled();
    expect(t.brevo.sendTransactional).not.toHaveBeenCalled();
  });

  it('sends nothing without REENGAGEMENT_SENDS_ENABLED=true on the server', async () => {
    const t = make({ env: { REENGAGEMENT_SENDS_ENABLED: '' } });
    const r = await t.svc.run(NOW);
    expect(r.why).toMatch(/REENGAGEMENT_SENDS_ENABLED/);
    expect(t.brevo.sendTransactional).not.toHaveBeenCalled();
    expect(t.prisma.nudgeSend.create).not.toHaveBeenCalled();
  });

  it('sends nothing outside 08:00-20:00 Nairobi', async () => {
    const t = make();
    const r = await t.svc.run(new Date('2026-12-22T18:30:00Z')); // 21:30 Nairobi
    expect(r.why).toMatch(/sending hours/);
    expect(t.brevo.sendTransactional).not.toHaveBeenCalled();
  });

  it('a preview lists who would get what and writes and sends nothing, even with sends off', async () => {
    const t = make({ cfg: { enabled: false } });
    const r = await t.svc.run(NOW, { preview: true });
    expect(r.preview).toEqual([expect.objectContaining({ userId: 'u1', rule: 'lapsed-7', holdout: false })]);
    expect(t.brevo.sendTransactional).not.toHaveBeenCalled();
    expect(t.prisma.nudgeSend.create).not.toHaveBeenCalled();
    expect(t.prisma.notification.create).not.toHaveBeenCalled();
  });

  it('a live run emails the member with the opt-out footer and one-click headers, and records the send', async () => {
    const t = make();
    const r = await t.svc.run(NOW);
    expect(r).toMatchObject({ live: true, nudged: 1, byRule: { 'lapsed-7': { nudged: 1 } } });
    const mail = t.brevo.sendTransactional.mock.calls[0][0];
    expect(mail.to.email).toBe('amina@example.com');
    expect(mail.tags).toEqual(['reengage-lapsed-7']);
    expect(mail.htmlContent).toContain('utm_campaign=lapsed-7');
    expect(mail.htmlContent).toContain(`/reminders/unsubscribe?u=u1&amp;t=${reminderToken('u1', 'j')}`);
    expect(mail.headers['List-Unsubscribe']).toContain('/public/reminders/unsubscribe?u=u1');
    expect(t.prisma.nudgeSend.create).toHaveBeenCalledWith({ data: expect.objectContaining({ userId: 'u1', rule: 'lapsed-7', status: 'sent', channels: ['email'] }) });
  });

  it('does not email an unconfirmed address, and records why', async () => {
    const t = make({ users: [user({ emailVerifiedAt: null })] });
    const r = await t.svc.run(NOW);
    expect(t.brevo.sendTransactional).not.toHaveBeenCalled();
    expect(r.failed).toBe(1);
    expect(t.prisma.nudgeSend.create).toHaveBeenCalledWith({ data: expect.objectContaining({ status: 'failed', channels: [], reason: 'email: address not confirmed' }) });
  });

  it('adds push for a member with the app, and the in-app bell for paying members only', async () => {
    const paying = user({ id: 'u2', subscription: { tier: 'intermediary', currentPeriodEnd: daysAgo(-20) }, lastActiveAt: daysAgo(12), lastLoginAt: daysAgo(12), _count: { referralsMade: 0, deviceTokens: 1 } });
    const t = make({ users: [paying] });
    await t.svc.run(NOW);
    expect(t.push.notifyUser).toHaveBeenCalledWith('u2', expect.objectContaining({ type: 'REENGAGE', route: '/tools/portfolio' }));
    expect(t.prisma.notification.create).toHaveBeenCalledWith({ data: expect.objectContaining({ userId: 'u2', type: 'REENGAGE', link: expect.stringContaining('/dashboard?utm_source=nudge') }) });
    expect(t.prisma.nudgeSend.create).toHaveBeenCalledWith({ data: expect.objectContaining({ rule: 'paid-dormant', channels: ['email', 'push', 'in_app'] }) });

    const free = make();
    await free.svc.run(NOW);
    expect(free.prisma.notification.create).not.toHaveBeenCalled();
  });

  it('records a held-back member without sending anything', async () => {
    const t = make({ cfg: { holdoutPct: 100 } });
    const r = await t.svc.run(NOW);
    expect(r.heldBack).toBe(1);
    expect(t.brevo.sendTransactional).not.toHaveBeenCalled();
    expect(t.prisma.nudgeSend.create).toHaveBeenCalledWith({ data: expect.objectContaining({ status: 'holdout', channels: [] }) });
  });

  it('leaves an opted-out member alone', async () => {
    const t = make({ users: [user({ remindersOptedOutAt: daysAgo(3) })] });
    const r = await t.svc.run(NOW);
    expect(r.matched).toBe(1);
    expect(r.nudged + r.heldBack + r.failed).toBe(0);
    expect(t.brevo.sendTransactional).not.toHaveBeenCalled();
  });
});

describe('ReengagementService.loadSnapshots', () => {
  it('treats a checkout whose reference was paid as finished', async () => {
    const t = make();
    t.prisma.checkoutAttempt.findMany.mockResolvedValue([{ userId: 'u1', reference: 'r1', plan: 'premium', months: 1, createdAt: hoursAgo(5) }]);
    t.prisma.processedPayment.findMany.mockResolvedValue([{ userId: 'u1', reference: 'r1', appliedAt: hoursAgo(4) }]);
    const [m] = await t.svc.loadSnapshots(NOW);
    expect(m.openCheckout).toBeNull();
    expect(m.lastPaidAt).toEqual(hoursAgo(4));
  });

  it('keeps an unpaid checkout open', async () => {
    const t = make();
    t.prisma.checkoutAttempt.findMany.mockResolvedValue([{ userId: 'u1', reference: 'r2', plan: 'premium', months: 3, createdAt: hoursAgo(5) }]);
    const [m] = await t.svc.loadSnapshots(NOW);
    expect(m.openCheckout).toEqual({ plan: 'premium', months: 3, createdAt: hoursAgo(5) });
  });

  it('gives an organisation member Premium and marks them corporate', async () => {
    const t = make({ users: [user({ orgMembership: { org: { license: { status: 'active', currentPeriodEnd: daysAgo(-30) } } } })] });
    const [m] = await t.svc.loadSnapshots(NOW);
    expect(m).toMatchObject({ tier: 'premium', corporate: true });
  });

  it('adds up paywall hits per feature over the week', async () => {
    const t = make();
    t.prisma.paywallHit.findMany.mockResolvedValue([
      { userId: 'u1', feature: 'journal', requiredTier: 'intermediary', hits: 1 },
      { userId: 'u1', feature: 'journal', requiredTier: 'intermediary', hits: 2 },
    ]);
    const [m] = await t.svc.loadSnapshots(NOW);
    expect(m.paywall).toEqual([{ feature: 'journal', requiredTier: 'intermediary', hits: 3 }]);
  });
});

describe('ReengagementService preferences', () => {
  it('a genuine one-click link turns reminders off, and only off', async () => {
    const t = make();
    expect(await t.svc.unsubscribe('u1', reminderToken('u1', 'j'))).toBe(true);
    expect(t.prisma.user.updateMany).toHaveBeenCalledWith({ where: { id: 'u1', remindersOptedOutAt: null }, data: { remindersOptedOutAt: expect.any(Date) } });
  });

  it('a forged link changes nothing', async () => {
    const t = make();
    expect(await t.svc.unsubscribe('u1', 'f'.repeat(32))).toBe(false);
    expect(t.prisma.user.updateMany).not.toHaveBeenCalled();
  });

  it('rejects bad admin settings', async () => {
    const t = make();
    await expect(t.svc.updateConfig({ holdoutPct: 80 })).rejects.toThrow(/holdoutPct/);
    await expect(t.svc.updateConfig({ disabledRules: ['made-up'] })).rejects.toThrow(/disabledRules/);
  });
});
