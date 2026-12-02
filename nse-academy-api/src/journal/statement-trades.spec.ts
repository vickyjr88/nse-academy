import { JournalService } from './journal.service';

// A re-uploaded CDSC statement records the sales and purchases it shows, priced from stored market prices and flagged as
// estimates, without ever recording one twice, and keeps each holding on the statement's balance.

let parsed: any;
jest.mock('pdf-parse', () => async () => ({ text: 's' }), { virtual: true });
jest.mock('./statement-parser', () => ({ parseCdscStatement: jest.fn(() => parsed) }));

const D = (ymd: string) => new Date(`${ymd}T00:00:00Z`);
const mv = (ymd: string, kind: 'BUY' | 'SELL' | 'OTHER', quantity: number, balanceAfter: number, particulars = kind === 'SELL' ? 'Sale' : 'Purchase') => ({ date: D(ymd), kind, particulars, quantity, balanceAfter });
const stmt = (opening: number, closing: number, movements: any[], consistent = true) => ({
  accountNo: '1',
  periodStart: D('2026-07-01'),
  periodEnd: D('2026-07-31'),
  dividends: [],
  holdings: [{ cdaCode: 'EQBC', ticker: 'SCOM', companyName: 'Safaricom', closingBalance: closing }],
  ledgers: [{ ticker: 'SCOM', cdaCode: 'EQBC', opening, closing, consistent, movements }],
});

function make(prices: { ticker: string; price: number; at: string }[] = [{ ticker: 'SCOM', price: 30, at: '2026-07-10T12:00:00Z' }]) {
  const holdings = new Map<string, any>();
  const trades: any[] = [];
  const gains = new Map<string, any>();
  const hk = (w: any) => `${w.userId}:${w.brokerId}:${w.ticker}`;
  const broker = { id: 'eqbc', cdaCode: 'EQBC', feePercent: 1 };
  const prisma: any = {
    broker: { findMany: async () => [broker], findUnique: async ({ where }: any) => (where.id === 'eqbc' ? broker : { id: 'other', feePercent: 1 }) },
    holding: {
      findUnique: async ({ where }: any) => (where.userId_brokerId_ticker ? holdings.get(hk(where.userId_brokerId_ticker)) ?? null : [...holdings.values()].find((h) => h.id === where.id) ?? null),
      upsert: async ({ where, update, create }: any) => {
        const k = hk(where.userId_brokerId_ticker);
        holdings.set(k, holdings.has(k) ? { ...holdings.get(k), ...update } : { id: `h${holdings.size + 1}`, openingQuantity: 0, openingCost: null, ...create });
      },
      update: async ({ where, data }: any) => Object.assign([...holdings.values()].find((h) => h.id === where.id), data),
      updateMany: async () => ({ count: 0 }),
    },
    trade: {
      findFirst: async ({ where }: any) =>
        trades.find(
          (t) =>
            t.userId === where.userId &&
            (where.statementKey === undefined || (t.statementKey ?? null) === where.statementKey) &&
            (where.brokerId === undefined || t.brokerId === where.brokerId) &&
            (where.ticker === undefined || t.ticker === where.ticker) &&
            (where.side === undefined || t.side === where.side) &&
            (where.quantity === undefined || t.quantity === where.quantity) &&
            (where.tradeDate === undefined || (t.tradeDate >= where.tradeDate.gte && t.tradeDate < where.tradeDate.lt)) &&
            (where.id === undefined || !where.id.notIn.includes(t.id)),
        ) ?? null,
      create: async ({ data }: any) => {
        const t = { id: `t${trades.length + 1}`, ...data };
        trades.push(t);
        return t;
      },
      findUnique: async ({ where }: any) => trades.find((t) => t.id === where.id) ?? null,
      update: async ({ where, data }: any) => Object.assign(trades.find((t) => t.id === where.id), data),
      findMany: async ({ where }: any) => trades.filter((t) => t.userId === where.userId && t.brokerId === where.brokerId && t.ticker === where.ticker).sort((a, b) => a.tradeDate - b.tradeDate),
    },
    realizedGain: {
      deleteMany: async ({ where }: any) => {
        for (const [id, g] of gains) if (g.userId === where.userId && !where.tradeId.notIn.includes(id)) gains.delete(id);
      },
      upsert: async ({ where, update, create }: any) => gains.set(where.tradeId, gains.has(where.tradeId) ? { ...gains.get(where.tradeId), ...update } : { ...create }),
    },
    $transaction: (ops: Promise<unknown>[]) => Promise.all(ops),
    stockPrice: {
      findFirst: async ({ where }: any) => {
        const row = prices.filter((p) => p.ticker === where.ticker && new Date(p.at) <= where.timestamp.lte).sort((a, b) => +new Date(b.at) - +new Date(a.at))[0];
        return row ? { price: row.price, timestamp: new Date(row.at) } : null;
      },
    },
    statementImport: { create: async () => ({ id: 's' }) },
    dividend: { findFirst: async () => null, create: async () => ({}) },
  };
  const svc = new JournalService(prisma, { getLatestPrices: async () => [] } as never);
  return { svc, holdings, trades, gains, scom: () => holdings.get('u1:eqbc:SCOM') };
}
const upload = (svc: JournalService) => svc.importStatement('u1', 'stmt.pdf', Buffer.from('x')) as Promise<any>;

