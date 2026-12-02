import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { parseNumber } from '../reports/report-helpers';
import { cleanName } from '../market-report/market-facts';
import { MAX_FOLLOWED, Quote, cleanTickers, suggestedTickers } from './watchlist';

export interface WatchlistEntry {
  ticker: string;
  name: string;
  price: number | null;
  changePct: number | null;
  updatedAt: string | null;
}

@Injectable()
export class WatchlistService {
  constructor(private prisma: PrismaService) {}

  /** The latest stored quote of each ticker asked for, or of every ticker when none are named. */
  private async quotes(tickers?: string[]): Promise<Quote[]> {
    const rows = await this.prisma.$queryRaw<{ ticker: string; name: string; price: number; volume: string; change: string; timestamp: Date }[]>`
      SELECT DISTINCT ON (ticker) ticker, name, price, volume, change, "timestamp"
      FROM "StockPrice"
      WHERE price > 0 AND ticker <> '' AND (${tickers ?? null}::text[] IS NULL OR ticker = ANY(${tickers ?? null}::text[]))
      ORDER BY ticker, "timestamp" DESC`;
    return rows.map((r) => ({ ticker: r.ticker, name: cleanName(r.name), price: Number(r.price), changePct: parseNumber(r.change), volume: parseNumber(r.volume), updatedAt: r.timestamp }));
  }

  async list(userId: string): Promise<WatchlistEntry[]> {
    const items = await this.prisma.watchlistItem.findMany({ where: { userId }, orderBy: { createdAt: 'asc' }, select: { ticker: true } });
    if (items.length === 0) return [];
    const byTicker = new Map((await this.quotes(items.map((i) => i.ticker))).map((q) => [q.ticker, q]));
    return items.map(({ ticker }) => {
      const q = byTicker.get(ticker);
      return { ticker, name: q?.name ?? ticker, price: q?.price ?? null, changePct: q?.changePct ?? null, updatedAt: q?.updatedAt.toISOString() ?? null };
    });
  }

  /** Only tickers we hold prices for can be followed, so a typo never becomes an entry that can never show a price. */
  private async known(tickers: string[]): Promise<string[]> {
    if (tickers.length === 0) return [];
    const have = new Set((await this.quotes(tickers)).map((q) => q.ticker));
    return tickers.filter((t) => have.has(t));
  }

  async follow(userId: string, ticker: string): Promise<WatchlistEntry[]> {
    const [t] = cleanTickers([ticker]);
    if (!t) throw new BadRequestException('That is not a stock code');
    if ((await this.known([t])).length === 0) throw new BadRequestException(`We do not have prices for ${t}`);
    const have = await this.prisma.watchlistItem.count({ where: { userId } });
    const already = await this.prisma.watchlistItem.findUnique({ where: { userId_ticker: { userId, ticker: t } }, select: { id: true } });
    if (!already && have >= MAX_FOLLOWED) throw new BadRequestException(`You can follow up to ${MAX_FOLLOWED} stocks`);
    await this.prisma.watchlistItem.upsert({ where: { userId_ticker: { userId, ticker: t } }, create: { userId, ticker: t }, update: {} });
    return this.list(userId);
  }

  async unfollow(userId: string, ticker: string): Promise<WatchlistEntry[]> {
    await this.prisma.watchlistItem.deleteMany({ where: { userId, ticker: ticker.trim().toUpperCase() } });
    return this.list(userId);
  }

  /** Follows these as well as what is already followed. Used when a new member picks their first few. */
  async followMany(userId: string, input: unknown): Promise<WatchlistEntry[]> {
    const wanted = await this.known(cleanTickers(input));
    if (wanted.length === 0) throw new BadRequestException('Pick at least one stock');
    const existing = new Set((await this.prisma.watchlistItem.findMany({ where: { userId }, select: { ticker: true } })).map((i) => i.ticker));
    const fresh = wanted.filter((t) => !existing.has(t)).slice(0, Math.max(0, MAX_FOLLOWED - existing.size));
    if (fresh.length) await this.prisma.watchlistItem.createMany({ data: fresh.map((ticker) => ({ userId, ticker })), skipDuplicates: true });
    return this.list(userId);
  }

  async suggestions(): Promise<{ ticker: string; name: string }[]> {
    const quotes = await this.quotes();
    const byTicker = new Map(quotes.map((q) => [q.ticker, q]));
    return suggestedTickers(quotes).map((ticker) => ({ ticker, name: byTicker.get(ticker)?.name ?? ticker }));
  }
}
