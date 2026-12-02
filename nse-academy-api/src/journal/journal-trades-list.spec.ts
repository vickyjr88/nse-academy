import { JournalService } from './journal.service';

function make(rows: any[] = []) {
  const findMany = jest.fn(async (args: any) => (args.select?.side ? rows : args.distinct ? [{ ticker: 'KCB' }, { ticker: 'SCOM' }] : rows));
  const count = jest.fn(async (_args: any) => rows.length);
  const prisma: any = { trade: { findMany, count }, realizedGain: { findMany: jest.fn() } };
  return { svc: new JournalService(prisma, {} as never), findMany, count, prisma };
}

describe('JournalService.listTrades - filters and totals', () => {
  it('scopes to the member and applies every filter', async () => {
    const { svc, count } = make();
    await svc.listTrades('u1', { page: 1, limit: 50, ticker: ' scom ', side: 'SELL', source: 'CDSC_IMPORT', brokerId: 'b1', from: '2026-07-01', to: '2026-07-31' });
    const where = count.mock.calls[0][0].where;
    expect(where).toMatchObject({ userId: 'u1', ticker: 'SCOM', side: 'SELL', source: 'CDSC_IMPORT', brokerId: 'b1' });
    expect(where.tradeDate.gte.toISOString()).toBe('2026-07-01T00:00:00.000Z');
    expect(where.tradeDate.lt.toISOString()).toBe('2026-08-01T00:00:00.000Z');
  });

  it('ignores filter values it does not understand', async () => {
    const { svc, count } = make();
    await svc.listTrades('u1', { page: 1, limit: 50, side: 'HOLD', source: 'X', from: 'yesterday' });
    expect(count.mock.calls[0][0].where).toEqual({ userId: 'u1' });
  });

  it('summarises everything the filters match, and lists the stocks the member has traded', async () => {
    const rows = [
      { side: 'BUY', totalKes: 1000, feesKes: 10, priceEstimated: false },
      { side: 'BUY', totalKes: 500, feesKes: 5, priceEstimated: true },
      { side: 'SELL', totalKes: 900, feesKes: 9, priceEstimated: true },
    ];
    const { svc } = make(rows);
    const r = await svc.listTrades('u1', { page: 1, limit: 2 });
    expect(r.summary).toEqual({ count: 3, buys: 2, sells: 1, boughtKes: 1500, soldKes: 900, feesKes: 24, estimatedCount: 2 });
    expect(r.tickers).toEqual(['KCB', 'SCOM']);
  });
});

describe('JournalService.getRealizedGainsSummary - estimates', () => {
  const row = (ticker: string, gain: number, estimated: boolean) => ({ id: ticker + gain, ticker, realizedGainKes: gain, proceedsKes: 100, costBasisKes: 100 - gain, quantity: 1, tradeDate: new Date(), estimated });

  it('flags tickers and totals that include an estimate, and how much of the gain is estimated', async () => {
    const { svc, prisma } = make();
    prisma.realizedGain.findMany.mockResolvedValue([row('SCOM', 300, true), row('SCOM', 50, false), row('KCB', 20, false)]);
    const r = await svc.getRealizedGainsSummary('u1');
    expect(r.includesEstimates).toBe(true);
    expect(r.estimatedGainKes).toBe(300);
    expect(r.byTicker.find((t) => t.ticker === 'SCOM')!.estimated).toBe(true);
    expect(r.byTicker.find((t) => t.ticker === 'KCB')!.estimated).toBe(false);
  });

  it('says nothing is estimated when nothing is', async () => {
    const { svc, prisma } = make();
    prisma.realizedGain.findMany.mockResolvedValue([row('KCB', 20, false)]);
    const r = await svc.getRealizedGainsSummary('u1');
    expect(r).toMatchObject({ includesEstimates: false, estimatedGainKes: 0 });
  });
});