describe('JournalService.importStatement - trades found on a statement', () => {
  it('records a sale priced from the last market price on or before its day, flagged as an estimate', async () => {
    const { svc, trades, scom, gains } = make();
    parsed = stmt(5000, 4000, [mv('2026-07-14', 'SELL', 1000, 4000)]);
    const r = await upload(svc);
    expect(r.trades).toMatchObject({ recorded: 1, alreadyRecorded: 0, notPriced: [] });
    expect(trades).toHaveLength(1);
    expect(trades[0]).toMatchObject({ side: 'SELL', quantity: 1000, pricePerShare: 30, feesKes: 300, totalKes: 29700, source: 'CDSC_IMPORT', brokerId: 'eqbc', ticker: 'SCOM' });
    expect(trades[0].statementKey).toBe('EQBC|SCOM|2026-07-14|SELL|1000|4000');
    expect(trades[0].notes).toMatch(/estimate/i);
    // The holding lands on the statement's balance, with the unexplained shares as the opening balance.
    expect(scom()).toMatchObject({ quantity: 4000, openingQuantity: 5000, source: 'STATEMENT' });
    expect([...gains.values()][0]).toMatchObject({ quantity: 1000, proceedsKes: 29700, estimated: true });
  });

  it('records nothing the second time the same statement is uploaded', async () => {
    const { svc, trades, scom } = make();
    parsed = stmt(5000, 4000, [mv('2026-07-14', 'SELL', 1000, 4000)]);
    await upload(svc);
    const again = await upload(svc);
    expect(again.trades).toMatchObject({ recorded: 0, alreadyRecorded: 1 });
    expect(trades).toHaveLength(1);
    expect(scom().quantity).toBe(4000);
  });

  it('records only the new lines when a later statement overlaps an earlier one', async () => {
    const { svc, trades, scom } = make();
    parsed = stmt(5000, 4000, [mv('2026-07-14', 'SELL', 1000, 4000)]);
    await upload(svc);
    parsed = stmt(5000, 4250, [mv('2026-07-14', 'SELL', 1000, 4000), mv('2026-07-20', 'BUY', 250, 4250)]);
    const r = await upload(svc);
    expect(r.trades).toMatchObject({ recorded: 1, alreadyRecorded: 1 });
    expect(trades.map((t) => t.side)).toEqual(['SELL', 'BUY']);
    expect(scom()).toMatchObject({ quantity: 4250, openingQuantity: 5000 });
  });

  it('leaves a trade the member already typed in alone instead of recording it twice', async () => {
    const { svc, trades, scom } = make();
    // The member had entered this sale by hand.
    parsed = stmt(5000, 5000, []);
    await upload(svc);
    trades.push({ id: 'mine', userId: 'u1', brokerId: 'eqbc', ticker: 'SCOM', side: 'SELL', quantity: 1000, pricePerShare: 31.5, feesKes: 0, totalKes: 31500, tradeDate: D('2026-07-14'), source: 'MANUAL', statementKey: null });
    parsed = stmt(5000, 4000, [mv('2026-07-14', 'SELL', 1000, 4000)]);
    const r = await upload(svc);
    expect(r.trades).toMatchObject({ recorded: 0, matchedYours: 1 });
    expect(trades).toHaveLength(1);
    expect(trades[0].pricePerShare).toBe(31.5);
    expect(scom()).toMatchObject({ quantity: 4000, openingQuantity: 5000, source: 'MANUAL' });
  });

  it('matches each of your typed trades to one statement line only', async () => {
    const { svc, trades } = make([{ ticker: 'SCOM', price: 30, at: '2026-06-30T12:00:00Z' }]);
    parsed = stmt(5000, 5000, []);
    await upload(svc);
    trades.push({ id: 'mine', userId: 'u1', brokerId: 'eqbc', ticker: 'SCOM', side: 'SELL', quantity: 9, pricePerShare: 31, feesKes: 0, totalKes: 279, tradeDate: D('2026-07-02'), source: 'MANUAL', statementKey: null });
    parsed = stmt(10000, 9982, [mv('2026-07-02', 'SELL', 9, 9991), mv('2026-07-02', 'SELL', 9, 9982)]);
    const r = await upload(svc);
    expect(r.trades).toMatchObject({ matchedYours: 1, recorded: 1 });
  });

  it('reports a line with no market price on or before its day instead of guessing a price', async () => {
    const { svc, trades, scom } = make([{ ticker: 'SCOM', price: 30, at: '2026-08-01T12:00:00Z' }]);
    parsed = stmt(5000, 4000, [mv('2026-07-14', 'SELL', 1000, 4000)]);
    const r = await upload(svc);
    expect(r.trades.notPriced).toEqual([{ ticker: 'SCOM', date: '2026-07-14', side: 'SELL', quantity: 1000 }]);
    expect(trades).toHaveLength(0);
    expect(scom().quantity).toBe(4000);
  });

  it('records nothing for a stock whose lines do not add up, and says so', async () => {
    const { svc, trades } = make();
    parsed = stmt(5000, 4200, [mv('2026-07-14', 'SELL', 1000, 4000)], false);
    const r = await upload(svc);
    expect(r.trades).toMatchObject({ recorded: 0, unreadable: ['SCOM'] });
    expect(trades).toHaveLength(0);
  });

  it('reports bonus issues and transfers without recording them as trades', async () => {
    const { svc, trades } = make();
    parsed = stmt(100, 150, [mv('2026-07-05', 'OTHER', 50, 150, 'Bonus Issue')]);
    const r = await upload(svc);
    expect(r.trades.otherMovements).toEqual([{ ticker: 'SCOM', date: '2026-07-05', particulars: 'Bonus Issue', quantity: 50 }]);
    expect(trades).toHaveLength(0);
  });

  it('keeps the statement balance when a later trade is typed in by hand', async () => {
    const { svc, scom } = make();
    parsed = stmt(5000, 4000, [mv('2026-07-14', 'SELL', 1000, 4000)]);
    await upload(svc);
    await svc.createTrade('u1', { brokerId: 'eqbc', ticker: 'SCOM', side: 'BUY', quantity: 100, pricePerShare: 32, tradeDate: '2026-08-03' } as never);
    expect(scom()).toMatchObject({ quantity: 4100, source: 'MANUAL' });
  });

  it('does not touch the holding when the journal already disagrees with the statement by more than it can explain', async () => {
    const { svc, trades, scom } = make();
    parsed = stmt(500, 500, []);
    await upload(svc);
    // Typed-in sales worth more than the statement's balance could ever allow.
    trades.push({ id: 'x', userId: 'u1', brokerId: 'eqbc', ticker: 'SCOM', side: 'BUY', quantity: 900, pricePerShare: 30, feesKes: 0, totalKes: 27000, tradeDate: D('2026-07-03'), source: 'MANUAL', statementKey: null });
    const r = await upload(svc);
    expect(r.trades.outOfStep).toEqual(['SCOM']);
    expect(scom().quantity).toBe(500);
  });

  it('flags a recorded trade as having an estimated price', async () => {
    const { svc, trades } = make();
    parsed = stmt(5000, 4000, [mv('2026-07-14', 'SELL', 1000, 4000)]);
    await upload(svc);
    expect(trades[0].priceEstimated).toBe(true);
  });

  it('clears the trade estimate when the member edits the price, and the gain stays estimated until they also give the real opening cost', async () => {
    const { svc, trades, gains, scom } = make();
    parsed = stmt(5000, 4000, [mv('2026-07-14', 'SELL', 1000, 4000)]);
    await upload(svc);
    expect([...gains.values()][0].estimated).toBe(true);

    await svc.updateTrade('u1', trades[0].id, { pricePerShare: 31.2 } as never);
    expect(trades[0].priceEstimated).toBe(false);
    // The 5,000 opening shares are still costed at the import-day price.
    expect([...gains.values()][0].estimated).toBe(true);

    await svc.setHoldingCost('u1', scom().id, 25);
    const g = [...gains.values()][0];
    expect(g.estimated).toBe(false);
    expect(g.costBasisKes).toBeCloseTo(1000 * 25);
  });
});

