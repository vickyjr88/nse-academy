import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { Prisma, ReengagementConfig } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { BrevoService } from '../brevo/brevo.service';
import { PushService } from '../push/push.service';
import { JobMonitorService } from '../monitoring/job-monitor.service';
import { tracked } from '../monitoring/track';
import { nairobiYmd, ymdMinus } from '../activity/activity.service';
import { renderEmailHtml, renderEmailText } from '../brevo/email-template';
import { publicSiteUrl } from '../site-url';
import { MemberSnapshot, PaywallInterest, RULE_KEYS, RULES, RuleMatch, Tier, matchingRules } from './rules';
import { capReason, decide, PolicyConfig, sendsLive, withinSendingHours } from './policy';
import { composeNudge, trackedUrl } from './messages';
import { reminderOptOutParts, reminderSecret, verifyReminderToken } from './reminder-token';
import { Payment, RETURN_WINDOW_DAYS, summarizeOutcomes, UPGRADE_WINDOW_DAYS } from './report';
import { computeAmountKobo, PLAN_PRICES, SubscriptionPlan, VALID_MONTHS, BillingMonths } from '../payments/payments.service';

const DAY = 86_400_000;
const HOUR = 3_600_000;
/** Lifecycle flows that send an email to the member (not tagging, not the corporate admin's billing warning). */
const MEMBER_EMAIL_FLOWS = ['day1-nurture', 'day7-nurture', 'day14-nurture', 'renewal-nudge', 'winback', 'referral-nudge', 'download-mobile-app'];

export interface RunSummary {
  live: boolean;
  why: string;
  evaluated: number;
  matched: number;
  nudged: number;
  heldBack: number;
  failed: number;
  byRule: Record<string, { nudged: number; heldBack: number; failed: number }>;
  /** Only in a preview: who would get what. */
  preview?: { userId: string; name: string; email: string; rule: string; holdout: boolean; subject: string }[];
}

export interface ConfigPatch {
  enabled?: boolean;
  promotionalAllowed?: boolean;
  emailEnabled?: boolean;
  pushEnabled?: boolean;
  inAppEnabled?: boolean;
  holdoutPct?: number;
  disabledRules?: string[];
}

/**
 * Behaviour-based re-engagement: twice a day it looks at what each member did (or stopped doing), picks at most one
 * nudge for them by the rules in rules.ts, applies the caps and quiet hours in policy.ts, holds back a stable share
 * as a comparison group, and sends by email, app push and in-app notification. Every decision is a NudgeSend row,
 * which the admin page reads to show what the nudges led to.
 *
 * Nothing is sent unless the admin switch is on AND the server has REENGAGEMENT_SENDS_ENABLED=true.
 */
