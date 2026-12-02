import { Injectable, Logger, Optional } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { BrevoService } from '../brevo/brevo.service';
import { AdminNotifierService } from '../admin-notifier/admin-notifier.service';
import { SocialPostService } from '../marketing/social-post.service';
import { JobMonitorService } from '../monitoring/job-monitor.service';
import { tracked } from '../monitoring/track';
import { loadSessionState } from '../market-data/price-history';
import { eatDayBounds } from '../reports/report-helpers';
import { Finding, TokenFacts, alertSubject, creditFindings, digestFindings, renderFindings, reportFindings, tokenFindings } from './findings';

const WATCHED = ['facebook', 'instagram', 'threads', 'tiktok'];

/**
 * Looks at the things that fail quietly and emails the admin only when one needs attention: social tokens that fail or
 * are about to end, email sends running short for the digest, a report that was held, a digest that did not go out.
 * Every check is read-only. A healthy day sends nothing.
 */
@Injectable()
export class HealthWatchService {
  private readonly logger = new Logger(HealthWatchService.name);

  constructor(
    private prisma: PrismaService,
    private brevo: BrevoService,
    private social: SocialPostService,
    private notifier: AdminNotifierService,
    @Optional() private monitor?: JobMonitorService,
  ) {}

  @Cron('10 8 * * *', { timeZone: 'Africa/Nairobi' })
  async morning() {
    await this.run('tokens', () => this.tokens());
  }

  /** Before the 21:20 digest, while there is still time to buy more sends. */
  @Cron('30 20 * * 1-5', { timeZone: 'Africa/Nairobi' })
  async beforeDigest() {
    await this.run('email allowance', () => this.credits());
  }

  @Cron('10 21 * * 1-5', { timeZone: 'Africa/Nairobi' })
  async afterReport() {
    await this.run('report', () => this.report());
  }

  @Cron('40 21 * * 1-5', { timeZone: 'Africa/Nairobi' })
  async afterDigest() {
    await this.run('digest', () => this.digest());
  }

  private async run(what: string, check: () => Promise<Finding[]>): Promise<Finding[]> {
    return tracked(
      this.monitor,
      'health-watch',
      async () => {
        let findings: Finding[] = [];
        try {
          findings = await check();
        } catch (err) {
          // A check that cannot run is itself worth knowing about, but must never throw into the scheduler.
          findings = [{ level: 'warn', title: `The ${what} check could not run`, detail: (err as Error).message, action: 'Look at the API logs.' }];
        }
        await this.send(findings);
        return findings;
      },
      (f) => (f.length ? `${what}: ${f.length} to look at` : `${what}: all well`),
    );
  }

  async send(findings: Finding[]): Promise<void> {
    if (findings.length === 0) return;
    const { rawHtml, text } = renderFindings(findings);
    await this.notifier.notify({
      subject: alertSubject(findings),
      eyebrow: 'Health watch',
      heading: findings.length === 1 ? findings[0].title : `${findings.length} things need a look`,
      rawHtml,
      bodyText: text,
      button: { label: 'Open system health', url: this.notifier.adminUrl('system') },
      tags: ['health-watch'],
    });
  }

  async tokens(now = new Date()): Promise<Finding[]> {
    const rows = await this.prisma.socialMediaCredential.findMany({ where: { platform: { in: WATCHED }, isActive: true }, select: { id: true, platform: true, accountName: true, isActive: true, expiresAt: true } });
    const facts: TokenFacts[] = [];
    for (const r of rows) {
      let test: TokenFacts['test'] = null;
      try {
        test = await this.social.testCredentials(r.id);
      } catch (err) {
        test = { success: false, message: (err as Error).message };
      }
      facts.push({ ...r, test });
    }
    return tokenFindings(facts, now);
  }

  async credits(): Promise<Finding[]> {
    const today = eatDayBounds(new Date(), 0).ymd;
    const [remaining, due] = await Promise.all([
      this.brevo.remainingSends(),
      this.prisma.user.count({ where: { digestEnabled: true, digestOptedOutAt: null, OR: [{ digestLastSentOn: null }, { digestLastSentOn: { not: today } }] } }),
    ]);
    return creditFindings(remaining, due);
  }

  async report(now = new Date()): Promise<Finding[]> {
    const today = eatDayBounds(now, 0).ymd;
    const [row, state] = await Promise.all([
      this.prisma.marketReport.findUnique({ where: { sessionDate: today }, select: { status: true } }),
      loadSessionState(this.prisma, today),
    ]);
    return reportFindings(state, row?.status === 'published', today);
  }

  async digest(now = new Date()): Promise<Finding[]> {
    const start = eatDayBounds(now, 0).start;
    const run = await this.prisma.jobRun.findFirst({ where: { job: 'market-digest', startedAt: { gte: start } }, orderBy: { startedAt: 'desc' }, select: { ok: true, summary: true, error: true } });
    // No run at all is already covered by the report check: no report, no digest.
    return digestFindings(run);
  }
}
