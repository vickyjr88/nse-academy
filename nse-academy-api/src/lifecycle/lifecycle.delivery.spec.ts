import { BadRequestException, NotFoundException } from '@nestjs/common';
import { LifecycleService } from './lifecycle.service';

const NOW = new Date('2026-12-05T10:00:00Z');
const DAY = 86_400_000;

function make(send: jest.Mock = jest.fn().mockResolvedValue({ sent: true })) {
  const schedules = new Map<string, any>();
  const prisma: any = {
    user: { findMany: jest.fn().mockResolvedValue([]), update: jest.fn().mockResolvedValue({}), count: jest.fn().mockResolvedValue(0) },
    subscription: { findMany: jest.fn().mockResolvedValue([]), update: jest.fn().mockResolvedValue({}) },
    corporateLicense: { findMany: jest.fn().mockResolvedValue([]), update: jest.fn().mockResolvedValue({}), findUnique: jest.fn() },
    flowEntry: { create: jest.fn().mockResolvedValue({ id: 'fe1' }), update: jest.fn().mockResolvedValue({}) },
    flowSchedule: {
      create: jest.fn(async ({ data }: any) => {
        const row = { id: `s${schedules.size + 1}`, status: 'pending', ...data };
        schedules.set(row.id, row);
        return row;
      }),
      findMany: jest.fn(async ({ where }: any) => [...schedules.values()].filter((r) => (!where?.status || r.status === where.status) && (!where?.runAt?.lte || r.runAt <= where.runAt.lte))),
      updateMany: jest.fn(async ({ where, data }: any) => {
        const row = schedules.get(where.id);
        if (!row || (where.status && row.status !== where.status)) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      }),
      update: jest.fn(async ({ where, data }: any) => Object.assign(schedules.get(where.id), data)),
    },
  };
  const brevo: any = { sendTransactional: send };
  const config: any = { get: jest.fn().mockReturnValue(undefined) };
  const notifier: any = { notify: jest.fn().mockResolvedValue(undefined) };
  const service = new LifecycleService(prisma, brevo, config, undefined, notifier);
  return { service, prisma, send, notifier, schedules };
}

const users = [
  { id: 'u1', email: 'a@example.com', name: 'Amina One' },
  { id: 'u2', email: 'b@example.com', name: 'Brian Two' },
];