@Injectable()
export class ReengagementService {
  private readonly logger = new Logger(ReengagementService.name);

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
    private brevo: BrevoService,
    @Optional() private push?: PushService,
    @Optional() private monitor?: JobMonitorService,
  ) {}

  private get = (key: string) => this.config.get<string>(key);
  private site() {
    return publicSiteUrl(this.get);
  }

  // ---- configuration -------------------------------------------------------------------------------------------

  async getConfig(): Promise<ReengagementConfig> {
    return this.prisma.reengagementConfig.upsert({ where: { id: 'default' }, create: { id: 'default' }, update: {} });
  }

  async status() {
    const cfg = await this.getConfig();
    return { config: cfg, ...sendsLive(cfg, this.get('REENGAGEMENT_SENDS_ENABLED')), rules: RULES.map((r) => ({ key: r.key, label: r.label, kind: r.kind, describe: r.describe, cooldownDays: r.cooldownDays, priority: r.priority })) };
  }

  async updateConfig(patch: ConfigPatch, by?: string) {
    const data: Prisma.ReengagementConfigUpdateInput = {};
    for (const k of ['enabled', 'promotionalAllowed', 'emailEnabled', 'pushEnabled', 'inAppEnabled'] as const) {
      if (patch[k] !== undefined) {
        if (typeof patch[k] !== 'boolean') throw new BadRequestException(`${k} must be true or false`);
        data[k] = patch[k];
      }
    }
    if (patch.holdoutPct !== undefined) {
      if (!Number.isInteger(patch.holdoutPct) || patch.holdoutPct < 0 || patch.holdoutPct > 50) throw new BadRequestException('holdoutPct must be a whole number from 0 to 50');
      data.holdoutPct = patch.holdoutPct;
    }
    if (patch.disabledRules !== undefined) {
      if (!Array.isArray(patch.disabledRules) || patch.disabledRules.some((r) => !(RULE_KEYS as readonly string[]).includes(r))) {
        throw new BadRequestException(`disabledRules may only contain: ${RULE_KEYS.join(', ')}`);
      }
      data.disabledRules = [...new Set(patch.disabledRules)];
    }
    await this.getConfig();
    await this.prisma.reengagementConfig.update({ where: { id: 'default' }, data: { ...data, updatedBy: by ?? null } });
    return this.status();
  }

  // ---- member preference and one-click opt-out ------------------------------------------------------------------

  async getPreference(userId: string) {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { remindersOptedOutAt: true } });
    return { enabled: !u?.remindersOptedOutAt };
  }

  async setPreference(userId: string, enabled: boolean) {
    await this.prisma.user.update({ where: { id: userId }, data: { remindersOptedOutAt: enabled ? null : new Date() } });
    return { enabled };
  }

  /** The link's action. Idempotent; false when the link is not genuine. Never turns reminders back on. */
  async unsubscribe(userId: string, token: string): Promise<boolean> {
    if (!verifyReminderToken(userId, token, reminderSecret(this.get))) return false;
    await this.prisma.user.updateMany({ where: { id: userId, remindersOptedOutAt: null }, data: { remindersOptedOutAt: new Date() } });
    return true;
  }

  /** The footer and mail headers every reminder email carries. */
  optOutParts(userId: string) {
    return reminderOptOutParts(userId, this.get);
  }

  // ---- loading what each member did ----------------------------------------------------------------------------

  async loadSnapshots(now: Date, userIds?: string[]): Promise<MemberSnapshot[]> {
    const idFilter = userIds ? { id: { in: userIds } } : {};
    const users = await this.prisma.user.findMany({
      where: idFilter,
      select: {
        id: true,
        name: true,
        email: true,
        createdAt: true,
        emailVerifiedAt: true,
        lastActiveAt: true,
        lastLoginAt: true,
        remindersOptedOutAt: true,
        subscription: { select: { tier: true, currentPeriodEnd: true } },
        orgMembership: { select: { org: { select: { license: { select: { status: true, currentPeriodEnd: true } } } } } },
        investorProfile: { select: { id: true } },
        _count: { select: { referralsMade: true, deviceTokens: true } },
      },
    });
    if (users.length === 0) return [];
    const ids = users.map((u) => u.id);
    const today = nairobiYmd(now);
    const since7 = new Date(now.getTime() - 7 * DAY);
    const since48h = new Date(now.getTime() - 48 * HOUR);
    const since90 = new Date(now.getTime() - 90 * DAY);

    const [lessons, activeDays, paywall, checkouts, payments, nudges, lifecycle] = await Promise.all([
      this.prisma.lessonProgress.groupBy({ by: ['userId'], where: { userId: { in: ids }, completed: true }, _count: { _all: true }, _max: { completedAt: true } }),
      this.prisma.activityDay.groupBy({ by: ['userId'], where: { userId: { in: ids }, day: { gt: ymdMinus(today, 30) } }, _count: { _all: true }, _max: { lastSeenAt: true } }),
      this.prisma.paywallHit.findMany({ where: { userId: { in: ids }, lastAt: { gte: since7 } }, select: { userId: true, feature: true, requiredTier: true, hits: true } }),
      this.prisma.checkoutAttempt.findMany({ where: { userId: { in: ids }, createdAt: { gte: since48h } }, orderBy: { createdAt: 'desc' }, select: { userId: true, reference: true, plan: true, months: true, createdAt: true } }),
      this.prisma.processedPayment.findMany({ where: { userId: { in: ids } }, orderBy: { appliedAt: 'desc' }, select: { userId: true, reference: true, appliedAt: true } }),
      this.prisma.nudgeSend.findMany({ where: { userId: { in: ids }, createdAt: { gte: since90 }, status: { in: ['sent', 'holdout'] } }, orderBy: { createdAt: 'desc' }, select: { userId: true, rule: true, createdAt: true } }),
      this.prisma.flowEntry.groupBy({ by: ['userId'], where: { userId: { in: ids }, outcome: 'sent', flow: { in: MEMBER_EMAIL_FLOWS }, completedAt: { gte: since7 } }, _max: { completedAt: true } }),
    ]);

    const lessonBy = new Map(lessons.map((l) => [l.userId, l]));
    const activeBy = new Map(activeDays.map((a) => [a.userId, a]));
    const lifecycleBy = new Map(lifecycle.map((l) => [l.userId, l._max.completedAt]));
    const paidRefs = new Set(payments.map((p) => p.reference));
    const lastPaidBy = new Map<string, Date>();
    for (const p of payments) if (!lastPaidBy.has(p.userId)) lastPaidBy.set(p.userId, p.appliedAt);
    const paywallBy = group(paywall, (p) => p.userId);
    const checkoutBy = group(checkouts, (c) => c.userId);
    const nudgesBy = group(nudges, (n) => n.userId);

    return users.map((u) => {
      const lic = u.orgMembership?.org?.license;
      const corporate = !!lic && lic.status === 'active' && lic.currentPeriodEnd > now;
      const tier = (corporate ? 'premium' : u.subscription?.tier ?? 'free') as Tier;
      const seen = [u.lastActiveAt, u.lastLoginAt, activeBy.get(u.id)?._max.lastSeenAt ?? null, u.createdAt].filter((d): d is Date => !!d);
      const lastPaidAt = lastPaidBy.get(u.id) ?? null;
      const latestCheckout = (checkoutBy.get(u.id) ?? [])[0];
      const openCheckout =
        latestCheckout && !paidRefs.has(latestCheckout.reference) && !(lastPaidAt && lastPaidAt > latestCheckout.createdAt)
          ? { plan: latestCheckout.plan as Tier, months: latestCheckout.months, createdAt: latestCheckout.createdAt }
          : null;
      const pw = new Map<string, PaywallInterest>();
      for (const h of paywallBy.get(u.id) ?? []) {
        const cur = pw.get(h.feature) ?? { feature: h.feature, requiredTier: h.requiredTier as Tier, hits: 0 };
        cur.hits += h.hits;
        pw.set(h.feature, cur);
      }
      return {
        id: u.id,
        name: u.name,
        email: u.email,
        createdAt: u.createdAt,
        emailVerified: !!u.emailVerifiedAt,
        tier,
        corporate,
        planEndsAt: u.subscription?.currentPeriodEnd ?? null,
        lastSeenAt: new Date(Math.max(...seen.map((d) => d.getTime()))),
        activeDaysLast30: activeBy.get(u.id)?._count._all ?? 0,
        completedLessons: lessonBy.get(u.id)?._count._all ?? 0,
        lastLessonCompletedAt: lessonBy.get(u.id)?._max.completedAt ?? null,
        hasInvestorProfile: !!u.investorProfile,
        referralsMade: u._count.referralsMade,
        paywall: [...pw.values()],
        openCheckout,
        lastPaidAt,
        optedOut: !!u.remindersOptedOutAt,
        hasPushDevice: u._count.deviceTokens > 0,
        history: (nudgesBy.get(u.id) ?? []).map((n) => ({ rule: n.rule, at: n.createdAt })),
        lastLifecycleEmailAt: lifecycleBy.get(u.id) ?? null,
      };
    });
  }

  // ---- the run ---------------------------------------------------------------------------------------------------

  /** 10:00 and 16:00 Nairobi: inside sending hours, away from the 08:00-11:00 lifecycle emails' busiest minute. */
  @Cron('0 10,16 * * *', { timeZone: 'Africa/Nairobi' })
  async scheduledRun() {
    const cfg = await this.getConfig();
    if (!sendsLive(cfg, this.get('REENGAGEMENT_SENDS_ENABLED')).live) return;
    return tracked(this.monitor, 'reengagement-run', () => this.run(new Date()), (r) => `${r.nudged} nudged, ${r.heldBack} held back, ${r.failed} failed`);
  }

  /**
   * Decides and (when live and not a preview) sends. A preview never writes anything and never sends, whatever the
   * switches say, so the admin can see who would get what before turning anything on.
   */
  async run(now: Date, opts: { preview?: boolean; limit?: number } = {}): Promise<RunSummary> {
    const cfg = await this.getConfig();
    const gate = sendsLive(cfg, this.get('REENGAGEMENT_SENDS_ENABLED'));
    const preview = opts.preview === true;
    const summary: RunSummary = { live: gate.live && !preview, why: preview ? 'Preview: nothing was sent or saved.' : gate.why, evaluated: 0, matched: 0, nudged: 0, heldBack: 0, failed: 0, byRule: {} };
    if (!preview && !gate.live) return summary;
    if (!preview && !withinSendingHours(now)) {
      summary.live = false;
      summary.why = 'Outside sending hours (08:00 to 20:00 Nairobi).';
      return summary;
    }
    const policy: PolicyConfig = { promotionalAllowed: cfg.promotionalAllowed, disabledRules: cfg.disabledRules, holdoutPct: cfg.holdoutPct };
    const members = await this.loadSnapshots(now);
    summary.evaluated = members.length;
    if (preview) summary.preview = [];
    const limit = opts.limit && opts.limit > 0 ? opts.limit : Infinity;

    for (const m of members) {
      const d = decide(m, now, policy);
      if (d.matched.length > 0) summary.matched++;
      if (d.action !== 'nudge') continue;
      if (summary.nudged + summary.heldBack + summary.failed >= limit) break;
      const bucket = (summary.byRule[d.match.rule] ??= { nudged: 0, heldBack: 0, failed: 0 });
      if (preview) {
        summary.preview!.push({ userId: m.id, name: m.name, email: m.email, rule: d.match.rule, holdout: d.holdout, subject: composeNudge(d.match, m).subject });
        if (d.holdout) {
          summary.heldBack++;
          bucket.heldBack++;
        } else {
          summary.nudged++;
          bucket.nudged++;
        }
        continue;
      }
      if (d.holdout) {
        await this.prisma.nudgeSend.create({ data: { userId: m.id, rule: d.match.rule, status: 'holdout', channels: [], metadata: d.match.facts as Prisma.InputJsonValue } });
        summary.heldBack++;
        bucket.heldBack++;
        continue;
      }
      const result = await this.deliver(m, d.match, cfg);
      await this.prisma.nudgeSend.create({
        data: { userId: m.id, rule: d.match.rule, status: result.channels.length > 0 ? 'sent' : 'failed', channels: result.channels, reason: result.reason, metadata: d.match.facts as Prisma.InputJsonValue },
      });
      if (result.channels.length > 0) {
        summary.nudged++;
        bucket.nudged++;
      } else {
        summary.failed++;
        bucket.failed++;
      }
    }
    if (!preview) this.logger.log(`Re-engagement run: ${summary.nudged} nudged, ${summary.heldBack} held back, ${summary.failed} failed of ${summary.evaluated} members`);
    return summary;
  }

  /** Sends one nudge on every channel that can reach the member. */
  private async deliver(m: MemberSnapshot, match: RuleMatch, cfg: ReengagementConfig): Promise<{ channels: string[]; reason: string | null }> {
    const msg = composeNudge(match, m);
    const site = this.site();
    const channels: string[] = [];
    const problems: string[] = [];

    if (cfg.emailEnabled && m.emailVerified) {
      const url = trackedUrl(site, msg.button.path, match.rule, 'email');
      const opt = this.optOutParts(m.id);
      try {
        const res = await this.brevo.sendTransactional({
          to: { email: m.email, name: m.name },
          subject: msg.subject,
          htmlContent: renderEmailHtml({ heading: msg.heading, bodyHtml: msg.paragraphs, button: { label: msg.button.label, url }, footNoteHtml: opt.footNoteHtml, siteUrl: site }),
          textContent: renderEmailText({ heading: msg.heading, bodyText: msg.paragraphs, button: { label: msg.button.label, url }, footNoteText: opt.footNoteText, siteUrl: site }),
          tags: [`reengage-${match.rule}`],
          headers: opt.headers,
        });
        if (res.sent) channels.push('email');
        else problems.push(`email: ${res.reason}`);
      } catch (err) {
        problems.push(`email: ${(err as Error).message}`);
      }
    } else if (cfg.emailEnabled) {
      problems.push('email: address not confirmed');
    }

    if (cfg.pushEnabled && m.hasPushDevice && this.push?.enabled) {
      await this.push.notifyUser(m.id, { type: 'REENGAGE', title: msg.push.title, body: msg.push.body, route: msg.appRoute });
      channels.push('push');
    }

    // The notification bell is open to paying members only (the notifications API needs Intermediary).
    if (cfg.inAppEnabled && m.tier !== 'free') {
      try {
        await this.prisma.notification.create({ data: { userId: m.id, type: 'REENGAGE', title: msg.push.title, body: msg.push.body, link: trackedUrl('', msg.button.path, match.rule, 'in_app') } });
        channels.push('in_app');
      } catch (err) {
        problems.push(`in_app: ${(err as Error).message}`);
      }
    }
    return { channels, reason: problems.length ? problems.join('; ').slice(0, 500) : null };
  }

  // ---- what the admin page reads ---------------------------------------------------------------------------------

  /** How many members each rule matches right now, and how many could actually be nudged after caps and opt-outs. */
  async segmentSizes(now = new Date()) {
    const cfg = await this.getConfig();
    const policy: PolicyConfig = { promotionalAllowed: true, disabledRules: [], holdoutPct: cfg.holdoutPct };
    const members = await this.loadSnapshots(now);
    const sizes: Record<string, { matching: number; reachableNow: number }> = Object.fromEntries(RULE_KEYS.map((k) => [k, { matching: 0, reachableNow: 0 }]));
    let optedOut = 0;
    for (const m of members) {
      if (m.optedOut) optedOut++;
      for (const x of matchingRules(m, now)) sizes[x.rule].matching++;
      const d = decide(m, now, policy);
      if (d.action === 'nudge') sizes[d.match.rule].reachableNow++;
    }
    return { members: members.length, optedOut, sizes };
  }

  /** Results over the last `days` days: what nudged and held-back members did next, per rule, with revenue. */
  async overview(days = 30, now = new Date()) {
    const span = Math.min(Math.max(Math.floor(days) || 30, 1), 180);
    const since = new Date(now.getTime() - span * DAY);
    const decisions = await this.prisma.nudgeSend.findMany({ where: { createdAt: { gte: since } }, select: { userId: true, rule: true, status: true, createdAt: true, channels: true } });
    const userIds = [...new Set(decisions.map((d) => d.userId))];
    const until = new Date(now.getTime() + DAY);
    const [days_, paystack, play] = userIds.length
      ? await Promise.all([
          this.prisma.activityDay.findMany({ where: { userId: { in: userIds }, lastSeenAt: { gt: since, lte: until } }, select: { userId: true, lastSeenAt: true } }),
          this.prisma.processedPayment.findMany({ where: { userId: { in: userIds }, appliedAt: { gt: since } }, select: { userId: true, plan: true, months: true, appliedAt: true } }),
          this.prisma.playPurchase.findMany({ where: { userId: { in: userIds }, createdAt: { gt: since } }, select: { userId: true, tier: true, createdAt: true } }),
        ])
      : [[], [], []];
    const visits = new Map<string, Date[]>();
    for (const v of days_) visits.set(v.userId, [...(visits.get(v.userId) ?? []), v.lastSeenAt]);
    const payments: Payment[] = [
      ...paystack.map((p) => ({
        userId: p.userId,
        at: p.appliedAt,
        amountKes: PLAN_PRICES[p.plan as SubscriptionPlan] ? computeAmountKobo(p.plan as SubscriptionPlan, (VALID_MONTHS.includes(p.months as BillingMonths) ? p.months : 1) as BillingMonths) / 100 : 0,
      })),
      ...play.map((p) => ({ userId: p.userId, at: p.createdAt, amountKes: (PLAN_PRICES[p.tier as SubscriptionPlan] ?? 0) / 100 })),
    ];
    const outcomes = summarizeOutcomes(decisions, visits, payments);
    const channels: Record<string, number> = {};
    for (const d of decisions) for (const c of d.channels) channels[c] = (channels[c] ?? 0) + 1;
    const daily = new Map<string, { day: string; nudged: number; heldBack: number }>();
    for (const d of decisions) {
      const day = nairobiYmd(d.createdAt);
      const row = daily.get(day) ?? { day, nudged: 0, heldBack: 0 };
      if (d.status === 'sent') row.nudged++;
      if (d.status === 'holdout') row.heldBack++;
      daily.set(day, row);
    }
    return {
      days: span,
      returnWindowDays: RETURN_WINDOW_DAYS,
      upgradeWindowDays: UPGRADE_WINDOW_DAYS,
      ...outcomes,
      channels,
      daily: [...daily.values()].sort((a, b) => a.day.localeCompare(b.day)),
    };
  }

  /** The newest decisions, with who they were for. */
  async recent(limit = 50) {
    const rows = await this.prisma.nudgeSend.findMany({
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(Math.floor(limit) || 50, 1), 200),
      include: { user: { select: { name: true, email: true } } },
    });
    return rows.map((r) => ({ id: r.id, at: r.createdAt, rule: r.rule, status: r.status, channels: r.channels, reason: r.reason, userId: r.userId, name: r.user.name, email: r.user.email }));
  }

  /** Why one member would or would not be nudged right now: for checking a specific person from the admin. */
  async explain(userId: string, now = new Date()) {
    const [m] = await this.loadSnapshots(now, [userId]);
    if (!m) throw new BadRequestException('No member with that id');
    const cfg = await this.getConfig();
    const d = decide(m, now, { promotionalAllowed: cfg.promotionalAllowed, disabledRules: cfg.disabledRules, holdoutPct: cfg.holdoutPct });
    return { member: { id: m.id, name: m.name, tier: m.tier, lastSeenAt: m.lastSeenAt, optedOut: m.optedOut }, matches: matchingRules(m, now), blockedBy: capReason(m, now), decision: d };
  }
}

function group<T>(rows: T[], key: (r: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const r of rows) {
    const k = key(r);
    const list = out.get(k);
    if (list) list.push(r);
    else out.set(k, [r]);
  }
  return out;
}
