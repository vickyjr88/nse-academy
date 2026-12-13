import { HttpException } from '@nestjs/common';
import { EbookService } from './ebook.service';
import { CatalogueService } from './catalogue.service';
import { MAX_GUEST_DOWNLOADS } from './ebook-access';

const TRADING_GUIDE_PRODUCT_ID = '4c379aa9-2035-47d8-b8fd-bacc860eea7c';

const book = (over: Record<string, unknown> = {}) => ({
  id: TRADING_GUIDE_PRODUCT_ID,
  title: 'Guide',
  priceKes: 999,
  active: true,
  includedInIntermediary: true,
  includedInPremium: true,
  courseDocumentId: null,
  dexterProductId: TRADING_GUIDE_PRODUCT_ID,
  fileName: null,
  ...over,
});

function mockPrisma(overrides: Record<string, unknown> = {}) {
  return {
    user: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'u1',
        email: 'jane@example.com',
      }),
      findFirst: jest.fn(),
    },
    ebookPurchase: {
      findUnique: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      delete: jest.fn(),
    },
    subscription: {
      findUnique: jest.fn().mockResolvedValue(null),
    },
    ebookProduct: {
      findUnique: jest.fn(({ where }: { where: { id?: string; courseDocumentId?: string } }) =>
        Promise.resolve(where.id === TRADING_GUIDE_PRODUCT_ID ? book() : null),
      ),
      findMany: jest.fn().mockResolvedValue([book(), book({ id: 'forex', includedInIntermediary: false, includedInPremium: false })]),
    },
    ...overrides,
  };
}

function makeService(prisma: ReturnType<typeof mockPrisma>) {
  const config = {
    get: jest.fn((key: string) => {
      if (key === 'PAYSTACK_SECRET_KEY') return 'sk_test';
      if (key === 'DEXTER_API_KEY') return 'dexter';
      if (key === 'WEB_URL') return 'https://example.com';
      if (key === 'JWT_SECRET') return 'secret';
      return undefined;
    }),
  };
  const brevo = { sendTransactional: jest.fn().mockResolvedValue(undefined) };
  const paystack = {
    initializeTransaction: jest.fn(),
    verifyTransaction: jest.fn(),
  };
  const adminNotifier = {
    paymentReceived: jest.fn().mockResolvedValue(undefined),
    webhookFailed: jest.fn().mockResolvedValue(undefined),
  };
  const catalogue = new CatalogueService(prisma as never, config as never);
  const service = new EbookService(prisma as never, config as never, brevo as never, paystack as never, adminNotifier as never, catalogue);
  return Object.assign(service, { deps: { brevo, paystack, adminNotifier, catalogue } });
}

describe('EbookService.getStatus', () => {
  it('returns [] subscriber access for free / inactive users - never null', async () => {
    const prisma = mockPrisma();
    const service = makeService(prisma);
    const status = await service.getStatus('u1');
    expect(status.subscriberAccessProducts).toEqual([]);
    expect(status.subscriptionActive).toBe(false);
    expect(status.subscriptionTier).toBe('free');
  });

  it('lists the books premium includes, leaving course add-ons out', async () => {
    const prisma = mockPrisma();
    prisma.subscription.findUnique.mockResolvedValue({
      tier: 'premium',
      status: 'active',
    });
    const service = makeService(prisma);
    const status = await service.getStatus('u1');
    expect(status.subscriberAccessProducts).toEqual([TRADING_GUIDE_PRODUCT_ID]);
    expect(status.subscriptionActive).toBe(true);
    expect(status.library.map((b) => b.id)).toEqual([TRADING_GUIDE_PRODUCT_ID]);
  });

  it('returns the trading guide id for active intermediary', async () => {
    const prisma = mockPrisma();
    prisma.subscription.findUnique.mockResolvedValue({
      tier: 'intermediary',
      status: 'active',
    });
    const service = makeService(prisma);
    const status = await service.getStatus('u1');
    expect(status.subscriberAccessProducts).toEqual([TRADING_GUIDE_PRODUCT_ID]);
  });
});

describe('EbookService.download', () => {
  it('returns 403 PURCHASE_REQUIRED with checkout path when unpaid', async () => {
    const prisma = mockPrisma();
    const service = makeService(prisma);
    expect.assertions(3);
    try {
      await service.download('u1', 'product-xyz');
    } catch (err) {
      expect(err).toBeInstanceOf(HttpException);
      const body = (err as HttpException).getResponse() as Record<
        string,
        unknown
      >;
      expect(body.code).toBe('PURCHASE_REQUIRED');
      expect(body.checkoutPath).toBe('/ebooks/buy/product-xyz');
    }
  });
});

