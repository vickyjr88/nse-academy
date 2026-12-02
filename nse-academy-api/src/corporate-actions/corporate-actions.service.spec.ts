import { BadRequestException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { CorporateActionsService, toRow } from './corporate-actions.service';
import { CorporateActionAlertsService, summarizeAlerts } from './corporate-action-alerts.service';

const d = (s: string | null) => (s ? new Date(`${s}T00:00:00Z`) : null);
const dbRow = (o: Record<string, unknown> = {}) => ({
  id: 'a1', ticker: 'SCOM', kind: 'DIVIDEND', headline: 'Final dividend of KSh 1.50 per share', amountKes: 1.5,
  announcedOn: null, booksCloseOn: d('2026-12-18'), paymentOn: d('2027-01-15'), sourceUrl: null, status: 'published', createdAt: new Date(), ...o,
}) as never;

function makeService(rows: unknown[] = [], ai?: { chatCompletion: jest.Mock }) {
  const prisma = {
    corporateAction: {
      findMany: jest.fn().mockResolvedValue(rows),
      findUnique: jest.fn().mockResolvedValue(rows[0] ?? null),
      create: jest.fn(async ({ data }: any) => ({ ...data, id: 'new', createdAt: new Date() })),
      update: jest.fn(async ({ data }: any) => ({ ...data, id: 'a1', createdAt: new Date() })),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const service = new CorporateActionsService(prisma as never, (ai ?? { chatCompletion: jest.fn() }) as never);
  return { service, prisma };
}

describe('CorporateActionsService', () => {
  it('turns stored dates into plain YYYY-MM-DD for the calendar', () => {
    expect(toRow(dbRow())).toMatchObject({ booksCloseOn: '2026-12-18', paymentOn: '2027-01-15', announcedOn: null });
  });

  it('builds the calendar: what is ahead soonest first, and what finished recently', async () => {
    const rows = [
      dbRow({ id: 'late', ticker: 'KCB', booksCloseOn: d('2026-12-30'), paymentOn: null }),
      dbRow({ id: 'soon', ticker: 'EQTY', booksCloseOn: d('2026-12-12'), paymentOn: null }),
      dbRow({ id: 'done', ticker: 'ABSA', booksCloseOn: d('2026-11-01'), paymentOn: d('2026-11-20') }),
    ];
    const { service } = makeService(rows);
    const cal = await service.calendar(new Date('2026-12-10T08:00:00Z'));
    expect(cal.today).toBe('2026-12-10');
    expect(cal.upcoming.map((a) => a.id)).toEqual(['soon', 'late']);
    expect(cal.recent.map((a) => a.id)).toEqual(['done']);
  });

  it('only ever reads published announcements for the public', async () => {
    const { service, prisma } = makeService([]);
    await service.calendar();
    await service.forTicker(' scom ');
    for (const call of prisma.corporateAction.findMany.mock.calls) expect(call[0].where.status).toBe('published');
    expect(prisma.corporateAction.findMany.mock.calls[1][0].where.ticker).toBe('SCOM');
  });

  it('refuses a bad announcement with every problem in the message', async () => {
    const { service, prisma } = makeService();
    await expect(service.create({ ticker: 'x y', headline: 'no' })).rejects.toThrow(BadRequestException);
    await expect(service.create({ ticker: 'x y', headline: 'no' })).rejects.toThrow(/ticker.*headline/);
    expect(prisma.corporateAction.create).not.toHaveBeenCalled();
  });

  it('saves a good one with real dates', async () => {
    const { service, prisma } = makeService();
    await service.create({ ticker: 'scom', headline: 'Final dividend of KSh 1.50', amountKes: 1.5, booksCloseOn: '2026-12-18' });
    expect(prisma.corporateAction.create.mock.calls[0][0].data).toMatchObject({ ticker: 'SCOM', booksCloseOn: d('2026-12-18') });
  });

  it('changes only what a change names and checks the whole result', async () => {
    const { service, prisma } = makeService([dbRow()]);
    await service.update('a1', { paymentOn: '2027-02-01' });
    expect(prisma.corporateAction.update.mock.calls[0][0].data).toMatchObject({ ticker: 'SCOM', booksCloseOn: d('2026-12-18'), paymentOn: d('2027-02-01') });
    await expect(service.update('a1', { paymentOn: '2026-12-01' })).rejects.toThrow(/payment cannot be before/);
  });

  it('says not found for an unknown announcement', async () => {
    await expect(makeService([]).service.update('zzz', { headline: 'Something else entirely' })).rejects.toThrow(NotFoundException);
  });

  it('drafts from pasted text, saving nothing, and says plainly when the AI cannot help', async () => {
    const text = 'Safaricom announces a final dividend of KSh 1.50 per share, register closes 18 December 2026.';
    const ai = { chatCompletion: jest.fn().mockResolvedValue('{"ticker":"SCOM","kind":"DIVIDEND","headline":"Final dividend of KSh 1.50 per share","amountKes":1.5,"booksCloseOn":"2026-12-18"}') };
    const { service, prisma } = makeService([], ai);
    expect(await service.extract(text)).toMatchObject({ ticker: 'SCOM', amountKes: 1.5, status: 'draft' });
    expect(prisma.corporateAction.create).not.toHaveBeenCalled();
    await expect(service.extract('too short')).rejects.toThrow(/Paste the announcement/);
    ai.chatCompletion.mockRejectedValue(new Error('timeout'));
    await expect(service.extract(text)).rejects.toThrow(ServiceUnavailableException);
    ai.chatCompletion.mockResolvedValue('no json at all');
    await expect(service.extract(text)).rejects.toThrow(/could not be understood/);
  });
});

function makeAlerts(opts: { actions: any[]; users: any[]; results?: Record<string, any>; told?: string[] }) {
  const prisma = {
    corporateAction: { findMany: jest.fn().mockResolvedValue(opts.actions) },
    corporateActionAlert: { findMany: jest.fn().mockResolvedValue((opts.told ?? []).map((userId) => ({ userId }))), create: jest.fn().mockResolvedValue({}) },
    user: { findMany: jest.fn().mockResolvedValue(opts.users) },
  };
  const brevo = { sendTransactional: jest.fn(async ({ to }: any) => opts.results?.[to.email] ?? { sent: true }) };
  const config = { get: jest.fn((k: string) => (k === 'WEB_URL' ? 'https://x.test' : undefined)) };
  return { service: new CorporateActionAlertsService(prisma as never, brevo as never, config as never), prisma, brevo };
}
const action = (booksClose: string, over: Record<string, unknown> = {}) => dbRow({ booksCloseOn: d(booksClose), ...over });
const NOW = new Date('2026-12-14T05:20:00Z'); // 08:20 on 14 Dec in Nairobi

describe('CorporateActionAlertsService', () => {
  it('reminds followers and holders a week out, and records each only after the email went', async () => {
    const { service, prisma, brevo } = makeAlerts({
      actions: [action('2026-12-18')],
      users: [{ id: 'u1', email: 'a@x.test', name: 'Amina Wanjiku' }, { id: 'u2', email: 'blocked@x.test', name: 'B' }, { id: 'u3', email: 'broken@x.test', name: 'C' }],
      results: { 'blocked@x.test': { sent: false, blocked: true, reason: 'suppressed' }, 'broken@x.test': { sent: false, blocked: false, reason: 'Brevo 500' } },
    });
    const out = await service.run(NOW);
    expect(out).toEqual({ actions: 1, considered: 3, sent: 1, blocked: 1, failed: 1 });
    expect(prisma.corporateActionAlert.create).toHaveBeenCalledTimes(1);
    expect(prisma.corporateActionAlert.create.mock.calls[0][0].data).toEqual({ actionId: 'a1', userId: 'u1', kind: 'week' });
    const mail = brevo.sendTransactional.mock.calls[0][0];
    expect(mail.subject).toBe('SCOM: register closes Fri, 18 Dec 2026');
    expect(mail.textContent).toMatch(/closes in 4 days/);
    expect(mail.textContent).toMatch(/three trading days/);
  });

  it('sends the last-day reminder as its own kind', async () => {
    const { service, prisma, brevo } = makeAlerts({ actions: [action('2026-12-15')], users: [{ id: 'u1', email: 'a@x.test', name: 'A' }] });
    await service.run(NOW);
    expect(prisma.corporateActionAlert.create.mock.calls[0][0].data.kind).toBe('day');
    expect(brevo.sendTransactional.mock.calls[0][0].subject).toBe('SCOM: register closes tomorrow');
  });

  it('only asks for confirmed members who have not opted out, and not those already told', async () => {
    const { service, prisma } = makeAlerts({ actions: [action('2026-12-18')], users: [], told: ['u9'] });
    await service.run(NOW);
    const where = prisma.user.findMany.mock.calls[0][0].where;
    expect(where.emailVerifiedAt).toEqual({ not: null });
    expect(where.digestOptedOutAt).toBeNull();
    expect(where.OR).toEqual([{ watchlist: { some: { ticker: 'SCOM' } } }, { holdings: { some: { ticker: 'SCOM', quantity: { gt: 0 } } } }]);
    expect(where.NOT).toEqual({ id: { in: ['u9'] } });
  });

  it('does nothing for an announcement outside the window or already past', async () => {
    const { service, brevo } = makeAlerts({ actions: [action('2026-12-30'), action('2026-12-10')], users: [{ id: 'u1', email: 'a@x.test', name: 'A' }] });
    const out = await service.run(NOW);
    expect(out.actions).toBe(0);
    expect(brevo.sendTransactional).not.toHaveBeenCalled();
    expect(summarizeAlerts(out)).toBe('0 sent, 0 blocked, 0 failed, for 0 announcements');
  });
});