describe('what a send result means for a flow (the app-download email)', () => {
  it('stamps and counts a message that was handed to Brevo', async () => {
    const { service, prisma } = make();
    prisma.user.findMany.mockResolvedValueOnce(users);
    expect(await service.triggerManually('download-mobile-app')).toEqual({ sent: 2, failed: 0, skipped: 0 });
    expect(prisma.user.update).toHaveBeenCalledTimes(2);
    expect(prisma.flowEntry.update).toHaveBeenCalledWith({ where: { id: 'fe1' }, data: expect.objectContaining({ outcome: 'sent' }) });
  });

  it('does NOT mark someone as emailed when Brevo failed, so the next run tries them again', async () => {
    const send = jest.fn().mockResolvedValue({ sent: false, blocked: false, reason: 'Brevo is down' });
    const { service, prisma } = make(send);
    prisma.user.findMany.mockResolvedValueOnce(users);
    expect(await service.triggerManually('download-mobile-app')).toEqual({ sent: 0, failed: 2, skipped: 0 });
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.flowEntry.update).toHaveBeenCalledWith({ where: { id: 'fe1' }, data: expect.objectContaining({ outcome: 'failed' }) });
  });

  it('records an address that can never receive mail as skipped, and stamps it so it is not tried again', async () => {
    const send = jest.fn().mockResolvedValue({ sent: false, blocked: true, reason: 'address is suppressed' });
    const { service, prisma } = make(send);
    prisma.user.findMany.mockResolvedValueOnce(users);
    expect(await service.triggerManually('download-mobile-app')).toEqual({ sent: 0, failed: 0, skipped: 2 });
    expect(prisma.user.update).toHaveBeenCalledTimes(2);
    expect(prisma.user.update.mock.calls[0][0].data).toHaveProperty('mobileAppPromptSentAt');
    expect(prisma.flowEntry.update).toHaveBeenCalledWith({ where: { id: 'fe1' }, data: expect.objectContaining({ outcome: 'skipped' }) });
  });

  it('keeps going when one person fails, and counts each outcome', async () => {
    const send = jest
      .fn()
      .mockResolvedValueOnce({ sent: true })
      .mockResolvedValueOnce({ sent: false, blocked: false, reason: 'timeout' })
      .mockResolvedValueOnce({ sent: false, blocked: true, reason: 'throwaway-mail domain' });
    const { service, prisma } = make(send);
    prisma.user.findMany.mockResolvedValueOnce([...users, { id: 'u3', email: 'c@example.com', name: 'Cate Three' }]);
    expect(await service.triggerManually('download-mobile-app')).toEqual({ sent: 1, failed: 1, skipped: 1 });
    expect(prisma.user.update).toHaveBeenCalledTimes(2); // the sent one and the skipped one, not the failed one
  });

  it('applies to the signup emails too: a failed day-1 send is not stamped', async () => {
    const send = jest.fn().mockResolvedValue({ sent: false, blocked: false, reason: 'Brevo is down' });
    const { service, prisma } = make(send);
    prisma.user.findMany.mockResolvedValueOnce([users[0]]);
    expect(await service.triggerManually('day1-nurture')).toMatchObject({ sent: 0, failed: 1 });
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('applies to the win-back email too: it is not recorded as sent when it was not', async () => {
    const send = jest.fn().mockResolvedValue({ sent: false, blocked: false, reason: 'Brevo is down' });
    const { service, prisma } = make(send);
    prisma.subscription.findMany.mockResolvedValueOnce([{ userId: 'u1', user: users[0] }]);
    await service.handleWinback();
    expect(prisma.subscription.update).not.toHaveBeenCalled();
    expect(prisma.flowEntry.update).toHaveBeenCalledWith({ where: { id: 'fe1' }, data: expect.objectContaining({ outcome: 'failed' }) });
  });

  it('applies to the renewal nudge: a blocked address is skipped and stamped, not retried daily', async () => {
    const send = jest.fn().mockResolvedValue({ sent: false, blocked: true, reason: 'address is suppressed' });
    const { service, prisma } = make(send);
    prisma.subscription.findMany.mockResolvedValueOnce([{ userId: 'u1', user: users[0] }]);
    await service.handleRenewalNudge();
    expect(prisma.subscription.update).toHaveBeenCalledWith({ where: { userId: 'u1' }, data: { renewalNudgeSentAt: expect.any(Date) } });
    expect(prisma.flowEntry.update).toHaveBeenCalledWith({ where: { id: 'fe1' }, data: expect.objectContaining({ outcome: 'skipped' }) });
  });
});

describe('scheduling a flow', () => {
  it('schedules the app-download email for a future time', async () => {
    const { service, prisma } = make();
    const at = new Date(Date.now() + DAY);
    const row = await service.scheduleFlow('download-mobile-app', at);
    expect(prisma.flowSchedule.create).toHaveBeenCalledWith({ data: { flow: 'download-mobile-app', runAt: at } });
    expect(row).toMatchObject({ flow: 'download-mobile-app', status: 'pending' });
  });

  it('refuses a flow that cannot be run by hand, a past time, a bad date and a time months away', async () => {
    const { service } = make();
    await expect(service.scheduleFlow('winback', new Date(Date.now() + DAY))).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.scheduleFlow('download-mobile-app', new Date(Date.now() - DAY))).rejects.toThrow(/future/);
    await expect(service.scheduleFlow('download-mobile-app', new Date('nonsense'))).rejects.toThrow(/valid date/);
    await expect(service.scheduleFlow('download-mobile-app', new Date(Date.now() + 90 * DAY))).rejects.toThrow(/within 60 days/);
  });

  it('cancels a run that has not started, and only that', async () => {
    const { service, schedules } = make();
    const row = await service.scheduleFlow('download-mobile-app', new Date(Date.now() + DAY));
    expect(await service.cancelSchedule(row.id)).toEqual({ cancelled: true });
    expect(schedules.get(row.id).status).toBe('cancelled');
    await expect(service.cancelSchedule(row.id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.cancelSchedule('nope')).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('running what is due', () => {
  async function due(h: ReturnType<typeof make>, runAt = new Date(NOW.getTime() - 60_000)) {
    h.schedules.set('s1', { id: 's1', flow: 'download-mobile-app', runAt, status: 'pending' });
  }

  it('runs the flow once, records the result and tells the admin', async () => {
    const h = make();
    await due(h);
    h.prisma.user.findMany.mockResolvedValueOnce(users);
    await h.service.runDueSchedules(NOW);
    expect(h.send).toHaveBeenCalledTimes(2);
    expect(h.schedules.get('s1')).toMatchObject({ status: 'done', result: { sent: 2, failed: 0, skipped: 0 } });
    expect(h.notifier.notify).toHaveBeenCalledTimes(1);
    expect(h.notifier.notify.mock.calls[0][0]).toMatchObject({ subject: 'Scheduled email sent: download-mobile-app' });
    expect(h.notifier.notify.mock.calls[0][0].bodyText[0]).toBe('2 sent, 0 skipped (address cannot receive mail), 0 failed');
  });

  it('does not run twice, however many times the minute check fires', async () => {
    const h = make();
    await due(h);
    h.prisma.user.findMany.mockResolvedValue(users);
    await h.service.runDueSchedules(NOW);
    await h.service.runDueSchedules(NOW);
    expect(h.send).toHaveBeenCalledTimes(2); // 2 users once, not 4
    expect(h.notifier.notify).toHaveBeenCalledTimes(1);
  });

  it('does not run before it is due', async () => {
    const h = make();
    await due(h, new Date(NOW.getTime() + 3_600_000));
    await h.service.runDueSchedules(NOW);
    expect(h.send).not.toHaveBeenCalled();
    expect(h.schedules.get('s1').status).toBe('pending');
  });

  it('skips a run another instance has already claimed', async () => {
    const h = make();
    await due(h);
    h.prisma.flowSchedule.updateMany.mockResolvedValueOnce({ count: 0 });
    await h.service.runDueSchedules(NOW);
    expect(h.send).not.toHaveBeenCalled();
  });

  it('marks a run that blows up as failed and says so, without throwing', async () => {
    const h = make();
    await due(h);
    h.prisma.user.findMany.mockRejectedValueOnce(new Error('database down'));
    await expect(h.service.runDueSchedules(NOW)).resolves.toBeUndefined();
    expect(h.schedules.get('s1')).toMatchObject({ status: 'failed', error: 'database down' });
    expect(h.notifier.notify.mock.calls[0][0].subject).toBe('Scheduled email needs a look: download-mobile-app');
  });

  it('flags a run where some sends failed', async () => {
    const send = jest.fn().mockResolvedValueOnce({ sent: true }).mockResolvedValueOnce({ sent: false, blocked: false, reason: 'timeout' });
    const h = make(send);
    await due(h);
    h.prisma.user.findMany.mockResolvedValueOnce(users);
    await h.service.runDueSchedules(NOW);
    expect(h.schedules.get('s1').status).toBe('done');
    expect(h.notifier.notify.mock.calls[0][0].subject).toBe('Scheduled email needs a look: download-mobile-app');
  });
});
