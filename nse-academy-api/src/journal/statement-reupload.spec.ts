import { JournalService } from './journal.service';

// Re-uploading a CDSC statement brings the holdings it created up to date, zeroes the ones it no longer lists, and leaves
// holdings the member keeps by hand (Ziidi Trader is not on a CDSC statement) and other custodians alone.

let statement: { cdaCode: string; ticker: string; companyName: string; closingBalance: number }[] = [];
jest.mock('pdf-parse', () => async () => ({ text: 's' }), { virtual: true });
jest.mock('./statement-parser', () => ({
  parseCdscStatement: jest.fn(() => ({ accountNo: '1', periodStart: null, periodEnd: null, dividends: [], holdings: statement })),
}));

type Row = { userId: string; brokerId: string; ticker: string; quantity: number; avgCost: number | null; costSource?: string | null; source: string };

function make() {
  const rows = new Map<string, Row>();
  const k = (w: { userId: string; brokerId: string; ticker: string }) => `${w.userId}:${w.brokerId}:${w.ticker}`;
  const prisma: any = {
    broker: {
      findMany: async () => [{ id: 'eqbc', cdaCode: 'EQBC' }, { id: 'abc', cdaCode: 'ABC' }],
      findUnique: async () => ({ id: 'other' }),
    },
    holding: {
      findUnique: async ({ where }: any) => rows.get(k(where.userId_brokerId_ticker)) ?? null,
      upsert: async ({ where, update, create }: any) => {
        const key = k(where.userId_brokerId_ticker);
        rows.set(key, rows.has(key) ? { ...rows.get(key)!, ...update } : { ...create });
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const r of rows.values()) {
          if (r.userId !== where.userId || r.brokerId !== where.brokerId || r.source !== where.source || !(r.quantity > where.quantity.gt) || where.ticker.notIn.includes(r.ticker)) continue;
          Object.assign(r, data);
          count += 1;
        }
        return { count };
      },
    },
    $transaction: (ops: Promise<unknown>[]) => Promise.all(ops),
    stockPrice: { findFirst: async () => null },
    statementImport: { create: async () => ({ id: 's' }) },
    dividend: { findFirst: async () => null, create: async () => ({}) },
  };
  const svc = new JournalService(prisma, { getLatestPrices: async () => [] } as never);
  const qty = (userId: string, brokerId: string, ticker: string) => rows.get(`${userId}:${brokerId}:${ticker}`)?.quantity;
  return { svc, rows, qty };
}
const line = (cdaCode: string, ticker: string, closingBalance: number) => ({ cdaCode, ticker, companyName: ticker, closingBalance });
const upload = (svc: JournalService) => svc.importStatement('u1', 'stmt.pdf', Buffer.from('x'));

describe('JournalService.importStatement - re-uploading a statement', () => {
  it('adjusts listed holdings, adds new ones and zeroes the ones the new statement no longer lists, keeping the row', async () => {
    const { svc, qty, rows } = make();
    statement = [line('EQBC', 'SCOM', 100), line('EQBC', 'KCB', 500)];
    await upload(svc);
    statement = [line('EQBC', 'SCOM', 250), line('EQBC', 'NSE', 70)];
    const result = await upload(svc);
    expect(qty('u1', 'eqbc', 'SCOM')).toBe(250);
    expect(qty('u1', 'eqbc', 'NSE')).toBe(70);
    expect(qty('u1', 'eqbc', 'KCB')).toBe(0);
    expect(rows.has('u1:eqbc:KCB')).toBe(true);
    expect((result as any).holdingsZeroed).toBe(1);
  });

  it('leaves a Ziidi Trader holding (kept by hand, not on any statement) untouched', async () => {
    const { svc, qty, rows } = make();
    rows.set('u1:ziidi:EABL', { userId: 'u1', brokerId: 'ziidi', ticker: 'EABL', quantity: 40, avgCost: 150, costSource: 'TRADES', source: 'MANUAL' });
    statement = [line('EQBC', 'SCOM', 100)];
    await upload(svc);
    statement = [line('EQBC', 'KCB', 10)];
    await upload(svc);
    expect(qty('u1', 'ziidi', 'EABL')).toBe(40);
    expect(qty('u1', 'eqbc', 'SCOM')).toBe(0);
  });

  it('never zeroes a MANUAL holding even at a custodian the statement covers', async () => {
    const { svc, qty, rows } = make();
    rows.set('u1:eqbc:BAT', { userId: 'u1', brokerId: 'eqbc', ticker: 'BAT', quantity: 30, avgCost: 400, costSource: 'TRADES', source: 'MANUAL' });
    statement = [line('EQBC', 'SCOM', 100)];
    await upload(svc);
    expect(qty('u1', 'eqbc', 'BAT')).toBe(30);
  });

  it('only touches the custodians the statement covers', async () => {
    const { svc, qty } = make();
    statement = [line('EQBC', 'SCOM', 100), line('ABC', 'KCB', 200)];
    await upload(svc);
    statement = [line('EQBC', 'SCOM', 100)];
    await upload(svc);
    expect(qty('u1', 'abc', 'KCB')).toBe(200);
  });

  it("never touches another member's holdings", async () => {
    const { svc, qty, rows } = make();
    rows.set('u2:eqbc:KCB', { userId: 'u2', brokerId: 'eqbc', ticker: 'KCB', quantity: 9, avgCost: null, source: 'STATEMENT' });
    statement = [line('EQBC', 'SCOM', 100)];
    await upload(svc);
    expect(qty('u2', 'eqbc', 'KCB')).toBe(9);
  });

  it('brings a zeroed holding back when a later statement lists it again', async () => {
    const { svc, qty } = make();
    statement = [line('EQBC', 'SCOM', 100), line('EQBC', 'KCB', 500)];
    await upload(svc);
    statement = [line('EQBC', 'SCOM', 100)];
    await upload(svc);
    statement = [line('EQBC', 'SCOM', 100), line('EQBC', 'KCB', 300)];
    await upload(svc);
    expect(qty('u1', 'eqbc', 'KCB')).toBe(300);
  });

  it('is a no-op when the same statement is uploaded twice', async () => {
    const { svc, qty } = make();
    statement = [line('EQBC', 'SCOM', 100), line('EQBC', 'KCB', 500)];
    await upload(svc);
    const again = await upload(svc);
    expect(qty('u1', 'eqbc', 'KCB')).toBe(500);
    expect((again as any).holdingsZeroed).toBe(0);
  });

  it('marks what it creates as STATEMENT, and keeps MANUAL on a holding that already had trades', async () => {
    const { svc, rows } = make();
    rows.set('u1:eqbc:SCOM', { userId: 'u1', brokerId: 'eqbc', ticker: 'SCOM', quantity: 5, avgCost: 30, costSource: 'TRADES', source: 'MANUAL' });
    statement = [line('EQBC', 'SCOM', 100), line('EQBC', 'KCB', 500)];
    await upload(svc);
    expect(rows.get('u1:eqbc:KCB')!.source).toBe('STATEMENT');
    expect(rows.get('u1:eqbc:SCOM')!.source).toBe('MANUAL');
  });
});