describe('guest download limit', () => {
  const purchase = {
    id: 'p1',
    productId: TRADING_GUIDE_PRODUCT_ID,
    email: 'guest@example.com',
    guestToken: 'tok',
    downloadCount: 0,
    userId: null,
  };

  function stubDexter() {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        download_url: 'https://files/ebook.pdf',
        file_name: 'ebook.pdf',
      }),
    }) as unknown as typeof fetch;
  }

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('allows the first download and reports one remaining', async () => {
    const prisma = mockPrisma();
    prisma.ebookPurchase.findUnique.mockResolvedValue({ ...purchase });
    stubDexter();
    const service = makeService(prisma);

    const result = await service.downloadByGuestToken('tok');

    expect(result.downloadCount).toBe(1);
    expect(result.remainingDownloads).toBe(MAX_GUEST_DOWNLOADS - 1);
    expect(result.download_url).toBe('https://files/ebook.pdf');
  });

  it('allows the second download and reports none remaining', async () => {
    const prisma = mockPrisma();
    prisma.ebookPurchase.findUnique.mockResolvedValue({
      ...purchase,
      downloadCount: MAX_GUEST_DOWNLOADS - 1,
    });
    stubDexter();
    const service = makeService(prisma);

    const result = await service.downloadByGuestToken('tok');

    expect(result.downloadCount).toBe(MAX_GUEST_DOWNLOADS);
    expect(result.remainingDownloads).toBe(0);
  });

  it('rejects the third download with DOWNLOAD_LIMIT_REACHED', async () => {
    const prisma = mockPrisma();
    prisma.ebookPurchase.findUnique.mockResolvedValue({
      ...purchase,
      downloadCount: MAX_GUEST_DOWNLOADS,
    });
    const service = makeService(prisma);

    expect.assertions(4);
    try {
      await service.downloadByGuestToken('tok');
    } catch (err) {
      expect(err).toBeInstanceOf(HttpException);
      const body = (err as HttpException).getResponse() as Record<
        string,
        unknown
      >;
      expect(body.code).toBe('DOWNLOAD_LIMIT_REACHED');
      expect(body.remainingDownloads).toBe(0);
      // The file must never be fetched once the limit is spent.
      expect(prisma.ebookPurchase.updateMany).not.toHaveBeenCalled();
    }
  });

  it('rejects when a concurrent request already claimed the last slot', async () => {
    const prisma = mockPrisma();
    prisma.ebookPurchase.findUnique.mockResolvedValue({
      ...purchase,
      downloadCount: MAX_GUEST_DOWNLOADS - 1,
    });
    // The guarded updateMany matches nothing: another request got there first.
    prisma.ebookPurchase.updateMany.mockResolvedValue({ count: 0 });
    const service = makeService(prisma);

    await expect(service.downloadByGuestToken('tok')).rejects.toMatchObject({
      response: { code: 'DOWNLOAD_LIMIT_REACHED' },
    });
  });

  it('refunds the download slot when the file fetch fails', async () => {
    const prisma = mockPrisma();
    prisma.ebookPurchase.findUnique.mockResolvedValue({ ...purchase });
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 500,
      statusText: 'Server Error',
    }) as unknown as typeof fetch;
    const service = makeService(prisma);

    await expect(service.downloadByGuestToken('tok')).rejects.toThrow();
    expect(prisma.ebookPurchase.update).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: { downloadCount: { decrement: 1 } },
    });
  });

  it('reports link state without consuming a download', async () => {
    const prisma = mockPrisma();
    prisma.ebookPurchase.findUnique.mockResolvedValue({
      ...purchase,
      downloadCount: 1,
    });
    const service = makeService(prisma);

    const info = await service.getGuestAccessInfo('tok');

    expect(info.limitReached).toBe(false);
    expect(info.downloadCount).toBe(1);
    expect(info.remainingDownloads).toBe(MAX_GUEST_DOWNLOADS - 1);
    expect(prisma.ebookPurchase.updateMany).not.toHaveBeenCalled();
    expect(prisma.ebookPurchase.update).not.toHaveBeenCalled();
  });

  it('flags limitReached once the allowance is spent', async () => {
    const prisma = mockPrisma();
    prisma.ebookPurchase.findUnique.mockResolvedValue({
      ...purchase,
      downloadCount: MAX_GUEST_DOWNLOADS,
    });
    const service = makeService(prisma);

    const info = await service.getGuestAccessInfo('tok');

    expect(info.limitReached).toBe(true);
    expect(info.remainingDownloads).toBe(0);
  });
});

