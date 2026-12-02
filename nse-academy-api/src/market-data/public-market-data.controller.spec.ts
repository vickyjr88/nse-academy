import { NotFoundException } from '@nestjs/common';
import { PublicMarketDataController } from './public-market-data.controller';

function make(latest: unknown, extra: Record<string, unknown> = {}) {
  const service = { getLatestPriceForTicker: jest.fn().mockResolvedValue(latest), getLastPriceDay: jest.fn().mockResolvedValue(null), ...extra };
  return { controller: new PublicMarketDataController(service as never), service };
}

describe('PublicMarketDataController', () => {
  it('returns only the quote fields, with the timestamp as updatedAt', async () => {
    const ts = new Date('2026-11-04T12:00:00Z');
    const { controller } = make({ id: 'x', ticker: 'BRIT', name: 'Britam', price: 6.2, change: '+1.5%', volume: '1,000', timestamp: ts });
    expect(await controller.quote('BRIT')).toEqual({ ticker: 'BRIT', name: 'Britam', price: 6.2, change: '+1.5%', volume: '1,000', updatedAt: ts, currency: 'KES', priceDate: null, staleSince: null });
  });

  it('says a dollar REIT is priced in USD, and flags a price that has not moved for months as a last recorded price', async () => {
    const ts = new Date();
    const { controller } = make({ ticker: 'ALP', name: 'ALP', price: 1.02, change: '0.00', volume: '0', timestamp: ts }, { getLastPriceDay: jest.fn().mockResolvedValue('2026-01-05') });
    expect(await controller.quote('ALP')).toMatchObject({ currency: 'USD', priceDate: '2026-01-05', staleSince: '2026-01-05' });
  });

  it('does not flag a price that moved today', async () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi' }).format(new Date());
    const { controller } = make({ ticker: 'KCB', name: 'KCB', price: 86, change: '0', volume: '1', timestamp: new Date() }, { getLastPriceDay: jest.fn().mockResolvedValue(today) });
    expect(await controller.quote('KCB')).toMatchObject({ priceDate: today, staleSince: null });
  });

  it('404s for a ticker with no data', async () => {
    const { controller } = make(null);
    await expect(controller.quote('NOPE')).rejects.toThrow(NotFoundException);
  });

  it('rejects a malformed ticker without touching the database', async () => {
    const { controller, service } = make(null);
    await expect(controller.quote("BRIT'; DROP")).rejects.toThrow(NotFoundException);
    expect(service.getLatestPriceForTicker).not.toHaveBeenCalled();
  });

  it('lists every quote from the service', async () => {
    const quotes = [{ ticker: 'SCOM', name: 'Safaricom', price: 30, changePct: 1.2, volume: 100, updatedAt: new Date() }];
    const { controller } = make(null, { listQuotes: jest.fn().mockResolvedValue(quotes) });
    expect(await controller.list()).toBe(quotes);
  });

  it('serves the heatmap from the service', async () => {
    const heatmap = { tiles: [] };
    const { controller } = make(null, { heatmap: jest.fn().mockResolvedValue(heatmap) });
    expect(await controller.heatmap()).toBe(heatmap);
  });

  it('returns a stock\'s daily closes, bounding the window, and 404s without history or for a bad ticker', async () => {
    const getDailyHistory = jest.fn().mockResolvedValue([{ date: '2026-11-04', price: 30 }, { date: '2026-11-05', price: 31 }]);
    const { controller } = make(null, { getDailyHistory });
    expect(await controller.history('scom', '9999')).toEqual({ ticker: 'SCOM', days: 400, points: [{ date: '2026-11-04', price: 30 }, { date: '2026-11-05', price: 31 }] });
    expect(getDailyHistory).toHaveBeenCalledWith('scom', 400);
    await controller.history('scom', undefined);
    expect(getDailyHistory).toHaveBeenLastCalledWith('scom', 90);
    await expect(make(null, { getDailyHistory: jest.fn().mockResolvedValue([]) }).controller.history('NOPE', '30')).rejects.toThrow(NotFoundException);
    await expect(controller.history("X'; DROP", '30')).rejects.toThrow(NotFoundException);
  });
});

describe('PublicMarketDataController daily history', () => {
  const make = (bars: unknown) => new PublicMarketDataController({ getDailyBars: jest.fn().mockResolvedValue(bars) } as never);

  it('returns one point per trading day with name, for the stock page chart', async () => {
    const bars = { ticker: 'ABSA', name: 'Absa Bank Kenya', data: [{ date: '2026-12-01', price: 31.05, changePct: 2.48, volume: 1703148 }], repeatedDays: 9 };
    await expect(make(bars).daily('absa')).resolves.toEqual({ ...bars, currency: 'KES' });
  });
  it('says not found for a stock we hold nothing for, and for something that is not a ticker', async () => {
    await expect(make(null).daily('NOPE')).rejects.toThrow('No price history');
    await expect(make({}).daily('not a ticker!')).rejects.toThrow('Unknown ticker');
  });
});

describe('PublicMarketDataController, codes with a hyphen', () => {
  it('answers for a preference share code instead of calling it unknown', async () => {
    const bars = { ticker: 'KPLC-P4', name: 'Kenya Power 4% Preference Shares', data: [], repeatedDays: 0 };
    const controller = new PublicMarketDataController({ getDailyBars: jest.fn().mockResolvedValue(bars), getLastPriceDay: jest.fn().mockResolvedValue(null), getLatestPriceForTicker: jest.fn().mockResolvedValue({ ticker: 'KPLC-P4', name: 'Kenya Power 4% Preference Shares', price: 5, change: '0', volume: '0', timestamp: new Date() }) } as never);
    await expect(controller.daily('KPLC-P4')).resolves.toEqual({ ...bars, currency: 'KES' });
    await expect(controller.quote('KPLC-P4')).resolves.toMatchObject({ ticker: 'KPLC-P4', price: 5 });
  });
});
