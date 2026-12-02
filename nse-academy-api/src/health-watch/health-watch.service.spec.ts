import { HealthWatchService } from './health-watch.service';

function make(over: { remaining?: number | null; due?: number; creds?: any[]; test?: (id: string) => Promise<any>; report?: any; run?: any } = {}) {
  const prisma = {
    socialMediaCredential: { findMany: jest.fn().mockResolvedValue(over.creds ?? []) },
    user: { count: jest.fn().mockResolvedValue(over.due ?? 131) },
    marketReport: { findUnique: jest.fn().mockResolvedValue(over.report ?? null) },
    jobRun: { findFirst: jest.fn().mockResolvedValue(over.run ?? null) },
    $queryRaw: jest.fn().mockResolvedValue([]),
  };
  const brevo = { remainingSends: jest.fn().mockResolvedValue(over.remaining === undefined ? 296 : over.remaining) };
  const social = { testCredentials: jest.fn(over.test ?? (async () => ({ success: true, message: 'ok' }))) };
  const notifier = { notify: jest.fn().mockResolvedValue(undefined), adminUrl: (p: string) => `https://admin.test/${p}` };
  const service = new HealthWatchService(prisma as never, brevo as never, social as never, notifier as never);
  return { service, prisma, brevo, social, notifier };
}

describe('HealthWatchService', () => {
  it('sends nothing when everything is well', async () => {
    const { service, notifier } = make({ creds: [{ id: 'f', platform: 'facebook', accountName: 'P', isActive: true, expiresAt: new Date(Date.now() + 90 * 86_400_000) }] });
    await service.morning();
    await service.beforeDigest();
    expect(notifier.notify).not.toHaveBeenCalled();
  });

  it('emails once with every token problem found, using a live check of each', async () => {
    const { service, notifier, social } = make({
      creds: [
        { id: 'f', platform: 'facebook', accountName: 'Page', isActive: true, expiresAt: null },
        { id: 't', platform: 'threads', accountName: 'Th', isActive: true, expiresAt: null },
      ],
      test: async (id) => (id === 'f' ? { success: false, message: 'Meta API 190: expired' } : { success: true, message: 'ok' }),
    });
    await service.morning();
    expect(social.testCredentials).toHaveBeenCalledTimes(2);
    expect(notifier.notify).toHaveBeenCalledTimes(1);
    const mail = notifier.notify.mock.calls[0][0];
    expect(mail.subject).toMatch(/^Needs action: Facebook/);
    expect(mail.bodyText.join('\n')).toContain('Threads');
    expect(mail.button.url).toBe('https://admin.test/system');
  });

  it('warns before the digest when sends are short', async () => {
    const { service, notifier } = make({ remaining: 90, due: 131 });
    await service.beforeDigest();
    expect(notifier.notify.mock.calls[0][0].subject).toMatch(/^Needs action: Not enough email sends/);
  });

  it('turns a check that cannot run into a finding instead of throwing', async () => {
    const { service, notifier, prisma } = make();
    prisma.user.count.mockRejectedValue(new Error('db down'));
    await expect(service.beforeDigest()).resolves.toBeUndefined();
    expect(notifier.notify.mock.calls[0][0].bodyText.join('\n')).toContain('db down');
  });

  it('reports a failed digest run after 21:40, and nothing for a clean one', async () => {
    const bad = make({ run: { ok: true, summary: '100 sent, 0 blocked, 4 failed', error: null } });
    await bad.service.afterDigest();
    expect(bad.notifier.notify).toHaveBeenCalledTimes(1);
    const clean = make({ run: { ok: true, summary: '131 sent, 12 blocked, 0 failed', error: null } });
    await clean.service.afterDigest();
    expect(clean.notifier.notify).not.toHaveBeenCalled();
  });

  it('says a held report is a heads-up when prices only repeat', async () => {
    const { service, notifier, prisma } = make({ report: null });
    // loadSessionState: both days present and identical for every ticker
    const rows = Array.from({ length: 12 }, (_, i) => ['2026-12-01', '2026-12-02'].map((d) => ({ ticker: `T${i}`, d, price: 10, volume: '5', change: '1' }))).flat();
    prisma.$queryRaw.mockResolvedValue(rows);
    const findings = await service.report(new Date('2026-12-02T18:10:00Z'));
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ level: 'warn', title: "Today's market report was held" });
    await service.send(findings);
    expect(notifier.notify.mock.calls[0][0].subject).toMatch(/^Heads up: Today's market report was held/);
  });
});