describe('price and payment', () => {
  const pay = { reference: 'ref1', productId: TRADING_GUIDE_PRODUCT_ID, priceKes: 1, email: 'buyer@example.com', currency: 'KES' };

  it('charges the catalogue price, whatever the browser sends', async () => {
    const service = makeService(mockPrisma());
    service.deps.paystack.initializeTransaction.mockResolvedValue({ status: true, data: {} });
    await service.initializePurchase({ productId: TRADING_GUIDE_PRODUCT_ID, priceKes: 1, email: 'a@b.co' });
    expect(service.deps.paystack.initializeTransaction.mock.calls[0][0].amountKobo).toBe(99900);
  });

  it('unlocks nothing when less than the price was paid', async () => {
    const prisma = mockPrisma();
    const service = makeService(prisma);
    await expect(service.fulfillEbookPayment({ ...pay, paidKobo: 100 })).rejects.toThrow('does not cover');
    expect(prisma.ebookPurchase.create).not.toHaveBeenCalled();
    expect(service.deps.adminNotifier.webhookFailed).toHaveBeenCalled();
  });

  it('answers the webhook quietly for a short payment, so Paystack does not retry it', async () => {
    const service = makeService(mockPrisma());
    await expect(service.activateFromWebhook({ ...pay, paidKobo: 100 })).resolves.toBeUndefined();
  });

  it('refuses another currency and unknown books', async () => {
    const service = makeService(mockPrisma());
    await expect(service.fulfillEbookPayment({ ...pay, paidKobo: 99900, currency: 'NGN' })).rejects.toThrow('does not cover');
    await expect(service.fulfillEbookPayment({ ...pay, productId: 'nope', paidKobo: 99900 })).rejects.toThrow('does not cover');
  });

  it('honours a price we quoted, even after it went up', async () => {
    const prisma = mockPrisma();
    prisma.ebookPurchase.create.mockResolvedValue({ id: 'p9', guestToken: 't', productId: pay.productId, email: pay.email, amountKes: 500 });
    const service = makeService(prisma);
    const priceSig = service.deps.catalogue.signPrice(pay.productId, 500, pay.email);
    await service.fulfillEbookPayment({ ...pay, priceKes: 500, priceSig, paidKobo: 50000 });
    expect(prisma.ebookPurchase.create.mock.calls[0][0].data.amountKes).toBe(500);
  });

  it('never hands a download link to someone who only typed the buyer\'s email', async () => {
    const prisma = mockPrisma();
    prisma.ebookPurchase.findUnique.mockResolvedValue({ id: 'p1', productId: pay.productId, email: pay.email, guestToken: 'secret-token', userId: null, emailedAt: new Date() });
    const service = makeService(prisma);
    const result = await service.initializePurchase({ productId: pay.productId, email: pay.email });
    expect(result).toMatchObject({ alreadyOwned: true });
    expect(JSON.stringify(result)).not.toContain('secret-token');
  });
});

describe('add-on lessons', () => {
  const lesson = { documentId: 'l1', title: 'Pips', membersBody: 'the lesson', courseDocumentId: 'c-forex' };

  function addonPrisma() {
    const prisma = mockPrisma();
    prisma.ebookProduct.findUnique.mockResolvedValue(book({ id: 'forex', courseDocumentId: 'c-forex', includedInPremium: false, includedInIntermediary: false }));
    return prisma;
  }

  function stubCms() {
    global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ data: lesson }) }) as unknown as typeof fetch;
  }

  it('refuses someone who has not bought it, premium subscribers included', async () => {
    stubCms();
    const prisma = addonPrisma();
    prisma.subscription.findUnique.mockResolvedValue({ tier: 'premium', status: 'active' });
    await expect(makeService(prisma).courseLesson('u1', 'l1')).rejects.toMatchObject({
      response: { code: 'PURCHASE_REQUIRED', checkoutPath: '/ebooks/buy/forex' },
    });
  });

  it('gives the text to a buyer', async () => {
    stubCms();
    const prisma = addonPrisma();
    prisma.ebookPurchase.findUnique.mockResolvedValue({ id: 'p1' });
    await expect(makeService(prisma).courseLesson('u1', 'l1')).resolves.toEqual({ title: 'Pips', body: 'the lesson' });
  });
});

