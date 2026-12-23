import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from '../push/push.service';
import { ReengagementService } from '../reengagement/reengagement.service';
import { RULES, RULES_BY_KEY, RuleKey, matchingRules } from '../reengagement/rules';
import { DESTINATIONS, DESTINATIONS_BY_KEY, Destination } from './destinations';

export const ANNOUNCEMENT_TYPE = 'ANNOUNCEMENT';
const TIERS = ['free', 'intermediary', 'premium'] as const;
type Tier = (typeof TIERS)[number];
const INSERT_BATCH = 1000;
/** The same title cannot go to members twice within this window, so a double press does not send twice. */
const DUPLICATE_WINDOW_MS = 10 * 60 * 1000;

export type AudienceKind = 'all' | 'tier' | 'tag' | 'behaviour' | 'app';

export interface Audience {
  kind: AudienceKind;
  /** The tier, tag id or behaviour rule key, for those kinds. */
  value?: string;
  /** Leave out members who turned off tips and reminders. On by default. */
  skipOptedOut?: boolean;
}

export interface Announcement {
  title: string;
  body: string;
  destination: string;
  audience: Audience;
  inApp?: boolean;
  push?: boolean;
}

export function cleanAnnouncement(a: Announcement): { title: string; body: string; dest: Destination; inApp: boolean; push: boolean } {
  const title = (a.title || '').replace(/\s+/g, ' ').trim();
  const body = (a.body || '').replace(/[ \t]+/g, ' ').trim();
  if (title.length < 3 || title.length > 65) throw new BadRequestException('The title needs 3 to 65 characters, so it fits on a phone.');
  if (body.length < 3 || body.length > 240) throw new BadRequestException('The message needs 3 to 240 characters.');
  const dest = DESTINATIONS_BY_KEY[a.destination];
  if (!dest) throw new BadRequestException('Pick where a tap should open.');
  const inApp = a.inApp !== false;
  const push = a.push !== false;
  if (!inApp && !push) throw new BadRequestException('Choose the in-app inbox, app push, or both.');
  return { title, body, dest, inApp, push };
}

/**
 * Announcements from the admin to members: an in-app notification (the bell on the website, the inbox in the app) and a
 * push to every phone of theirs that has notifications switched on. Members choose the phones themselves in the app, so
 * push only reaches people who asked for it.
 */
@Injectable()
export class AnnouncementsService {
  private readonly logger = new Logger(AnnouncementsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PushService,
    private readonly reengagement: ReengagementService,
  ) {}

