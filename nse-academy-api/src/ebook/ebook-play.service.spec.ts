import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { EbookPlayService, playReference } from './ebook-play.service';
import { playAccountId } from '../google-play/play-account';

const config: any = { get: (key: string) => (key === 'JWT_SECRET' ? 'test-secret' : undefined) };
const PRODUCT = { id: 'book1', priceKes: 500, playProductId: 'ebook_forex_course' };

function makeService(remote: any, { rows = [] as any[], grant = 'granted' } = {}) {
  const store: Record<string, any> = Object.fromEntries(rows.map((r) => [r.purchaseToken, { ...r }]));
  const prisma: any = {
    user: { findUnique: jest.fn().mockResolvedValue({ id: 'u1', email: 'a@b.c' }) },
    ebookProduct: {
      findUnique: jest.fn(async ({ where }: any) =>
        where.playProductId === PRODUCT.playProductId || where.id === PRODUCT.id ? PRODUCT : null,
      ),
    },
    ebookPurchase: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
    playProductPurchase: {
      findUnique: jest.fn(async ({ where }: any) => store[where.purchaseToken] ?? null),
      findMany: jest.fn(async ({ where }: any) =>
        Object.values(store).filter((r: any) => {
          if (where.purchaseToken?.in) return where.purchaseToken.in.includes(r.purchaseToken) && r.state !== where.state.not;
          if (where.purchaseToken?.not) return r.purchaseToken !== where.purchaseToken.not && r.state === where.state && r.userId === where.userId;
          return r.state === where.state;
        }),
      ),
      upsert: jest.fn(async ({ where, create, update }: any) => (store[where.purchaseToken] = store[where.purchaseToken] ? { ...store[where.purchaseToken], ...update } : create)),
      update: jest.fn(async ({ where, data }: any) => Object.assign(store[where.purchaseToken], data)),
    },
  };
  const google: any = {
    enabled: true,
    getProduct: jest.fn(async () => (typeof remote === 'function' ? remote() : remote)),
    acknowledgeProduct: jest.fn().mockResolvedValue(undefined),
    voidedProducts: jest.fn().mockResolvedValue([]),
  };
  const ebooks: any = { grantPlayPurchase: jest.fn().mockResolvedValue(grant) };
  return { service: new EbookPlayService(prisma, config, google, ebooks), prisma, google, ebooks, store };
}

const bought = { purchaseState: 0, acknowledgementState: 0, orderId: 'GPA.1', obfuscatedExternalAccountId: playAccountId(config, 'u1') };
const row = (over: any = {}) => ({ purchaseToken: 'old', userId: 'u1', productId: 'book1', playProductId: 'ebook_forex_course', state: 'PURCHASED', ...over });

describe('one-off Play purchases', () => {
  it('grants a confirmed purchase once and acknowledges it', async () => {
    const t = makeService(bought);
    await expect(t.service.verify('u1', 'tok', 'ebook_forex_course')).resolves.toEqual({ status: 'owned', productId: 'book1' });
    expect(t.ebooks.grantPlayPurchase).toHaveBeenCalledWith({ userId: 'u1', email: 'a@b.c', productId: 'book1', reference: playReference('tok'), amountKes: 500 });
    expect(t.google.acknowledgeProduct).toHaveBeenCalledWith('ebook_forex_course', 'tok');
    expect(t.store.tok).toMatchObject({ state: 'PURCHASED', acknowledged: true });
  });

  it('records no revenue for a licence tester', async () => {
    const t = makeService({ ...bought, purchaseType: 0 });
    await t.service.verify('u1', 'tok', 'ebook_forex_course');
    expect(t.ebooks.grantPlayPurchase.mock.calls[0][0].amountKes).toBe(0);
  });

  it('waits for a pending payment without granting or acknowledging', async () => {
    const t = makeService({ ...bought, purchaseState: 2 });
    await expect(t.service.verify('u1', 'tok', 'ebook_forex_course')).resolves.toMatchObject({ status: 'pending' });
    expect(t.ebooks.grantPlayPurchase).not.toHaveBeenCalled();
    expect(t.google.acknowledgeProduct).not.toHaveBeenCalled();
  });

  it('removes access for a cancelled purchase', async () => {
    const t = makeService({ ...bought, purchaseState: 1 });
    await expect(t.service.verify('u1', 'tok', 'ebook_forex_course')).resolves.toMatchObject({ status: 'cancelled' });
    expect(t.prisma.ebookPurchase.deleteMany).toHaveBeenCalledWith({ where: { reference: playReference('tok') } });
  });

  it('leaves a second payment for an owned book unacknowledged, so Google refunds it', async () => {
    const t = makeService(bought, { grant: 'duplicate' });
    await expect(t.service.verify('u1', 'tok', 'ebook_forex_course')).resolves.toMatchObject({ status: 'duplicate' });
    expect(t.google.acknowledgeProduct).not.toHaveBeenCalled();
  });

  it("refuses another member's purchase", async () => {
    const t = makeService({ ...bought, obfuscatedExternalAccountId: playAccountId(config, 'someone-else') });
    await expect(t.service.verify('u1', 'tok', 'ebook_forex_course')).rejects.toBeInstanceOf(ForbiddenException);
    const k = makeService(bought, { rows: [row({ purchaseToken: 'tok', userId: 'u2' })] });
    await expect(k.service.verify('u1', 'tok', 'ebook_forex_course')).rejects.toBeInstanceOf(ForbiddenException);
    expect(k.google.getProduct).not.toHaveBeenCalled();
  });

  it('refuses a product we do not sell and a token Google does not know', async () => {
    const t = makeService(bought);
    await expect(t.service.verify('u1', 'tok', 'something_else')).rejects.toBeInstanceOf(BadRequestException);
    const u = makeService(() => { throw Object.assign(new Error('nope'), { status: 404 }); });
    await expect(u.service.verify('u1', 'tok', 'ebook_forex_course')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('never re-grants a refunded purchase', async () => {
    const t = makeService(bought, { rows: [row({ purchaseToken: 'tok', state: 'VOIDED' })] });
    await expect(t.service.verify('u1', 'tok', 'ebook_forex_course')).resolves.toMatchObject({ status: 'cancelled' });
    expect(t.ebooks.grantPlayPurchase).not.toHaveBeenCalled();
  });

  it('takes back refunded purchases', async () => {
    const t = makeService(bought, { rows: [row()] });
    t.google.voidedProducts.mockResolvedValue([{ purchaseToken: 'old' }, { purchaseToken: 'not-ours' }]);
    await expect(t.service.revokeVoided()).resolves.toBe(1);
    expect(t.prisma.ebookPurchase.deleteMany).toHaveBeenCalledWith({ where: { reference: playReference('old') } });
    expect(t.store.old.state).toBe('VOIDED');
  });
});