describe('download links', () => {
  it('serve our own copy once there is one, with a link that expires', async () => {
    const prisma = mockPrisma();
    prisma.ebookProduct.findUnique.mockResolvedValue(book({ fileName: 'guide.pdf' }));
    const { catalogue } = makeService(prisma).deps;
    const link = await catalogue.linkFor(TRADING_GUIDE_PRODUCT_ID);
    expect(link.download_url).toContain('/ebook/file/');
    const token = link.download_url.split('/ebook/file/')[1];
    expect(catalogue.readFileToken(token)).toBe(TRADING_GUIDE_PRODUCT_ID);
    expect(() => catalogue.readFileToken(token, Date.now() + 2 * 60 * 60 * 1000)).toThrow('expired');
    expect(() => catalogue.readFileToken(`${token.split('.')[0]}.forged`)).toThrow('expired');
  });

  it('stores only real PDF or EPUB files', async () => {
    const prisma = mockPrisma();
    const { catalogue } = makeService(prisma).deps;
    await expect(catalogue.saveFile(TRADING_GUIDE_PRODUCT_ID, Buffer.from('<html>'), 'x.pdf')).rejects.toThrow('Only PDF');
  });
});

describe('delivery email', () => {
  const purchase = { id: 'p1', productId: TRADING_GUIDE_PRODUCT_ID, email: 'a@b.co', guestToken: 't', userId: null, emailedAt: null };

  async function send(result: unknown) {
    const prisma = mockPrisma();
    prisma.ebookPurchase.findUnique.mockResolvedValue({ ...purchase });
    const service = makeService(prisma);
    service.deps.brevo.sendTransactional.mockResolvedValue(result);
    await (service as unknown as { ensureEbookEmailed(id: string): Promise<void> }).ensureEbookEmailed('p1');
    return prisma.ebookPurchase.update;
  }

  it('is recorded only when it was really sent', async () => {
    expect(await send({ sent: false, blocked: false, reason: 'refused' })).not.toHaveBeenCalled();
    expect(await send({ sent: true })).toHaveBeenCalled();
  });
});

describe('library', () => {
  it('keeps a bought add-on after it is taken off sale', async () => {
    const prisma = mockPrisma();
    prisma.ebookProduct.findMany.mockResolvedValue([book({ id: 'forex', active: false, courseDocumentId: 'c-forex', includedInPremium: false, includedInIntermediary: false })]);
    prisma.ebookPurchase.findMany.mockImplementation(({ where }: { where: { userId: string | null } }) =>
      Promise.resolve(where.userId ? [{ productId: 'forex', purchasedAt: new Date() }] : []),
    );
    const status = await makeService(prisma).getStatus('u1');
    expect(status.library).toEqual([expect.objectContaining({ id: 'forex', course_id: 'c-forex' })]);
  });
});

describe('premium lessons of a plan course', () => {
  const lesson = { documentId: 'l9', title: 'Brokers', membersBody: 'the full lesson', courseDocumentId: 'c-guide', isAddon: false, isPremium: true, tier: 'premium' };

  function stubCms(over: Record<string, unknown> = {}) {
    global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ data: { ...lesson, ...over } }) }) as unknown as typeof fetch;
  }

  function member(subscription: unknown, orgMembership: unknown = null) {
    const prisma = mockPrisma();
    prisma.user.findUnique.mockResolvedValue({ id: 'u1', email: 'm@example.com', subscription, orgMembership });
    return prisma;
  }

  const read = (prisma: ReturnType<typeof mockPrisma>) => makeService(prisma).courseLesson('u1', 'l9');

  it('gives the text to a premium member, and to a member of a licensed organisation', async () => {
    stubCms();
    await expect(read(member({ tier: 'premium', status: 'active' }))).resolves.toEqual({ title: 'Brokers', body: 'the full lesson' });
    const licence = { status: 'active', currentPeriodEnd: new Date(Date.now() + 86_400_000) };
    await expect(read(member(null, { org: { license: licence } }))).resolves.toMatchObject({ body: 'the full lesson' });
  });

  it('refuses free and intermediary members', async () => {
    stubCms();
    for (const subscription of [null, { tier: 'free', status: 'active' }, { tier: 'intermediary', status: 'active' }]) {
      await expect(read(member(subscription))).rejects.toMatchObject({ response: { code: 'TIER_REQUIRED', requiredTier: 'premium' } });
    }
  });

  it('follows a lesson marked for intermediary', async () => {
    stubCms({ tier: 'intermediary' });
    await expect(read(member({ tier: 'intermediary', status: 'active' }))).resolves.toMatchObject({ body: 'the full lesson' });
  });

  it('has nothing for a lesson that is not premium', async () => {
    stubCms({ isPremium: false });
    await expect(read(member({ tier: 'premium', status: 'active' }))).rejects.toThrow('no members-only text');
  });

  it('never treats an answer without the add-on flag as a plan lesson', async () => {
    stubCms({ isAddon: undefined });
    await expect(read(member({ tier: 'premium', status: 'active' }))).rejects.toThrow('not part of an add-on');
  });
});