  async options() {
    const [tags, reach, members] = await Promise.all([
      this.prisma.tag.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true, _count: { select: { users: true } } } }),
      this.push.reach(),
      this.prisma.user.count(),
    ]);
    return {
      push: reach,
      members,
      destinations: DESTINATIONS,
      tiers: TIERS,
      behaviours: RULES.map((r) => ({ key: r.key, label: r.label, describe: r.describe })),
      tags: tags.map((t) => ({ id: t.id, name: t.name, members: t._count.users })),
    };
  }

  describe(a: Audience): string {
    const opted = a.skipOptedOut === false ? '' : ', without members who turned off reminders';
    switch (a.kind) {
      case 'all':
        return `All members${opted}`;
      case 'tier':
        return `${(a.value ?? '').replace(/^./, (c) => c.toUpperCase())} plan${opted}`;
      case 'tag':
        return `Tag ${a.value}${opted}`;
      case 'behaviour':
        return `${RULES_BY_KEY[a.value as RuleKey]?.label ?? a.value}${opted}`;
      case 'app':
        return `Members with app notifications on${opted}`;
      default:
        return 'Unknown';
    }
  }

  /** The member ids an audience covers right now. */
  async resolve(a: Audience, now = new Date()): Promise<string[]> {
    const where: Prisma.UserWhereInput[] = [];
    if (a.skipOptedOut !== false) where.push({ remindersOptedOutAt: null });
    switch (a?.kind) {
      case 'all':
        break;
      case 'tier': {
        if (!TIERS.includes(a.value as Tier)) throw new BadRequestException('Unknown plan.');
        // A member with no Subscription row is on the free plan (as in the email broadcast).
        where.push(a.value === 'free' ? { OR: [{ subscription: null }, { subscription: { tier: 'free' } }] } : { subscription: { tier: a.value } });
        break;
      }
      case 'tag':
        if (!a.value) throw new BadRequestException('Pick a tag.');
        where.push({ tags: { some: { tagId: a.value } } });
        break;
      case 'app':
        where.push({ deviceTokens: { some: {} } });
        break;
      case 'behaviour': {
        const rule = RULES_BY_KEY[a.value as RuleKey];
        if (!rule) throw new BadRequestException('Unknown behaviour segment.');
        const snapshots = await this.reengagement.loadSnapshots(now);
        const ids = snapshots.filter((m) => matchingRules(m, now, [rule]).length > 0).map((m) => m.id);
        if (ids.length === 0) return [];
        where.push({ id: { in: ids } });
        break;
      }
      default:
        throw new BadRequestException('Pick an audience.');
    }
    const users = await this.prisma.user.findMany({ where: where.length ? { AND: where } : {}, select: { id: true } });
    return users.map((u) => u.id);
  }

  /** How many members an audience reaches, and how many of them have a phone with notifications on. */
  async preview(a: Audience) {
    const ids = await this.resolve(a);
    let withApp = 0;
    for (let i = 0; i < ids.length; i += 5000) {
      const rows = await this.prisma.deviceToken.groupBy({ by: ['userId'], where: { userId: { in: ids.slice(i, i + 5000) } } });
      withApp += rows.length;
    }
    return { label: this.describe(a), members: ids.length, withApp, pushConfigured: this.push.enabled };
  }

  /** Sends only to the one member with this email (the admin's own account), marked as a test. */
  async sendTest(input: Announcement & { email: string }, createdBy?: string) {
    const { title, body, dest, inApp, push } = cleanAnnouncement(input);
    const user = await this.prisma.user.findFirst({ where: { email: { equals: (input.email || '').trim(), mode: 'insensitive' } }, select: { id: true, _count: { select: { deviceTokens: true } } } });
    if (!user) throw new NotFoundException('No member has that email.');
    const campaign = await this.prisma.notificationCampaign.create({
      data: {
        title, body, appRoute: dest.appRoute, webLink: dest.webLink, test: true, createdBy,
        audience: { kind: 'test', value: input.email } as Prisma.InputJsonValue,
        audienceLabel: `Test to ${input.email}`,
        channels: [...(inApp ? ['in_app'] : []), ...(push ? ['push'] : [])],
      },
    });
    const done = await this.deliver(campaign.id, [user.id], { title, body, dest, inApp, push });
    return { ...done, phones: user._count.deviceTokens };
  }

  /**
   * Sends to everyone in the audience. `expectedMembers` is the count the admin saw before pressing Send: if the
   * audience has changed by more than a few members since, nothing is sent and the admin sees the new count.
   */
  async send(input: Announcement & { expectedMembers: number }, createdBy?: string) {
    const { title, body, dest, inApp, push } = cleanAnnouncement(input);
    const recent = await this.prisma.notificationCampaign.findFirst({
      where: { title, test: false, createdAt: { gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) } },
      select: { id: true },
    });
    if (recent) throw new ConflictException('This title went out in the last 10 minutes. Change the title to send another.');
    const ids = await this.resolve(input.audience);
    if (ids.length === 0) throw new BadRequestException('Nobody is in this audience right now.');
    const expected = Number(input.expectedMembers);
    if (!Number.isFinite(expected) || Math.abs(ids.length - expected) > Math.max(5, expected * 0.02)) {
      throw new ConflictException(`The audience is now ${ids.length} members, not ${input.expectedMembers}. Check it again before sending.`);
    }
    const campaign = await this.prisma.notificationCampaign.create({
      data: {
        title, body, appRoute: dest.appRoute, webLink: dest.webLink, createdBy,
        audience: { kind: input.audience.kind, value: input.audience.value ?? null, skipOptedOut: input.audience.skipOptedOut !== false } as Prisma.InputJsonValue,
        audienceLabel: this.describe(input.audience),
        channels: [...(inApp ? ['in_app'] : []), ...(push ? ['push'] : [])],
        members: ids.length,
      },
    });
    // A large audience takes a while; the admin page follows the campaign's status instead of waiting on this request.
    void this.deliver(campaign.id, ids, { title, body, dest, inApp, push });
    return campaign;
  }

  private async deliver(campaignId: string, userIds: string[], m: { title: string; body: string; dest: Destination; inApp: boolean; push: boolean }) {
    let inApp = 0;
    try {
      if (m.inApp) {
        for (let i = 0; i < userIds.length; i += INSERT_BATCH) {
          const r = await this.prisma.notification.createMany({
            data: userIds.slice(i, i + INSERT_BATCH).map((userId) => ({ userId, type: ANNOUNCEMENT_TYPE, title: m.title, body: m.body, link: m.dest.webLink, campaignId })),
          });
          inApp += r.count;
        }
      }
      const tally = m.push ? await this.push.notifyMany(userIds, { type: ANNOUNCEMENT_TYPE, title: m.title, body: m.body, route: m.dest.appRoute, campaignId }) : { devices: 0, sent: 0, failed: 0, removed: 0 };
      return await this.prisma.notificationCampaign.update({
        where: { id: campaignId },
        data: { status: 'sent', members: userIds.length, inApp, pushDevices: tally.devices, pushSent: tally.sent, pushFailed: tally.failed, finishedAt: new Date() },
      });
    } catch (err) {
      this.logger.error(`Announcement ${campaignId} failed: ${(err as Error).message}`);
      return this.prisma.notificationCampaign.update({ where: { id: campaignId }, data: { status: 'failed', inApp, error: (err as Error).message.slice(0, 300), finishedAt: new Date() } });
    }
  }

  /** Past announcements, newest first, with how many members have opened theirs. */
  async list(limit = 30) {
    const rows = await this.prisma.notificationCampaign.findMany({ orderBy: { createdAt: 'desc' }, take: Math.min(Math.max(limit, 1), 100) });
    const ids = rows.filter((r) => r.channels.includes('in_app')).map((r) => r.id);
    const reads = ids.length
      ? await this.prisma.notification.groupBy({ by: ['campaignId'], where: { campaignId: { in: ids }, read: true }, _count: { _all: true } })
      : [];
    const readBy = new Map(reads.map((r) => [r.campaignId, r._count._all]));
    return rows.map((r) => ({ ...r, readCount: readBy.get(r.id) ?? 0 }));
  }
}
