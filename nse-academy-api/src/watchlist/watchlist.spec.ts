import { BadRequestException } from '@nestjs/common';
import { MAX_FOLLOWED, Quote, cleanTickers, suggestedTickers } from './watchlist';
import { WatchlistService } from './watchlist.service';

const q = (ticker: string, price: number, volume: number): Quote => ({ ticker, name: ticker, price, changePct: 0, volume, updatedAt: new Date() });

describe('cleanTickers', () => {
  it('upper-cases, trims, drops repeats and anything that is not a stock code', () => {
    expect(cleanTickers([' scom ', 'KCB', 'scom', '', 'bad code', 42, null, 'EQTY'])).toEqual(['SCOM', 'KCB', 'EQTY']);
    expect(cleanTickers('SCOM')).toEqual([]);
    expect(cleanTickers(undefined)).toEqual([]);
  });
});

describe('suggestedTickers', () => {
  it('offers the stocks with the most money traded', () => {
    expect(suggestedTickers([q('A', 10, 100), q('B', 5, 1000), q('C', 1, 10)], 2)).toEqual(['B', 'A']);
  });
  it('fills from the usual names when too few traded, but only those we hold prices for', () => {
    expect(suggestedTickers([q('SCOM', 30, 0), q('KCB', 50, 0)], 3, ['SCOM', 'NOPE', 'KCB'])).toEqual(['SCOM', 'KCB']);
  });
});

function make(known: string[], followed: string[] = []) {
  const items = followed.map((ticker) => ({ ticker }));
  const prisma = {
    $queryRaw: jest.fn(async () => known.map((ticker) => ({ ticker, name: ticker, price: 10, volume: '5', change: '1.5', timestamp: new Date('2026-12-02T10:00:00Z') }))),
    watchlistItem: {
      findMany: jest.fn(async () => items),
      count: jest.fn(async () => items.length),
      findUnique: jest.fn(async ({ where }: any) => (items.some((i) => i.ticker === where.userId_ticker.ticker) ? { id: 'x' } : null)),
      upsert: jest.fn(async ({ create }: any) => void items.push({ ticker: create.ticker })),
      createMany: jest.fn(async ({ data }: any) => void items.push(...data.map((d: any) => ({ ticker: d.ticker })))),
      deleteMany: jest.fn(),
    },
  };
  return { service: new WatchlistService(prisma as never), prisma };
}

describe('WatchlistService', () => {
  it('follows a stock we have prices for, whatever its case', async () => {
    const { service, prisma } = make(['SCOM']);
    await service.follow('u1', ' scom ');
    expect(prisma.watchlistItem.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: { userId: 'u1', ticker: 'SCOM' } }));
  });
  it('refuses a code we have no prices for, so a typo is never saved', async () => {
    const { service, prisma } = make(['SCOM']);
    await expect(service.follow('u1', 'NOPE')).rejects.toThrow(BadRequestException);
    await expect(service.follow('u1', 'not a code!')).rejects.toThrow(/not a stock code/);
    expect(prisma.watchlistItem.upsert).not.toHaveBeenCalled();
  });
  it('stops at the limit, but lets a stock already followed be followed again', async () => {
    const full = Array.from({ length: MAX_FOLLOWED }, (_, i) => `T${i}`);
    const { service } = make(['NEW', 'T1'], full);
    await expect(service.follow('u1', 'NEW')).rejects.toThrow(/up to 40/);
    await expect(service.follow('u1', 'T1')).resolves.toBeDefined();
  });
  it('follows several at once, ignoring unknown codes and ones already followed', async () => {
    const { service, prisma } = make(['SCOM', 'KCB', 'EQTY'], ['KCB']);
    await service.followMany('u1', ['scom', 'KCB', 'ZZZ', 'eqty']);
    expect(prisma.watchlistItem.createMany).toHaveBeenCalledWith({ data: [{ userId: 'u1', ticker: 'SCOM' }, { userId: 'u1', ticker: 'EQTY' }], skipDuplicates: true });
  });
  it('asks for at least one valid stock', async () => {
    const { service } = make(['SCOM']);
    await expect(service.followMany('u1', ['ZZZ'])).rejects.toThrow(/at least one/);
    await expect(service.followMany('u1', undefined)).rejects.toThrow(/at least one/);
  });
  it('stops following by upper-cased code', async () => {
    const { service, prisma } = make(['SCOM']);
    await service.unfollow('u1', 'scom');
    expect(prisma.watchlistItem.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u1', ticker: 'SCOM' } });
  });
});

describe('cleanTickers, codes with a hyphen', () => {
  it('keeps the Kenya Power preference share codes', () => {
    expect(cleanTickers(['kplc-p4', 'KPLC-P7', 'bad code'])).toEqual(['KPLC-P4', 'KPLC-P7']);
  });
});
