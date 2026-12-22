import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { nairobiYmd } from '../activity/activity.service';
import { PAID_FEATURES } from './messages';

/**
 * Records the two behaviours the site did not keep before: a checkout that was started, and a refusal at a paid-only
 * feature. Called from the payments service, the tier guard and the premium-lesson check. Never throws: recording a
 * signal must not break the request that produced it.
 */
@Injectable()
export class ReengagementSignalsService {
  private readonly logger = new Logger(ReengagementSignalsService.name);
  /** Per process, one write per member, feature and day is enough; repeated refusals in a session just bump a counter. */
  private readonly recent = new Map<string, number>();

  constructor(private prisma: PrismaService) {}

  async recordCheckout(input: { userId: string; reference: string; plan: string; months: number; amountKes: number }): Promise<void> {
    if (!input.reference) return;
    try {
      await this.prisma.checkoutAttempt.upsert({
        where: { reference: input.reference },
        create: input,
        update: {},
      });
    } catch (err) {
      this.logger.warn(`Could not record checkout ${input.reference}: ${(err as Error).message}`);
    }
  }

  /** The tier guard names a feature by the first part of the API path; only known paid features count. */
  static featureFromPath(path: string | undefined): string | null {
    const seg = (path ?? '').split('?')[0].replace(/^\/+/, '').split('/')[0];
    return seg && Object.prototype.hasOwnProperty.call(PAID_FEATURES, seg) ? seg : null;
  }

  async recordPaywallHit(userId: string | undefined, feature: string | null, requiredTier: string, now = new Date()): Promise<void> {
    if (!userId || !feature || !['intermediary', 'premium'].includes(requiredTier)) return;
    const day = nairobiYmd(now);
    const key = `${userId}|${feature}|${day}`;
    const last = this.recent.get(key);
    if (last !== undefined && now.getTime() - last < 10 * 60_000) return;
    if (this.recent.size > 5000) this.recent.clear();
    this.recent.set(key, now.getTime());
    try {
      await this.prisma.paywallHit.upsert({
        where: { userId_feature_day: { userId, feature, day } },
        create: { userId, feature, requiredTier, day, createdAt: now, lastAt: now },
        update: { hits: { increment: 1 }, lastAt: now },
      });
    } catch (err) {
      this.recent.delete(key);
      this.logger.warn(`Could not record a paywall hit for ${userId}: ${(err as Error).message}`);
    }
  }
}

/** Global so the auth, payments and ebook modules can record signals without importing the whole engine. */
@Global()
@Module({
  providers: [ReengagementSignalsService],
  exports: [ReengagementSignalsService],
})
export class ReengagementSignalsModule {}
