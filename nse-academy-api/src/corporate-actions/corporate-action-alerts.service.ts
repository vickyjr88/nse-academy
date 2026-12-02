import { Injectable, Logger, Optional } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { BrevoService } from '../brevo/brevo.service';
import { JobMonitorService } from '../monitoring/job-monitor.service';
import { tracked } from '../monitoring/track';
import { escapeHtml, renderEmailHtml, renderEmailText } from '../brevo/email-template';
import { eatDayBounds } from '../reports/report-helpers';
import { publicSiteUrl } from '../site-url';
import { AlertKind, KIND_LABEL, Kind, alertDue, daysBetween, formatDay } from './corporate-actions';

export interface AlertRun {
  actions: number;
  considered: number;
  sent: number;
  blocked: number;
  failed: number;
}

export const summarizeAlerts = (r: AlertRun) => `${r.sent} sent, ${r.blocked} blocked, ${r.failed} failed, for ${r.actions} announcement${r.actions === 1 ? '' : 's'}`;

/**
 * Reminds members, before the register closes, about announcements for stocks they follow or hold. Each member hears
 * about each announcement at most once a week-reminder and once a last-day reminder, and a member is marked told only
 * when the email really went, so a failed one is tried again the next morning.
 */
@Injectable()
export class CorporateActionAlertsService {
  private readonly logger = new Logger(CorporateActionAlertsService.name);

  constructor(
    private prisma: PrismaService,
    private brevo: BrevoService,
    private config: ConfigService,
    @Optional() private monitor?: JobMonitorService,
  ) {}

  @Cron('20 8 * * *', { timeZone: 'Africa/Nairobi' })
  async handleDaily() {
    const out = await tracked(this.monitor, 'corporate-action-alerts', () => this.run(), summarizeAlerts);
    this.logger.log(`Corporate action alerts: ${summarizeAlerts(out)}`);
  }

  async run(now = new Date()): Promise<AlertRun> {
    const today = eatDayBounds(now, 0).ymd;
    const end = new Date(`${today}T00:00:00Z`);
    end.setUTCDate(end.getUTCDate() + 7);
    const actions = await this.prisma.corporateAction.findMany({ where: { status: 'published', booksCloseOn: { gte: new Date(`${today}T00:00:00Z`), lte: end } } });
    const out: AlertRun = { actions: 0, considered: 0, sent: 0, blocked: 0, failed: 0 };
    const web = publicSiteUrl((k) => this.config.get<string>(k));

    for (const action of actions) {
      const books = action.booksCloseOn!.toISOString().slice(0, 10);
      const kind = alertDue(books, today);
      if (!kind) continue;
      out.actions++;

      // Members who follow it or hold it, with a confirmed address, who have not opted out of market emails.
      const users = await this.prisma.user.findMany({
        where: {
          emailVerifiedAt: { not: null },
          digestOptedOutAt: null,
          OR: [{ watchlist: { some: { ticker: action.ticker } } }, { holdings: { some: { ticker: action.ticker, quantity: { gt: 0 } } } }],
          NOT: { id: { in: (await this.prisma.corporateActionAlert.findMany({ where: { actionId: action.id, kind }, select: { userId: true } })).map((a) => a.userId) } },
        },
        select: { id: true, email: true, name: true },
      });
      out.considered += users.length;

      const days = daysBetween(today, books);
      const kindLabel = KIND_LABEL[(action.kind as Kind) in KIND_LABEL ? (action.kind as Kind) : 'OTHER'];
      for (const u of users) {
        const first = (u.name || '').trim().split(/\s+/)[0] || 'there';
        const when = days <= 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
        const lines = [
          `${action.headline}.`,
          `The register closes ${when}, on ${formatDay(books)}. You need to be a shareholder by then to qualify.`,
          action.paymentOn ? `Payment is due on ${formatDay(action.paymentOn.toISOString().slice(0, 10))}.` : '',
          'NSE trades settle in three trading days, so a share bought only a day or two before the register closes may not count. Check the company\'s own announcement for the exact last day.',
        ].filter(Boolean);
        const manage = `${web}/dashboard/watchlist`;
        const result = await this.brevo.sendTransactional({
          to: { email: u.email, name: u.name },
          subject: `${action.ticker}: register closes ${days <= 0 ? 'today' : days === 1 ? 'tomorrow' : formatDay(books)}`,
          htmlContent: renderEmailHtml({
            eyebrow: `${kindLabel} alert - ${action.ticker}`,
            heading: action.headline,
            bodyHtml: [`Hi ${escapeHtml(first)},`, ...lines.map((l) => escapeHtml(l))],
            button: action.sourceUrl ? { label: 'Read the announcement', url: action.sourceUrl } : { label: `See ${action.ticker}`, url: `${web}/companies/${action.ticker}` },
            footNoteHtml: `You get this because you follow or hold ${escapeHtml(action.ticker)}. <a href="${manage}" style="color:#047857;">Change the stocks you follow</a>. Educational content only, not investment advice.`,
            siteUrl: web,
          }),
          textContent: renderEmailText({ heading: action.headline, bodyText: [`Hi ${first},`, ...lines, `Change the stocks you follow: ${manage}`], siteUrl: web }),
          tags: ['corporate-action-alert'],
        });
        if (result.sent) {
          await this.prisma.corporateActionAlert.create({ data: { actionId: action.id, userId: u.id, kind: kind as AlertKind } }).catch(() => undefined);
          out.sent++;
        } else if (result.blocked) out.blocked++;
        else {
          out.failed++;
          this.logger.warn(`Alert for ${action.ticker} to ${u.id} not sent: ${result.reason}`);
        }
      }
    }
    return out;
  }
}
