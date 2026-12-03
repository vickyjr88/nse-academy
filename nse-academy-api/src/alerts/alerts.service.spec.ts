import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AlertsService, MAX_PENDING_ALERTS, alertMoney, alreadyMet } from './alerts.service';

type Row = { id: string; userId: string; ticker: string; targetPrice: number; direction: string; status: string; triggeredAt: Date | null };

function make(opts: { prices?: Record<string, number>; alerts?: Row[]; pending?: number } = {}) {
  const alerts = new Map<string, Row>((opts.alerts ?? []).map((a) => [a.id, a]));
  const prisma: any = {
    stockPrice: { findFirst: jest.fn(async ({ where }: any) => (opts.prices?.[where.ticker] ? { price: opts.prices[where.ticker] } : null)) },
    priceAlert: {
      count: jest.fn(async () => opts.pending ?? 0),
      create: jest.fn(async ({ data }: any) => {
        const row = { id: `a${alerts.size + 1}`, status: 'pending', triggeredAt: null, ...data };
        alerts.set(row.id, row);
        return row;
      }),
      findUnique: jest.fn(async ({ where }: any) => alerts.get(where.id) ?? null),
      update: jest.fn(async ({ where, data }: any) => {
        const row = { ...alerts.get(where.id)!, ...data };
        alerts.set(where.id, row);
        return row;
      }),
      findMany: jest.fn(async () => [...alerts.values()]),
    },
    notification: { create: jest.fn(async () => ({})) },
    user: { findUnique: jest.fn(async () => ({ email: 'j@x.com', name: 'Jane' })) },
  };
  const brevo: any = { sendTransactional: jest.fn(async () => ({})) };
  const config: any = { get: () => 'https://nseacademy.co.ke' };
  return { svc: new AlertsService(prisma, brevo, config), prisma, brevo, alerts };
}

const row = (over: Partial<Row> = {}): Row => ({ id: 'a1', userId: 'u1', ticker: 'SCOM', targetPrice: 30, direction: 'ABOVE', status: 'pending', triggeredAt: null, ...over });

describe('alert wording', () => {
  it('names the currency of the counter', () => {
    expect(alertMoney('SCOM', 30)).toBe('KSh 30');
    expect(alertMoney('ALP', 0.95)).toBe('US$ 0.95');
  });

  it('knows when a target is already reached', () => {
    expect(alreadyMet('ABOVE', 30, 31)).toBe(true);
    expect(alreadyMet('ABOVE', 30, 29)).toBe(false);
    expect(alreadyMet('BELOW', 30, 30)).toBe(true);
    expect(alreadyMet('BELOW', 30, 31)).toBe(false);
    expect(alreadyMet('ABOVE', 30, null)).toBe(false);
  });
});

describe('AlertsService.createAlert', () => {
  it('creates an alert for a stock we have prices for, in capitals', async () => {
    const { svc } = make({ prices: { SCOM: 28.5 } });
    const a = await svc.createAlert('u1', { ticker: ' scom ', targetPrice: 30, direction: 'ABOVE' });
    expect(a).toMatchObject({ userId: 'u1', ticker: 'SCOM', targetPrice: 30, direction: 'ABOVE', status: 'pending', alreadyMet: false });
  });

  it('says so when the price is already past the target, so the screen can warn', async () => {
    const { svc } = make({ prices: { SCOM: 28.5 } });
    expect((await svc.createAlert('u1', { ticker: 'SCOM', targetPrice: 25, direction: 'ABOVE' })).alreadyMet).toBe(true);
  });

  it('rejects a stock code we have never priced', async () => {
    const { svc, prisma } = make();
    await expect(svc.createAlert('u1', { ticker: 'NOPE', targetPrice: 1, direction: 'ABOVE' })).rejects.toThrow(/no prices for "NOPE"/);
    expect(prisma.priceAlert.create).not.toHaveBeenCalled();
  });

  it('stops at the limit of waiting alerts', async () => {
    const { svc, prisma } = make({ prices: { SCOM: 28.5 }, pending: MAX_PENDING_ALERTS });
    await expect(svc.createAlert('u1', { ticker: 'SCOM', targetPrice: 30, direction: 'ABOVE' })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.priceAlert.create).not.toHaveBeenCalled();
  });
});

describe('AlertsService.updateAlert', () => {
  it('changes the target and keeps the direction', async () => {
    const { svc } = make({ prices: { SCOM: 28.5 }, alerts: [row()] });
    const a = await svc.updateAlert('u1', 'a1', { targetPrice: 32 });
    expect(a).toMatchObject({ targetPrice: 32, direction: 'ABOVE', status: 'pending' });
  });

  it('changes the direction and keeps the target', async () => {
    const { svc } = make({ prices: { SCOM: 28.5 }, alerts: [row()] });
    expect(await svc.updateAlert('u1', 'a1', { direction: 'BELOW' })).toMatchObject({ targetPrice: 30, direction: 'BELOW' });
  });

  it('arms a fired alert again', async () => {
    const { svc } = make({ prices: { SCOM: 28.5 }, alerts: [row({ status: 'triggered', triggeredAt: new Date() })] });
    const a = await svc.updateAlert('u1', 'a1', { targetPrice: 35 });
    expect(a.status).toBe('pending');
    expect(a.triggeredAt).toBeNull();
  });

  it('warns when the new target is already reached', async () => {
    const { svc } = make({ prices: { SCOM: 28.5 }, alerts: [row()] });
    expect((await svc.updateAlert('u1', 'a1', { targetPrice: 20 })).alreadyMet).toBe(true);
    expect((await svc.updateAlert('u1', 'a1', { targetPrice: 40 })).alreadyMet).toBe(false);
  });

  it("will not touch another member's alert, and says it does not exist", async () => {
    const { svc, prisma } = make({ alerts: [row({ userId: 'someone-else' })] });
    await expect(svc.updateAlert('u1', 'a1', { targetPrice: 32 })).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.priceAlert.update).not.toHaveBeenCalled();
  });

  it('needs something to change', async () => {
    const { svc } = make({ alerts: [row()] });
    await expect(svc.updateAlert('u1', 'a1', {})).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('AlertsService.checkAlertsForTickers', () => {
  it('words a dollar counter in US dollars in the notice and the email', async () => {
    const { svc, prisma, brevo } = make({ alerts: [row({ ticker: 'ALP', targetPrice: 0.9 })] });
    prisma.priceAlert.findMany.mockResolvedValue([row({ ticker: 'ALP', targetPrice: 0.9 })]);
    await svc.checkAlertsForTickers([{ ticker: 'ALP', price: 0.95 }]);
    expect(prisma.notification.create.mock.calls[0][0].data.title).toBe('ALP crossed above US$ 0.9');
    expect(brevo.sendTransactional.mock.calls[0][0].subject).toBe('ALP crossed above US$ 0.9');
    expect(prisma.notification.create.mock.calls[0][0].data.link).toMatch(/\/dashboard\/alerts$/);
  });

  it('fires a shilling counter once and marks it triggered', async () => {
    const { svc, prisma } = make({ alerts: [row()] });
    prisma.priceAlert.findMany.mockResolvedValue([row()]);
    await svc.checkAlertsForTickers([{ ticker: 'SCOM', price: 31 }]);
    expect(prisma.notification.create.mock.calls[0][0].data.title).toBe('SCOM crossed above KSh 30');
    expect(prisma.priceAlert.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'triggered' }) }));
  });
});
