import {
  Injectable,
  Optional,
  BadRequestException,
  InternalServerErrorException,
  Logger,
  HttpException,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { computeEffectiveTier, TIER_LEVEL } from '../auth/effective-tier.util';
import { ConfigService } from '@nestjs/config';
import { BrevoService } from '../brevo/brevo.service';
import { PaystackService } from '../paystack/paystack.service';
import { renderEmailHtml, renderEmailText } from '../brevo/email-template';
import { randomBytes } from 'crypto';
import {
  checkoutPathFor,
  MAX_GUEST_DOWNLOADS,
  subscriberAccessProducts,
  tierGrantsAccess,
} from './ebook-access';
import { InitializePurchaseDto } from './dto/initialize-purchase.dto';
import { Prisma } from '@prisma/client';
import { AdminNotifierService } from '../admin-notifier/admin-notifier.service';
import { publicSiteUrl } from '../site-url';
import { CatalogueService, isSellable, type CourseLesson } from './catalogue.service';
import { ReengagementSignalsService } from '../reengagement/signals.service';

export interface EbookPurchaseResult {
  success: true;
  alreadyOwned: boolean;
  type: 'ebook';
  guestToken: string;
  productId: string;
  email: string;
}

/** Paystack took less than the item costs, so nothing is unlocked. */
export class UnderpaidError extends BadRequestException {}

@Injectable()
export class EbookService {
  private readonly logger = new Logger(EbookService.name);
  private readonly paystackSecret: string;

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
    private brevo: BrevoService,
    private paystack: PaystackService,
    private adminNotifier: AdminNotifierService,
    private catalogue: CatalogueService,
    @Optional() private signals?: ReengagementSignalsService,
  ) {
    this.paystackSecret = this.config.get<string>('PAYSTACK_SECRET_KEY')!;
  }

  private webUrl(): string {
    return (
      publicSiteUrl((key) => this.config.get<string>(key))
    );
  }

  private newGuestToken(): string {
    return randomBytes(32).toString('hex');
  }

  private normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  async initializePurchase(
    dto: InitializePurchaseDto,
    authUser?: { id: string; email: string } | null,
  ) {
    const productId = dto.productId;
    const email = this.normalizeEmail(authUser?.email || dto.email || '');
    const userId = authUser?.id ?? null;

    if (!email) {
      throw new BadRequestException(
        'Email is required to start checkout. Pay as a guest or log in.',
      );
    }

    // The price comes from our catalogue, never from the browser.
    const product = await this.catalogue.find(productId);

    if (userId) {
      const sub = await this.prisma.subscription.findUnique({
        where: { userId },
      });
      if (
        sub &&
        sub.status === 'active' &&
        tierGrantsAccess(sub.tier, product)
      ) {
        return {
          alreadyIncluded: true,
          alreadyOwned: true,
          message:
            'Your subscription already includes this ebook. Download it from your library.',
        };
      }
    }

    const existing = await this.findExistingPurchase({
      userId,
      email,
      productId,
    });
    if (existing) {
      if (!userId) {
        // Anyone can type an email address, so the download link goes to that inbox, never back to the browser.
        void this.resendEbookEmail(existing.id);
        return {
          alreadyOwned: true,
          productId: existing.productId,
          message:
            'That email already owns this. Check that inbox for the download link, or sign in with it to download.',
        };
      }
      if (userId && !existing.userId) {
        await this.prisma.ebookPurchase.update({
          where: { id: existing.id },
          data: { userId },
        });
      }
      return {
        alreadyOwned: true,
        guestToken: existing.guestToken,
        productId: existing.productId,
        email: existing.email,
        message: 'You already own this ebook.',
      };
    }

    if (!product || !isSellable(product)) {
      throw new NotFoundException('That ebook is not on sale.');
    }
    const priceKes = product.priceKes;

    const json = await this.paystack.initializeTransaction({
      email,
      amountKobo: priceKes * 100,
      callbackUrl: `${this.webUrl()}/payment/callback`,
      metadata: {
        type: 'ebook',
        userId,
        productId,
        price_kes: priceKes,
        price_sig: this.catalogue.signPrice(productId, priceKes, email),
        email,
        name: dto.name || undefined,
        guest: !userId,
      },
    });
    if (!json.status) {
      throw new BadRequestException(json.message || 'Payment init failed');
    }
    return json.data;
  }

  /**
   * Verify a Paystack reference and fulfill the ebook purchase. Works for both
   * authenticated users and guests (userId may be null).
   */
  async verifyAndActivate(
    reference: string,
    userId?: string | null,
  ): Promise<EbookPurchaseResult> {
    if (!reference) throw new BadRequestException('reference is required');

    const json = await this.verifyPaystack(reference);
    const meta = json.data?.metadata ?? {};
    const productId: string | undefined = meta.productId;
    const priceKes: number = Number(meta.price_kes ?? 0);
    const metaUserId: string | null = meta.userId || null;
    const email = this.normalizeEmail(
      meta.email || json.data?.customer?.email || '',
    );

    if (!productId) {
      throw new BadRequestException('No product ID found in payment metadata');
    }
    if (!email) {
      throw new BadRequestException('No email found on this payment');
    }
    if (metaUserId && userId && metaUserId !== userId) {
      throw new BadRequestException('Reference does not belong to this user');
    }

    return this.fulfillEbookPayment({
      reference,
      productId,
      priceKes,
      email,
      userId: userId || metaUserId,
      paidKobo: Number(json.data?.amount ?? 0),
      currency: json.data?.currency,
      priceSig: meta.price_sig,
    });
  }

  async activateFromWebhook(params: {
    userId?: string | null;
    email: string;
    productId: string;
    reference: string;
    priceKes: number;
    paidKobo: number;
    currency?: string;
    priceSig?: string;
  }): Promise<EbookPurchaseResult | void> {
    if (!params.productId) {
      this.logger.error('Ebook webhook missing productId');
      return;
    }
    const email = this.normalizeEmail(params.email || '');
    if (!email) {
      this.logger.error('Ebook webhook missing email');
      return;
    }
    try {
      return await this.fulfillEbookPayment({ ...params, email });
    } catch (err) {
      // Paystack would only retry the same short payment; the admin has been told.
      if (err instanceof UnderpaidError) return;
      throw err;
    }
  }

  async fulfillEbookPayment(params: {
    reference: string;
    productId: string;
    priceKes: number;
    email: string;
    userId?: string | null;
    paidKobo: number;
    currency?: string;
    priceSig?: string;
  }): Promise<EbookPurchaseResult> {
    const email = this.normalizeEmail(params.email);
    let userId = params.userId || null;

    if (!userId) {
      const user = await this.prisma.user.findFirst({
        where: { email: { equals: email, mode: 'insensitive' } },
      });
      if (user) userId = user.id;
    }

    const existingByRef = await this.prisma.ebookPurchase.findUnique({
      where: { reference: params.reference },
    });
    if (existingByRef) {
      if (userId && !existingByRef.userId) {
        await this.prisma.ebookPurchase.update({
          where: { id: existingByRef.id },
          data: { userId },
        });
      }
      void this.ensureEbookEmailed(existingByRef.id);
      return {
        success: true,
        alreadyOwned: true,
        type: 'ebook',
        guestToken: existingByRef.guestToken,
        productId: existingByRef.productId,
        email: existingByRef.email,
      };
    }

    const existingByOwner = await this.findExistingPurchase({
      userId,
      email,
      productId: params.productId,
    });
    if (existingByOwner) {
      if (userId && !existingByOwner.userId) {
        await this.prisma.ebookPurchase.update({
          where: { id: existingByOwner.id },
          data: { userId },
        });
      }
      void this.ensureEbookEmailed(existingByOwner.id);
      return {
        success: true,
        alreadyOwned: true,
        type: 'ebook',
        guestToken: existingByOwner.guestToken,
        productId: existingByOwner.productId,
        email: existingByOwner.email,
      };
    }

    const amountKes = await this.assertPaidInFull({ ...params, email });

    const guestToken = this.newGuestToken();
    let purchase;
    try {
      purchase = await this.prisma.ebookPurchase.create({
        data: {
          userId,
          email,
          productId: params.productId,
          reference: params.reference,
          amountKes,
          guestToken,
        },
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        const raced = await this.prisma.ebookPurchase.findFirst({
          where: {
            OR: [
              { reference: params.reference },
              { email, productId: params.productId },
            ],
          },
        });
        if (raced) {
          void this.ensureEbookEmailed(raced.id);
          return {
            success: true,
            alreadyOwned: true,
            type: 'ebook',
            guestToken: raced.guestToken,
            productId: raced.productId,
            email: raced.email,
          };
        }
      }
      throw err;
    }

    this.logger.log(
      `Product ${params.productId} purchased by ${email}${userId ? ` (user ${userId})` : ' (guest)'} - ref ${params.reference}`,
    );
    void this.adminNotifier.paymentReceived({
      kind: 'Ebook',
      summary: `Ebook purchase`,
      customer: userId ? `${email} (account)` : `${email} (guest)`,
      amountKes: purchase.amountKes,
      reference: params.reference,
      adminPath: `ebook-purchases/${purchase.id}`,
    });
    void this.ensureEbookEmailed(purchase.id);
    return {
      success: true,
      alreadyOwned: false,
      type: 'ebook',
      guestToken: purchase.guestToken,
      productId: purchase.productId,
      email: purchase.email,
    };
  }

  /**
   * Record an ebook paid for through Google Play, after Google has confirmed it. `duplicate` means the person already
   * had it, so the caller must not accept the money.
   */
  async grantPlayPurchase(params: {
    userId: string;
    email: string;
    productId: string;
    reference: string;
    amountKes: number;
  }): Promise<'granted' | 'already' | 'duplicate'> {
    const { userId, productId, reference, amountKes } = params;
    const email = this.normalizeEmail(params.email);
    await this.claimPurchasesForEmail(userId, email);

    const byRef = await this.prisma.ebookPurchase.findUnique({ where: { reference } });
    if (byRef) return byRef.userId === userId ? 'already' : 'duplicate';
    if (await this.findExistingPurchase({ userId, email, productId })) return 'duplicate';

    let purchase;
    try {
      purchase = await this.prisma.ebookPurchase.create({
        data: { userId, email, productId, reference, amountKes, guestToken: this.newGuestToken() },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const raced = await this.prisma.ebookPurchase.findUnique({ where: { reference } });
        return raced ? 'already' : 'duplicate';
      }
      throw err;
    }

    this.logger.log(`Product ${productId} bought through Google Play by user ${userId} - ref ${reference}`);
    void this.adminNotifier.paymentReceived({
      kind: 'Ebook',
      summary: 'Ebook purchase (Google Play)',
      customer: `${email} (account)`,
      amountKes,
      reference,
      adminPath: `ebook-purchases/${purchase.id}`,
    });
    void this.ensureEbookEmailed(purchase.id);
    return 'granted';
  }

  /**
   * Attach any guest purchases for this email to the newly authenticated user.
   * Safe to call on every login / register / status fetch.
   */
  async claimPurchasesForEmail(userId: string, email: string): Promise<number> {
    const normalized = this.normalizeEmail(email);
    const guests = await this.prisma.ebookPurchase.findMany({
      where: { email: normalized, userId: null },
    });
    let claimed = 0;
    for (const guest of guests) {
      const owned = await this.prisma.ebookPurchase.findUnique({
        where: { userId_productId: { userId, productId: guest.productId } },
      });
      if (owned) {
        if (owned.id !== guest.id) {
          await this.prisma.ebookPurchase.delete({ where: { id: guest.id } });
        }
        continue;
      }
      await this.prisma.ebookPurchase.update({
        where: { id: guest.id },
        data: { userId },
      });
      claimed += 1;
    }
    if (claimed > 0) {
      this.logger.log(
        `Claimed ${claimed} guest ebook purchase(s) for user ${userId}`,
      );
    }
    return claimed;
  }

  /**
   * Download an ebook file.
   * Access is granted if:
   *  - The user has purchased the ebook, OR
   *  - The user's subscription tier grants access to this product.
   * Unpaid requests return 403 with a checkout path - never a generic error.
   */
  async download(userId: string, productId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (user) {
      await this.claimPurchasesForEmail(userId, user.email);
    }

    const [purchase, subscription, product] = await Promise.all([
      this.prisma.ebookPurchase.findUnique({
        where: { userId_productId: { userId, productId } },
      }),
      this.prisma.subscription.findUnique({ where: { userId } }),
      this.catalogue.find(productId),
    ]);

    const hasPurchase = !!purchase;
    const hasEligibleSub =
      !!subscription &&
      subscription.status === 'active' &&
      tierGrantsAccess(subscription.tier, product);

    if (!hasPurchase && !hasEligibleSub) {
      throw new HttpException(
        {
          statusCode: HttpStatus.FORBIDDEN,
          code: 'PURCHASE_REQUIRED',
          message: 'Purchase this ebook to download it.',
          productId,
          checkoutPath: checkoutPathFor(productId),
        },
        HttpStatus.FORBIDDEN,
      );
    }

    return this.catalogue.linkFor(productId);
  }

  /** The members-only text of an add-on lesson, for someone who has bought the add-on. */
  async courseLesson(userId: string, lessonDocumentId: string) {
    const lesson = await this.catalogue.courseLesson(lessonDocumentId);
    if (!lesson?.courseDocumentId) throw new NotFoundException('That lesson could not be found.');
    // Only a clear "not an add-on" goes by plan, so a missing answer can never open a paid add-on to subscribers.
    if (lesson.isAddon === false) return this.planLesson(userId, lesson);
    const product = await this.catalogue.findByCourse(lesson.courseDocumentId);
    if (!product) throw new NotFoundException('That lesson is not part of an add-on.');

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (user) await this.claimPurchasesForEmail(userId, user.email);
    const [purchase, subscription] = await Promise.all([
      this.prisma.ebookPurchase.findUnique({
        where: { userId_productId: { userId, productId: product.id } },
      }),
      this.prisma.subscription.findUnique({ where: { userId } }),
    ]);
    const bySubscription =
      subscription?.status === 'active' && tierGrantsAccess(subscription.tier, product);
    if (!purchase && !bySubscription) {
      throw new HttpException(
        {
          statusCode: HttpStatus.FORBIDDEN,
          code: 'PURCHASE_REQUIRED',
          message: 'Buy this course add-on to read the lesson.',
          productId: product.id,
          checkoutPath: checkoutPathFor(product.id),
        },
        HttpStatus.FORBIDDEN,
      );
    }
    return { title: lesson.title, body: lesson.membersBody };
  }

  /** A premium lesson of a course that comes with a plan: the reader's plan decides, as for every paid feature. */
  private async planLesson(userId: string, lesson: CourseLesson) {
    if (!lesson.isPremium) throw new NotFoundException('That lesson has no members-only text.');
    const requiredTier = lesson.tier === 'intermediary' ? 'intermediary' : 'premium';
    const { effectiveTier } = await computeEffectiveTier(this.prisma, userId);
    if (TIER_LEVEL[effectiveTier] < TIER_LEVEL[requiredTier]) {
      void this.signals?.recordPaywallHit(userId, `lesson:${lesson.documentId}`, requiredTier);
      throw new HttpException(
        {
          statusCode: HttpStatus.FORBIDDEN,
          code: 'TIER_REQUIRED',
          message: `This lesson requires the ${requiredTier} plan.`,
          requiredTier,
          currentTier: effectiveTier,
        },
        HttpStatus.FORBIDDEN,
      );
    }
    // Null for a lesson so short that the public text is all of it.
    return { title: lesson.title, body: lesson.membersBody ?? null };
  }

  async getGuestAccessInfo(token: string) {
    if (!token) throw new BadRequestException('token is required');
    const purchase = await this.prisma.ebookPurchase.findUnique({
      where: { guestToken: token },
    });
    if (!purchase) {
      throw new NotFoundException(
        'This download link is invalid or has expired.',
      );
    }
    const limitReached = purchase.downloadCount >= MAX_GUEST_DOWNLOADS;
    return {
      valid: true,
      limitReached,
      productId: purchase.productId,
      email: purchase.email,
      downloadCount: purchase.downloadCount,
      maxDownloads: MAX_GUEST_DOWNLOADS,
      remainingDownloads: Math.max(
        0,
        MAX_GUEST_DOWNLOADS - purchase.downloadCount,
      ),
    };
  }

  async downloadByGuestToken(token: string): Promise<
    Record<string, unknown> & {
      productId: string;
      email: string;
      downloadCount: number;
      maxDownloads: number;
      remainingDownloads: number;
    }
  > {
    if (!token) throw new BadRequestException('token is required');
    const purchase = await this.prisma.ebookPurchase.findUnique({
      where: { guestToken: token },
    });
    if (!purchase) {
      throw new NotFoundException(
        'This download link is invalid or has expired.',
      );
    }

    if (purchase.downloadCount >= MAX_GUEST_DOWNLOADS) {
      throw this.downloadLimitError(purchase);
    }

    // Claim the slot atomically: updateMany with the count guard means two
    // concurrent requests on the same link can never both pass the limit.
    const claimed = await this.prisma.ebookPurchase.updateMany({
      where: {
        id: purchase.id,
        downloadCount: { lt: MAX_GUEST_DOWNLOADS },
      },
      data: {
        downloadCount: { increment: 1 },
        downloadedAt: new Date(),
      },
    });
    if (claimed.count === 0) {
      throw this.downloadLimitError({
        ...purchase,
        downloadCount: MAX_GUEST_DOWNLOADS,
      });
    }

    const downloadCount = purchase.downloadCount + 1;

    let file: object;
    try {
      file = await this.catalogue.linkFor(purchase.productId);
    } catch (err) {
      // The file never reached the buyer - give the slot back rather than
      // charging them a download for our own outage.
      await this.prisma.ebookPurchase
        .update({
          where: { id: purchase.id },
          data: { downloadCount: { decrement: 1 } },
        })
        .catch(() => undefined);
      throw err;
    }

    this.logger.log(
      `Guest download ${downloadCount}/${MAX_GUEST_DOWNLOADS} for ${purchase.email} - product ${purchase.productId}`,
    );

    return {
      ...file,
      productId: purchase.productId,
      email: purchase.email,
      downloadCount,
      maxDownloads: MAX_GUEST_DOWNLOADS,
      remainingDownloads: Math.max(0, MAX_GUEST_DOWNLOADS - downloadCount),
    };
  }

  private downloadLimitError(purchase: {
    productId: string;
    email: string;
    downloadCount: number;
  }): HttpException {
    return new HttpException(
      {
        statusCode: HttpStatus.FORBIDDEN,
        code: 'DOWNLOAD_LIMIT_REACHED',
        message: `This link has reached its limit of ${MAX_GUEST_DOWNLOADS} downloads. Log in - or create a free account - with ${purchase.email} to download your copy anytime.`,
        productId: purchase.productId,
        email: purchase.email,
        downloadCount: purchase.downloadCount,
        maxDownloads: MAX_GUEST_DOWNLOADS,
        remainingDownloads: 0,
      },
      HttpStatus.FORBIDDEN,
    );
  }

  async getStatus(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (user) {
      await this.claimPurchasesForEmail(userId, user.email);
    }

    const [purchases, subscription, books] = await Promise.all([
      this.prisma.ebookPurchase.findMany({
        where: { userId },
        select: { productId: true, purchasedAt: true, guestToken: true },
      }),
      this.prisma.subscription.findUnique({ where: { userId } }),
      this.catalogue.all(),
    ]);

    const tier = subscription?.tier ?? 'free';
    const isActive = subscription?.status === 'active';
    const accessProducts = subscriberAccessProducts(tier, isActive, books);

    // What this person can read, whether or not it is still on sale.
    const owned = new Set([...purchases.map((p) => p.productId), ...accessProducts]);
    const library = books
      .filter((b) => owned.has(b.id))
      .map((b) => ({ id: b.id, name: b.title, thumbnail: b.coverUrl, course_id: b.courseDocumentId }));

    return {
      purchases,
      library,
      subscriptionTier: tier,
      subscriptionActive: isActive,
      // The IDs the subscription includes (possibly none).
      subscriberAccessProducts: accessProducts,
    };
  }

  private async findExistingPurchase(params: {
    userId: string | null;
    email: string;
    productId: string;
  }) {
    if (params.userId) {
      const byUser = await this.prisma.ebookPurchase.findUnique({
        where: {
          userId_productId: {
            userId: params.userId,
            productId: params.productId,
          },
        },
      });
      if (byUser) return byUser;
    }
    return this.prisma.ebookPurchase.findUnique({
      where: {
        email_productId: { email: params.email, productId: params.productId },
      },
    });
  }

  private async verifyPaystack(reference: string) {
    const json = await this.paystack.verifyTransaction(reference);
    if (!json.status || json.data?.status !== 'success') {
      throw new BadRequestException(json.message || 'Payment not confirmed');
    }
    return json;
  }

  private async assertPaidInFull(params: {
    reference: string;
    productId: string;
    priceKes: number;
    email: string;
    paidKobo: number;
    currency?: string;
    priceSig?: string;
  }): Promise<number> {
    const quoted = this.catalogue.isOurPrice(params.priceSig, params.productId, params.priceKes, params.email);
    const required = quoted ? params.priceKes : (await this.catalogue.find(params.productId))?.priceKes;
    const wrongCurrency = Boolean(params.currency) && params.currency !== 'KES';
    if (!required || wrongCurrency || !(params.paidKobo >= required * 100)) {
      const problem = !required
        ? `no such ebook ${params.productId}`
        : `paid ${params.currency ?? 'KES'} ${params.paidKobo / 100}, the price is KES ${required}`;
      this.logger.error(`Ebook payment ${params.reference} refused: ${problem}`);
      void this.adminNotifier.webhookFailed({
        reference: params.reference,
        event: 'ebook payment refused',
        error: problem,
      });
      throw new UnderpaidError('This payment does not cover the price of the ebook. Please contact support.');
    }
    return required;
  }

  /** At most one repeat in ten minutes, so the form cannot be used to fill someone's inbox. */
  private async resendEbookEmail(purchaseId: string): Promise<void> {
    const due = await this.prisma.ebookPurchase.updateMany({
      where: { id: purchaseId, OR: [{ emailedAt: null }, { emailedAt: { lt: new Date(Date.now() - 10 * 60 * 1000) } }] },
      data: { emailedAt: null },
    });
    if (due.count > 0) await this.ensureEbookEmailed(purchaseId);
  }

  private async ensureEbookEmailed(purchaseId: string): Promise<void> {
    const purchase = await this.prisma.ebookPurchase.findUnique({
      where: { id: purchaseId },
    });
    if (!purchase || purchase.emailedAt) return;
    try {
      // Brevo's sender reports a refusal instead of throwing, so only a real send is recorded.
      if (!(await this.sendEbookEmail(purchase))) {
        this.logger.error(`Ebook email to ${purchase.email} was not sent (product ${purchase.productId})`);
        return;
      }
      await this.prisma.ebookPurchase.update({
        where: { id: purchase.id },
        data: { emailedAt: new Date() },
      });
    } catch (err) {
      this.logger.error(
        `Failed to email ebook ${purchase.productId} to ${purchase.email}: ${
          (err as Error).message
        }`,
      );
    }
  }

  private async sendEbookEmail(purchase: {
    email: string;
    productId: string;
    guestToken: string;
    userId: string | null;
  }): Promise<boolean> {
    const product = await this.catalogue.find(purchase.productId);
    const productName = product?.title || 'your NSE Academy ebook';
    const courseUrl = product?.courseDocumentId ? `${this.webUrl()}/dashboard/learn` : undefined;
    const accessUrl = `${this.webUrl()}/ebooks/access/${purchase.guestToken}`;
    const libraryUrl = `${this.webUrl()}/dashboard/downloads`;
    const registerUrl = `${this.webUrl()}/auth/register?redirectTo=${encodeURIComponent('/dashboard/downloads')}`;

    const result = await this.brevo.sendTransactional({
      to: { email: purchase.email },
      subject: `Your ebook is ready: ${productName}`,
      htmlContent: this.renderEbookEmailHtml({
        productName,
        accessUrl,
        libraryUrl,
        registerUrl,
        hasAccount: Boolean(purchase.userId),
        courseUrl,
      }),
      textContent: this.renderEbookEmailText({
        productName,
        accessUrl,
        libraryUrl,
        registerUrl,
        hasAccount: Boolean(purchase.userId),
        courseUrl,
      }),
      tags: ['ebook-delivery', `product:${purchase.productId}`],
    });
    return result?.sent !== false;
  }

  private renderEbookEmailHtml(opts: {
    productName: string;
    accessUrl: string;
    libraryUrl: string;
    registerUrl: string;
    hasAccount: boolean;
    courseUrl?: string;
  }): string {
    const accountLine = opts.hasAccount
      ? `Your account has unlimited downloads - grab it anytime from <a href="${opts.libraryUrl}" style="color:#047857;">your library</a>.`
      : `Need more than ${MAX_GUEST_DOWNLOADS} downloads? <a href="${opts.registerUrl}" style="color:#047857;">Create a free account</a> with this email and this ebook is yours to download anytime.`;
    return renderEmailHtml({
      eyebrow: 'Ebook Delivery',
      heading: 'Your ebook is ready',
      bodyHtml: [
        `Thanks for your purchase. Download <strong>${opts.productName}</strong> using the button below. This link is tied to your order and works for <strong>${MAX_GUEST_DOWNLOADS} downloads</strong> - keep this email so you can come back to it.`,
        ...(opts.courseUrl
          ? [`Your purchase includes the course. Sign in (or create a free account) with this email, then open <a href="${opts.courseUrl}" style="color:#047857;">Learn</a>.`]
          : []),
      ],
      button: { label: 'Download the PDF', url: opts.accessUrl },
      footNoteHtml: accountLine,
      siteUrl: this.webUrl(),
    });
  }

  private renderEbookEmailText(opts: {
    productName: string;
    accessUrl: string;
    libraryUrl: string;
    registerUrl: string;
    hasAccount: boolean;
    courseUrl?: string;
  }): string {
    const accountLine = opts.hasAccount
      ? `Your account has unlimited downloads - grab it anytime from your library: ${opts.libraryUrl}`
      : `Need more than ${MAX_GUEST_DOWNLOADS} downloads? Create a free account with this email and this ebook is yours to download anytime: ${opts.registerUrl}`;
    return renderEmailText({
      heading: `Your ebook is ready: ${opts.productName}`,
      bodyText: [
        `This link is tied to your order and works for ${MAX_GUEST_DOWNLOADS} downloads - keep this email so you can come back to it.`,
        ...(opts.courseUrl
          ? [`Your purchase includes the course. Sign in (or create a free account) with this email, then open Learn: ${opts.courseUrl}`]
          : []),
      ],
      button: { label: 'Download the PDF', url: opts.accessUrl },
      footNoteText: accountLine,
      siteUrl: this.webUrl(),
    });
  }
}
