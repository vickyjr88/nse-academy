import { BadRequestException, ForbiddenException, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { createHash } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { JobMonitorService } from '../monitoring/job-monitor.service';
import { tracked } from '../monitoring/track';
import { GooglePlayClient, PlayProductResource } from '../google-play/google-play.client';
import { playAccountId } from '../google-play/play-account';
import { EbookService } from './ebook.service';

export interface PlayEbookResult {
  /**
   * owned: the buyer has it. pending: Play is still waiting for the money. duplicate: they already had it, so this payment is
   * left unacknowledged and Google refunds it. cancelled: the purchase was cancelled or refunded.
   * The app tells Play the purchase was delivered only for `owned`.
   */
  status: 'owned' | 'pending' | 'duplicate' | 'cancelled';
  productId: string;
}

/** Our reference for a Play sale: stable for a token, and short enough to read in the admin lists. */
export const playReference = (purchaseToken: string) => `play:${createHash('sha256').update(purchaseToken).digest('hex').slice(0, 40)}`;

/**
 * Ebooks and course add-ons bought inside the Android app with Google Play one-off products. Nothing the app says is
 * trusted except the purchase token, which Google checks; ownership is the same EbookPurchase row a web sale writes, so
 * the library, downloads and lessons work the same on both.
 */
@Injectable()
export class EbookPlayService {
  private readonly logger = new Logger(EbookPlayService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly google: GooglePlayClient,
    private readonly ebooks: EbookService,
    @Optional() private readonly monitor?: JobMonitorService,
  ) {}

  async verify(userId: string, purchaseToken: string, playProductId: string): Promise<PlayEbookResult> {
    if (!purchaseToken || typeof purchaseToken !== 'string') throw new BadRequestException('purchaseToken is required');
    if (!playProductId || typeof playProductId !== 'string') throw new BadRequestException('playProductId is required');

    const known = await this.prisma.playProductPurchase.findUnique({ where: { purchaseToken } });
    if (known && known.userId !== userId) throw new ForbiddenException('This purchase belongs to another account');

    const product = await this.prisma.ebookProduct.findUnique({ where: { playProductId } });
    if (!product) throw new BadRequestException('This purchase is not an NSE Academy ebook');
    if (known && known.productId !== product.id) throw new BadRequestException('This purchase is for a different ebook');
    // A refunded purchase stays refunded, whatever a later read of the token says.
    if (known?.state === 'VOIDED') return { status: 'cancelled', productId: product.id };

    let remote: PlayProductResource;
    try {
      remote = await this.google.getProduct(playProductId, purchaseToken);
    } catch (e) {
      if ((e as any).status === 404 || (e as any).status === 400) throw new BadRequestException('Google Play does not recognise this purchase');
      throw e;
    }
    const owner = remote.obfuscatedExternalAccountId;
    if (owner && owner !== playAccountId(this.config, userId)) throw new ForbiddenException('This purchase was made for another account');

    return this.apply(userId, purchaseToken, playProductId, product, remote);
  }

  /** Re-reads one purchase from Google (a Play notification, or the daily job) and applies the result. */
  async syncToken(purchaseToken: string): Promise<void> {
    const row = await this.prisma.playProductPurchase.findUnique({ where: { purchaseToken } });
    if (!row || row.state === 'VOIDED') return;
    const product = await this.prisma.ebookProduct.findUnique({ where: { id: row.productId } });
    if (!product) return;
    const remote = await this.google.getProduct(row.playProductId, purchaseToken);
    await this.apply(row.userId, purchaseToken, row.playProductId, product, remote);
  }

  /** Takes back anything Google says was refunded or charged back. */
  async revokeVoided(): Promise<number> {
    if (!this.google.enabled) return 0;
    const voided = await this.google.voidedProducts();
    if (voided.length === 0) return 0;
    const rows = await this.prisma.playProductPurchase.findMany({
      where: { purchaseToken: { in: voided.map((v) => v.purchaseToken) }, state: { not: 'VOIDED' } },
    });
    for (const row of rows) {
      await this.revoke(row.purchaseToken, 'VOIDED');
      this.logger.log(`Play refunded product ${row.productId} for user ${row.userId}; access removed`);
    }
    return rows.length;
  }

  /** Safety net for missed notifications: refunds, and slow payments that have since cleared. */
  @Cron('45 5 * * *')
  async syncDaily() {
    return tracked(this.monitor, 'play-ebook-sync', async () => {
      if (!this.google.enabled) return;
      await this.revokeVoided();
      const waiting = await this.prisma.playProductPurchase.findMany({ where: { state: 'PENDING' }, take: 500 });
      for (const row of waiting) {
        try {
          await this.syncToken(row.purchaseToken);
        } catch (e) {
          this.logger.error(`Play ebook sync failed for user ${row.userId}: ${(e as Error).message}`);
        }
      }
    });
  }

  private async apply(
    userId: string,
    purchaseToken: string,
    playProductId: string,
    product: { id: string; priceKes: number },
    remote: PlayProductResource,
  ): Promise<PlayEbookResult> {
    const state = remote.purchaseState ?? 0;
    const save = (rowState: string, acknowledged: boolean) => {
      const data = { productId: product.id, playProductId, orderId: remote.orderId ?? null, state: rowState, acknowledged };
      return this.prisma.playProductPurchase.upsert({ where: { purchaseToken }, create: { purchaseToken, userId, ...data }, update: data });
    };

    if (state === 1) {
      await save('CANCELED', false);
      await this.prisma.ebookPurchase.deleteMany({ where: { reference: playReference(purchaseToken) } });
      return { status: 'cancelled', productId: product.id };
    }
    if (state !== 0) {
      await save('PENDING', false);
      return { status: 'pending', productId: product.id };
    }

    // An earlier Play purchase of the same book may have been refunded without us hearing; settle that first.
    const earlier = await this.prisma.playProductPurchase.findMany({
      where: { userId, productId: product.id, state: 'PURCHASED', purchaseToken: { not: purchaseToken } },
    });
    for (const row of earlier) await this.syncToken(row.purchaseToken).catch(() => undefined);

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new ForbiddenException('No such account');
    const granted = await this.ebooks.grantPlayPurchase({
      userId,
      email: user.email,
      productId: product.id,
      reference: playReference(purchaseToken),
      // A licence tester pays nothing, so their purchase must not count as revenue.
      amountKes: remote.purchaseType === 0 ? 0 : product.priceKes,
    });
    if (granted === 'duplicate') {
      // Not acknowledging it is how Google is told to give the money back.
      await save('DUPLICATE', false);
      this.logger.warn(`User ${userId} paid Play for product ${product.id} they already own; left unacknowledged`);
      return { status: 'duplicate', productId: product.id };
    }

    let acknowledged = remote.acknowledgementState === 1;
    if (!acknowledged) {
      try {
        await this.google.acknowledgeProduct(playProductId, purchaseToken);
        acknowledged = true;
      } catch (e) {
        // The app also acknowledges (completePurchase) and Google keeps three days to get one of them through.
        this.logger.warn(`Could not acknowledge a Play purchase: ${(e as Error).message}`);
      }
    }
    await save('PURCHASED', acknowledged);
    return { status: 'owned', productId: product.id };
  }

  private async revoke(purchaseToken: string, state: string) {
    await this.prisma.ebookPurchase.deleteMany({ where: { reference: playReference(purchaseToken) } });
    await this.prisma.playProductPurchase.update({ where: { purchaseToken }, data: { state } });
  }
}
