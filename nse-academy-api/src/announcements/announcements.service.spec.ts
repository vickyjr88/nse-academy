import { BadRequestException, ConflictException } from '@nestjs/common';
import { AnnouncementsService, cleanAnnouncement } from './announcements.service';

const base = { title: 'New derivatives course', body: 'Six short lessons on futures at the NSE.', destination: 'learn', audience: { kind: 'all' as const } };

function make(users = [{ id: 'u1' }, { id: 'u2' }, { id: 'u3' }]) {
  const campaigns: any[] = [];
  const notifications: any[] = [];
  const prisma: any = {
    user: {
      findMany: jest.fn(async () => users),
      findFirst: jest.fn(async ({ where }: any) => (where.email.equals === 'me@x.co' ? { id: 'u1', _count: { deviceTokens: 1 } } : null)),
      count: jest.fn(async () => users.length),
    },
    notificationCampaign: {
      findFirst: jest.fn(async ({ where }: any) => campaigns.find((c) => c.title === where.title && !c.test) ?? null),
      create: jest.fn(async ({ data }: any) => {
        const c = { id: `c${campaigns.length + 1}`, ...data };
        campaigns.push(c);
        return c;
      }),
      update: jest.fn(async ({ where, data }: any) => Object.assign(campaigns.find((c) => c.id === where.id), data)),
    },
    notification: {
      createMany: jest.fn(async ({ data }: any) => {
        notifications.push(...data);
        return { count: data.length };
      }),
    },
    deviceToken: { groupBy: jest.fn(async () => [{ userId: 'u1' }]) },
  };
  const push: any = { enabled: true, notifyMany: jest.fn(async (ids: string[]) => ({ devices: ids.length, sent: ids.length, failed: 0, removed: 0 })) };
  const reengagement: any = { loadSnapshots: jest.fn(async () => []) };
  return { svc: new AnnouncementsService(prisma, push, reengagement), prisma, push, campaigns, notifications };
}

const flush = () => new Promise((r) => setImmediate(r));

describe('cleanAnnouncement', () => {
  it('keeps a title that fits a phone and a known destination', () => {
    const c = cleanAnnouncement(base);
    expect(c.dest.appRoute).toBe('/learn');
    expect(c.dest.webLink).toBe('/dashboard/learn');
    expect(c.inApp && c.push).toBe(true);
  });
  it('refuses a long title, an unknown destination, or no channel', () => {
    expect(() => cleanAnnouncement({ ...base, title: 'x'.repeat(66) })).toThrow(BadRequestException);
    expect(() => cleanAnnouncement({ ...base, destination: 'https://evil.example' })).toThrow(BadRequestException);
    expect(() => cleanAnnouncement({ ...base, inApp: false, push: false })).toThrow(BadRequestException);
  });
});

describe('AnnouncementsService.resolve', () => {
  it('leaves out members who turned off reminders unless told otherwise', async () => {
    const { svc, prisma } = make();
    await svc.resolve({ kind: 'all' });
    expect(prisma.user.findMany.mock.calls[0][0].where).toEqual({ AND: [{ remindersOptedOutAt: null }] });
    await svc.resolve({ kind: 'all', skipOptedOut: false });
    expect(prisma.user.findMany.mock.calls[1][0].where).toEqual({});
  });
  it('treats members with no subscription as free, and limits app audiences to phones with notifications on', async () => {
    const { svc, prisma } = make();
    await svc.resolve({ kind: 'tier', value: 'free', skipOptedOut: false });
    expect(prisma.user.findMany.mock.calls[0][0].where.AND[0]).toEqual({ OR: [{ subscription: null }, { subscription: { tier: 'free' } }] });
    await svc.resolve({ kind: 'app', skipOptedOut: false });
    expect(prisma.user.findMany.mock.calls[1][0].where.AND[0]).toEqual({ deviceTokens: { some: {} } });
  });
  it('refuses an unknown plan or segment', async () => {
    const { svc } = make();
    await expect(svc.resolve({ kind: 'tier', value: 'gold' })).rejects.toThrow(BadRequestException);
    await expect(svc.resolve({ kind: 'behaviour', value: 'nope' })).rejects.toThrow(BadRequestException);
  });
});

describe('AnnouncementsService.send', () => {
  it('writes one in-app notification per member and pushes to their phones', async () => {
    const { svc, push, notifications, campaigns } = make();
    const c = await svc.send({ ...base, expectedMembers: 3 });
    await flush();
    expect(notifications).toHaveLength(3);
    expect(notifications[0]).toMatchObject({ type: 'ANNOUNCEMENT', link: '/dashboard/learn', campaignId: c.id });
    expect(push.notifyMany).toHaveBeenCalledWith(['u1', 'u2', 'u3'], expect.objectContaining({ route: '/learn', campaignId: c.id }));
    expect(campaigns[0]).toMatchObject({ status: 'sent', members: 3, inApp: 3, pushSent: 3 });
  });
  it('sends nothing when the audience moved since the admin looked', async () => {
    const { svc, notifications } = make();
    await expect(svc.send({ ...base, expectedMembers: 50 })).rejects.toThrow(ConflictException);
    expect(notifications).toHaveLength(0);
  });
  it('refuses the same title twice within ten minutes', async () => {
    const { svc } = make();
    await svc.send({ ...base, expectedMembers: 3 });
    await expect(svc.send({ ...base, expectedMembers: 3 })).rejects.toThrow(ConflictException);
  });
  it('can skip push and only use the inbox', async () => {
    const { svc, push } = make();
    await svc.send({ ...base, push: false, expectedMembers: 3 });
    await flush();
    expect(push.notifyMany).not.toHaveBeenCalled();
  });
});

describe('AnnouncementsService.sendTest', () => {
  it('reaches only the one member and is marked as a test', async () => {
    const { svc, notifications, campaigns } = make();
    const r = await svc.sendTest({ ...base, email: 'me@x.co' });
    expect(notifications.map((n) => n.userId)).toEqual(['u1']);
    expect(campaigns[0].test).toBe(true);
    expect(r.phones).toBe(1);
  });
});
