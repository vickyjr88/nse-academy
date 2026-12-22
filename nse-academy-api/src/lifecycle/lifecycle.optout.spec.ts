import { LifecycleService } from './lifecycle.service';

// The lifecycle emails had no unsubscribe link, though the privacy policy promises one in every email. They now carry the
// same one-click "stop tips and reminders" link as the re-engagement nudges, and skip members who used it.
function make() {
  const prisma = {
    user: { findMany: jest.fn().mockResolvedValue([{ id: 'u1', email: 'u1@test.com', name: 'Test User' }]), update: jest.fn().mockResolvedValue({}), count: jest.fn().mockResolvedValue(0) },
    subscription: { findMany: jest.fn().mockResolvedValue([]), update: jest.fn() },
    flowEntry: { create: jest.fn().mockResolvedValue({ id: 'fe1' }), update: jest.fn().mockResolvedValue({}) },
  };
  const brevo = { sendTransactional: jest.fn().mockResolvedValue({ sent: true }) };
  const env: Record<string, string> = { SITE_URL: 'https://nseacademy.co.ke', JWT_SECRET: 'j' };
  const config = { get: jest.fn((k: string) => env[k]) };
  return { svc: new LifecycleService(prisma as never, brevo as never, config as never), prisma, brevo };
}

describe('lifecycle emails and the reminders opt-out', () => {
  it('Day 14 skips opted-out members and carries the one-click link', async () => {
    const t = make();
    await t.svc.handleDay14Nurture();
    expect(t.prisma.user.findMany.mock.calls[0][0].where.remindersOptedOutAt).toBeNull();
    const mail = t.brevo.sendTransactional.mock.calls[0][0];
    expect(mail.htmlContent).toContain('https://nseacademy.co.ke/reminders/unsubscribe?u=u1&amp;t=');
    expect(mail.textContent).toContain('Stop tips and reminders: https://nseacademy.co.ke/reminders/unsubscribe?u=u1&t=');
    expect(mail.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
  });

  it('win-back and renewal nudges look only at members who have not opted out', async () => {
    const t = make();
    await t.svc.handleWinback();
    await t.svc.handleRenewalNudge();
    for (const call of t.prisma.subscription.findMany.mock.calls) expect(call[0].where.user).toEqual({ remindersOptedOutAt: null });
  });

  it('the manual backfill count leaves opted-out members out too', async () => {
    const t = make();
    await t.svc.previewManualTrigger('day1-nurture');
    expect(t.prisma.user.count.mock.calls[0][0].where.remindersOptedOutAt).toBeNull();
  });
});
