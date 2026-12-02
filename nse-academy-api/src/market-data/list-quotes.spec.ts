import { MarketDataService } from './market-data.service';

describe('MarketDataService.listQuotes', () => {
  const rows = [
    { ticker: 'KCB', name: 'KCB Group Plc Ord 1.00', price: 86.5, volume: '1,200', change: '+0.29%', timestamp: new Date('2026-12-02T12:00:00Z') },
    { ticker: 'KPLC-P4', name: 'Kenya Power 4% Preference Shares', price: 5, volume: '0', change: '0.00%', timestamp: new Date('2026-12-02T12:00:00Z') },
    { ticker: 'NBK', name: 'National Bank of Kenya Ltd Ord 5.00', price: 4.12, volume: '0', change: '0', timestamp: new Date('2026-12-02T12:00:00Z') },
    { ticker: 'ZERO', name: 'Not trading', price: 0, volume: '0', change: '0', timestamp: new Date() },
  ];
  const service = new MarketDataService({} as never, {} as never, {} as never);
  jest.spyOn(service, 'getLatestPrices').mockResolvedValue(rows as never);

  it('carries each company\'s sector from our table, and null for a code the table does not cover', async () => {
    const list = await service.listQuotes();
    expect(list.find((q) => q.ticker === 'KCB')).toMatchObject({ name: 'KCB Group Plc', sector: 'Financials', price: 86.5 });
    expect(list.find((q) => q.ticker === 'KPLC-P4')).toMatchObject({ sector: null });
  });
  it('leaves out anything without a price, and sorts by code', async () => {
    const list = await service.listQuotes();
    expect(list.map((q) => q.ticker)).toEqual(['KCB', 'KPLC-P4']);
  });

  it('leaves a delisted company out of both lists, though the feed still carries it', async () => {
    expect((await service.listQuotes()).map((q) => q.ticker)).not.toContain('NBK');
    expect((await service.listListed()).map((q) => q.ticker)).not.toContain('NBK');
  });

  it('lists every code for the company directory, including one with no price today', async () => {
    const all = await service.listListed();
    expect(all.map((q) => q.ticker)).toEqual(['KCB', 'KPLC-P4', 'ZERO']);
    expect(all.find((q) => q.ticker === 'ZERO')).toEqual({ ticker: 'ZERO', name: 'Not trading', sector: null });
  });
});
