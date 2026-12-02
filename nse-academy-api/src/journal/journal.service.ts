import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MarketDataService } from '../market-data/market-data.service';
import { CreateTradeDto } from './dto/create-trade.dto';
import { UpdateTradeDto } from './dto/update-trade.dto';
import { CreateDividendDto } from './dto/create-dividend.dto';
import { UpdateDividendDto } from './dto/update-dividend.dto';
import { parseCdscStatement } from './statement-parser';

interface LatestStockPriceRow {
  ticker: string;
  price: number;
}

const YIELD_LOOKBACK_DAYS = 365;

@Injectable()
export class JournalService {
  private readonly logger = new Logger(JournalService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly marketData: MarketDataService,
  ) {}

  private async findBrokerOrThrow(brokerId: string) {
    const broker = await this.prisma.broker.findUnique({ where: { id: brokerId } });
    if (!broker) throw new NotFoundException('Broker not found');
    return broker;
  }

  private computeTotal(side: string, quantity: number, pricePerShare: number, feesKes: number) {
    const gross = quantity * pricePerShare;
    return side === 'BUY' ? gross + feesKes : gross - feesKes;
  }

  // Recomputes both the Holding (quantity/avgCost) and RealizedGain rows for a
  // (user, broker, ticker) from scratch, replaying trades in date order. The
  // replay order matters: a SELL's realized gain must use the avgCost
  // accumulated from BUYs seen so far, not the final avgCost - otherwise an
  // early SELL would look ahead at cost movement from later BUYs.
  private async syncHolding(userId: string, brokerId: string, ticker: string, companyName: string | null | undefined) {
    const trades = await this.prisma.trade.findMany({
      where: { userId, brokerId, ticker },
      orderBy: { tradeDate: 'asc' },
    });
    const current = await this.prisma.holding.findUnique({ where: { userId_brokerId_ticker: { userId, brokerId, ticker } } });

    // Shares held before the first recorded trade (set by a statement import) start the replay, at their cost.
    const openingQuantity = current?.openingQuantity ?? 0;
    const openingCost = current?.openingCost ?? null;
    let quantity = openingQuantity;
    let totalCost = openingQuantity > 0 && openingCost != null ? openingQuantity * openingCost : 0;
    let costedQuantity = openingQuantity > 0 && openingCost != null ? openingQuantity : 0;
    // The member's own trades make this holding theirs, so a later statement must not zero it. A holding built only from
    // statement trades stays a statement holding.
    const source = trades.some((t) => t.source === 'MANUAL') ? 'MANUAL' : (current?.source ?? 'MANUAL');
    const sellTradeIds: string[] = [];
    const gainRows: {
      tradeId: string;
      quantity: number;
      proceedsKes: number;
      costBasisKes: number;
      realizedGainKes: number;
      tradeDate: Date;
      estimated: boolean;
    }[] = [];

    for (const t of trades) {
      if (t.side === 'BUY') {
        quantity += t.quantity;
        totalCost += t.quantity * t.pricePerShare + t.feesKes;
        costedQuantity += t.quantity;
      } else {
        const avgCostAtSale = costedQuantity > 0 ? totalCost / costedQuantity : 0;
        const proceedsKes = t.quantity * t.pricePerShare - t.feesKes;
        const costBasisKes = t.quantity * avgCostAtSale;

        sellTradeIds.push(t.id);
        gainRows.push({
          tradeId: t.id,
          quantity: t.quantity,
          proceedsKes,
          costBasisKes,
          realizedGainKes: proceedsKes - costBasisKes,
          tradeDate: t.tradeDate,
          estimated: t.priceEstimated || (openingQuantity > 0 && (current?.openingCostEstimated ?? true)),
        });

        quantity -= t.quantity;
        totalCost -= t.quantity * avgCostAtSale;
        costedQuantity -= t.quantity;
      }
    }

    const avgCost = costedQuantity > 0 ? totalCost / costedQuantity : null;

    await this.prisma.holding.upsert({
      where: { userId_brokerId_ticker: { userId, brokerId, ticker } },
      update: { quantity, avgCost, costSource: avgCost != null ? 'TRADES' : null, costDate: avgCost != null ? new Date() : null, companyName: companyName ?? undefined, source },
      create: {
        userId,
        brokerId,
        ticker,
        companyName: companyName ?? ticker,
        quantity,
        avgCost,
        costSource: avgCost != null ? 'TRADES' : null,
        costDate: avgCost != null ? new Date() : null,
        source,
      },
    });

    await this.prisma.realizedGain.deleteMany({
      where: { userId, brokerId, ticker, tradeId: { notIn: sellTradeIds } },
    });
    for (const g of gainRows) {
      await this.prisma.realizedGain.upsert({
        where: { tradeId: g.tradeId },
        update: {
          quantity: g.quantity,
          proceedsKes: g.proceedsKes,
          costBasisKes: g.costBasisKes,
          realizedGainKes: g.realizedGainKes,
          tradeDate: g.tradeDate,
          estimated: g.estimated,
          companyName: companyName ?? undefined,
        },
        create: {
          userId,
          tradeId: g.tradeId,
          brokerId,
          ticker,
          companyName: companyName ?? ticker,
          quantity: g.quantity,
          proceedsKes: g.proceedsKes,
          costBasisKes: g.costBasisKes,
          realizedGainKes: g.realizedGainKes,
          tradeDate: g.tradeDate,
          estimated: g.estimated,
        },
      });
    }
  }

  async listTrades(
    userId: string,
    params: { page: number; limit: number; ticker?: string; side?: string; source?: string; brokerId?: string; from?: string; to?: string },
  ) {
    const { page, limit } = params;
    const skip = (page - 1) * limit;
    const day = /^\d{4}-\d{2}-\d{2}$/;
    const where: Prisma.TradeWhereInput = { userId };
    if (params.ticker?.trim()) where.ticker = params.ticker.trim().toUpperCase();
    if (params.side === 'BUY' || params.side === 'SELL') where.side = params.side;
    if (params.source === 'MANUAL' || params.source === 'CDSC_IMPORT') where.source = params.source;
    if (params.brokerId) where.brokerId = params.brokerId;
    const range: { gte?: Date; lt?: Date } = {};
    if (params.from && day.test(params.from)) range.gte = new Date(`${params.from}T00:00:00Z`);
    if (params.to && day.test(params.to)) range.lt = new Date(new Date(`${params.to}T00:00:00Z`).getTime() + 86_400_000);
    if (range.gte || range.lt) where.tradeDate = range;

    const [data, total, figures, owned] = await Promise.all([
      this.prisma.trade.findMany({
        where,
        include: { broker: true },
        orderBy: [{ tradeDate: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.trade.count({ where }),
      this.prisma.trade.findMany({ where, select: { side: true, totalKes: true, feesKes: true, priceEstimated: true } }),
      this.prisma.trade.findMany({ where: { userId }, select: { ticker: true }, distinct: ['ticker'], orderBy: { ticker: 'asc' } }),
    ]);

    // Totals over everything the filters match (not just this page).
    const summary = {
      count: figures.length,
      buys: figures.filter((t) => t.side === 'BUY').length,
      sells: figures.filter((t) => t.side === 'SELL').length,
      boughtKes: figures.filter((t) => t.side === 'BUY').reduce((n, t) => n + t.totalKes, 0),
      soldKes: figures.filter((t) => t.side === 'SELL').reduce((n, t) => n + t.totalKes, 0),
      feesKes: figures.reduce((n, t) => n + t.feesKes, 0),
      estimatedCount: figures.filter((t) => t.priceEstimated).length,
    };

    return { data, total, page, limit, totalPages: Math.ceil(total / limit), summary, tickers: owned.map((t) => t.ticker) };
  }

  async createTrade(userId: string, dto: CreateTradeDto) {
    const broker = await this.findBrokerOrThrow(dto.brokerId);
    const ticker = dto.ticker.toUpperCase().trim();
    const feesKes = dto.feesKes ?? (dto.quantity * dto.pricePerShare * broker.feePercent) / 100;
    const totalKes = this.computeTotal(dto.side, dto.quantity, dto.pricePerShare, feesKes);

    const trade = await this.prisma.trade.create({
      data: {
        userId,
        brokerId: dto.brokerId,
        ticker,
        companyName: dto.companyName,
        side: dto.side,
        quantity: dto.quantity,
        pricePerShare: dto.pricePerShare,
        feesKes,
        totalKes,
        tradeDate: new Date(dto.tradeDate),
        notes: dto.notes,
        source: 'MANUAL',
      },
    });

    await this.syncHolding(userId, dto.brokerId, ticker, dto.companyName);
    return trade;
  }

  async updateTrade(userId: string, tradeId: string, dto: UpdateTradeDto) {
    const existing = await this.prisma.trade.findUnique({ where: { id: tradeId } });
    if (!existing || existing.userId !== userId) throw new NotFoundException('Trade not found');

    const brokerId = dto.brokerId ?? existing.brokerId;
    const broker = await this.findBrokerOrThrow(brokerId);
    const ticker = (dto.ticker ?? existing.ticker).toUpperCase().trim();
    const side = dto.side ?? existing.side;
    const quantity = dto.quantity ?? existing.quantity;
    const pricePerShare = dto.pricePerShare ?? existing.pricePerShare;
    const feesKes = dto.feesKes ?? (dto.pricePerShare || dto.quantity ? (quantity * pricePerShare * broker.feePercent) / 100 : existing.feesKes);
    const totalKes = this.computeTotal(side, quantity, pricePerShare, feesKes);

    const updated = await this.prisma.trade.update({
      where: { id: tradeId },
      data: {
        brokerId,
        ticker,
        companyName: dto.companyName ?? existing.companyName,
        side,
        quantity,
        pricePerShare,
        feesKes,
        totalKes,
        tradeDate: dto.tradeDate ? new Date(dto.tradeDate) : existing.tradeDate,
        notes: dto.notes ?? existing.notes,
        // The member has now supplied the real price.
        priceEstimated: dto.pricePerShare != null ? false : existing.priceEstimated,
      },
    });

    // Resync holdings for both the old and new (broker, ticker) pair in case they changed.
    await this.syncHolding(userId, existing.brokerId, existing.ticker, existing.companyName);
    if (brokerId !== existing.brokerId || ticker !== existing.ticker) {
      await this.syncHolding(userId, brokerId, ticker, updated.companyName);
    }

    return updated;
  }

  async deleteTrade(userId: string, tradeId: string) {
    const existing = await this.prisma.trade.findUnique({ where: { id: tradeId } });
    if (!existing || existing.userId !== userId) throw new NotFoundException('Trade not found');

    // RealizedGain.tradeId is ON DELETE RESTRICT, so a SELL's gain row must
    // go first or the trade delete below would be rejected.
    await this.prisma.realizedGain.deleteMany({ where: { tradeId } });
    await this.prisma.trade.delete({ where: { id: tradeId } });
    await this.syncHolding(userId, existing.brokerId, existing.ticker, existing.companyName);
    return { success: true };
  }

  private async getLatestPriceMap(): Promise<Map<string, number>> {
    const rows = (await this.marketData.getLatestPrices()) as LatestStockPriceRow[];
    const map = new Map<string, number>();
    for (const r of rows) {
      if (r?.ticker && typeof r.price === 'number') {
        map.set(r.ticker.toUpperCase(), r.price);
      }
    }
    return map;
  }

  /** Last recorded market price at or before `at` - the price a holding is assumed to have been bought at when it is imported. */
  private async priceAtOrBefore(ticker: string, at: Date): Promise<{ price: number; at: Date } | null> {
    const row = await this.prisma.stockPrice.findFirst({
      where: { ticker, price: { gt: 0 }, timestamp: { lte: at } },
      orderBy: { timestamp: 'desc' },
      select: { price: true, timestamp: true },
    });
    return row ? { price: row.price, at: row.timestamp } : null;
  }

  /** Lets the user replace an estimated (or any) cost per share with the real one. */
  async setHoldingCost(userId: string, holdingId: string, avgCost: number) {
    const holding = await this.prisma.holding.findUnique({ where: { id: holdingId } });
    if (!holding || holding.userId !== userId) throw new NotFoundException('Holding not found');
    // A holding anchored to a statement has opening shares costed at an estimate: the cost the member types is the real cost
    // of those shares, so keep it as the opening cost and work the gains out again.
    if (holding.openingQuantity > 0) {
      await this.prisma.holding.update({ where: { id: holdingId }, data: { openingCost: avgCost, openingCostEstimated: false } });
      await this.syncHolding(userId, holding.brokerId, holding.ticker, holding.companyName);
    }
    const updated = await this.prisma.holding.update({
      where: { id: holdingId },
      data: { avgCost, costSource: 'MANUAL', costDate: new Date() },
    });
    return { id: updated.id, ticker: updated.ticker, avgCost: updated.avgCost, costSource: updated.costSource, costDate: updated.costDate };
  }

  async getPortfolio(userId: string) {
    const holdings = await this.prisma.holding.findMany({
      where: { userId, quantity: { gt: 0 } },
      include: { broker: true },
      orderBy: { ticker: 'asc' },
    });

    const priceMap = await this.getLatestPriceMap();

    const positions = holdings.map((h) => {
      const costBasisKes = h.avgCost ? h.avgCost * h.quantity : null;
      const currentPrice = priceMap.get(h.ticker.toUpperCase()) ?? null;
      const marketValueKes = currentPrice != null ? h.quantity * currentPrice : null;
      const unrealizedGainKes =
        marketValueKes != null && costBasisKes != null ? marketValueKes - costBasisKes : null;

      return {
        id: h.id,
        ticker: h.ticker,
        companyName: h.companyName,
        broker: { id: h.broker.id, name: h.broker.name },
        quantity: h.quantity,
        avgCost: h.avgCost,
        costSource: h.costSource,
        costDate: h.costDate,
        costBasisKes,
        currentPrice,
        marketValueKes,
        unrealizedGainKes,
      };
    });

    const totalCostBasisKes = positions.reduce((sum, p) => sum + (p.costBasisKes ?? 0), 0);
    const totalMarketValueKes = positions.reduce((sum, p) => sum + (p.marketValueKes ?? 0), 0);
    const totalUnrealizedGainKes = positions.reduce((sum, p) => sum + (p.unrealizedGainKes ?? 0), 0);

    const byTicker = new Map<
      string,
      { ticker: string; companyName: string | null; quantity: number; costBasisKes: number; hasCostBasis: boolean; costEstimated: boolean; currentPrice: number | null }
    >();
    for (const p of positions) {
      const existing = byTicker.get(p.ticker);
      if (existing) {
        existing.quantity += p.quantity;
        existing.costBasisKes += p.costBasisKes ?? 0;
        existing.hasCostBasis = existing.hasCostBasis && p.costBasisKes != null;
        existing.costEstimated = existing.costEstimated || p.costSource === 'IMPORT_PRICE';
      } else {
        byTicker.set(p.ticker, {
          ticker: p.ticker,
          companyName: p.companyName,
          quantity: p.quantity,
          costBasisKes: p.costBasisKes ?? 0,
          hasCostBasis: p.costBasisKes != null,
          costEstimated: p.costSource === 'IMPORT_PRICE',
          currentPrice: p.currentPrice,
        });
      }
    }

    const consolidated = Array.from(byTicker.values()).map((c) => {
      const costBasisKes = c.hasCostBasis ? c.costBasisKes : null;
      const avgCost = costBasisKes != null && c.quantity > 0 ? costBasisKes / c.quantity : null;
      const marketValueKes = c.currentPrice != null ? c.quantity * c.currentPrice : null;
      const unrealizedGainKes =
        marketValueKes != null && costBasisKes != null ? marketValueKes - costBasisKes : null;

      return {
        ticker: c.ticker,
        companyName: c.companyName,
        quantity: c.quantity,
        avgCost,
        costBasisKes,
        costEstimated: c.costEstimated,
        currentPrice: c.currentPrice,
        marketValueKes,
        unrealizedGainKes,
      };
    });

    return {
      positions,
      consolidated,
      totalCostBasisKes,
      totalMarketValueKes,
      totalUnrealizedGainKes,
    };
  }

  async getRealizedGainsSummary(userId: string, year?: number) {
    const where: {
      userId: string;
      tradeDate?: { gte: Date; lt: Date };
    } = { userId };
    if (year) {
      where.tradeDate = { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) };
    }

    const trades = await this.prisma.realizedGain.findMany({
      where,
      orderBy: { tradeDate: 'desc' },
    });

    const totalRealizedGainKes = trades.reduce((sum, t) => sum + t.realizedGainKes, 0);

    const byTickerMap = new Map<
      string,
      { ticker: string; realizedGainKes: number; proceedsKes: number; costBasisKes: number; tradeCount: number; estimated: boolean }
    >();
    for (const t of trades) {
      const existing = byTickerMap.get(t.ticker);
      if (existing) {
        existing.realizedGainKes += t.realizedGainKes;
        existing.proceedsKes += t.proceedsKes;
        existing.costBasisKes += t.costBasisKes;
        existing.tradeCount += 1;
        existing.estimated = existing.estimated || t.estimated;
      } else {
        byTickerMap.set(t.ticker, {
          ticker: t.ticker,
          realizedGainKes: t.realizedGainKes,
          proceedsKes: t.proceedsKes,
          costBasisKes: t.costBasisKes,
          tradeCount: 1,
          estimated: t.estimated,
        });
      }
    }

    // Gains worked out from an estimated price or cost are flagged so screens can say so.
    const estimatedGainKes = trades.filter((t) => t.estimated).reduce((sum, t) => sum + t.realizedGainKes, 0);

    return {
      totalRealizedGainKes,
      includesEstimates: trades.some((t) => t.estimated),
      estimatedGainKes,
      byTicker: Array.from(byTickerMap.values()).sort((a, b) => b.realizedGainKes - a.realizedGainKes),
      trades,
    };
  }

  listRealizedGains(userId: string) {
    return this.prisma.realizedGain.findMany({
      where: { userId },
      include: { broker: true },
      orderBy: { tradeDate: 'desc' },
    });
  }

  async importStatement(userId: string, filename: string, fileBuffer: Buffer) {
    let text: string;
    try {
      const pdfParse = require('pdf-parse');
      const result = await pdfParse(fileBuffer);
      text = result.text as string;
    } catch (err) {
      await this.prisma.statementImport.create({
        data: { userId, filename, status: 'failed', error: 'Could not read PDF' },
      });
      throw new BadRequestException('Could not read the uploaded PDF');
    }

    const parsed = parseCdscStatement(text);
    if (parsed.holdings.length === 0) {
      await this.prisma.statementImport.create({
        data: {
          userId,
          filename,
          accountNo: parsed.accountNo,
          periodStart: parsed.periodStart,
          periodEnd: parsed.periodEnd,
          status: 'failed',
          error: 'No holdings found in statement',
        },
      });
      throw new BadRequestException('No holdings could be found in this statement');
    }

    const brokers = await this.prisma.broker.findMany({ where: { cdaCode: { not: null } } });
    const brokerByCda = new Map(brokers.map((b) => [b.cdaCode, b]));
    let fallbackBroker = await this.prisma.broker.findUnique({ where: { name: 'Other / Not listed' } });

    let holdingsRead = 0;
    // What this statement lists, per custodian. Only these custodians are brought up to date below.
    const listed = new Map<string, Set<string>>();
    for (const h of parsed.holdings) {
      const broker = brokerByCda.get(h.cdaCode) ?? fallbackBroker;
      if (!broker) continue;

      const ticker = h.ticker.toUpperCase().trim();
      if (!listed.has(broker.id)) listed.set(broker.id, new Set());
      listed.get(broker.id)!.add(ticker);
      const existing = await this.prisma.holding.findUnique({
        where: { userId_brokerId_ticker: { userId, brokerId: broker.id, ticker } },
      });
      // A holding with no cost yet is assumed bought at today's price. One that
      // already has a cost (typed by the user, or from trades) is left alone.
      const estimate = existing?.avgCost == null ? await this.priceAtOrBefore(ticker, new Date()) : null;
      const costFields = estimate ? { avgCost: estimate.price, costSource: 'IMPORT_PRICE', costDate: estimate.at } : {};
      await this.prisma.holding.upsert({
        where: { userId_brokerId_ticker: { userId, brokerId: broker.id, ticker } },
        update: {
          quantity: h.closingBalance,
          companyName: h.companyName,
          ...costFields,
        },
        create: {
          userId,
          brokerId: broker.id,
          ticker,
          companyName: h.companyName,
          quantity: h.closingBalance,
          avgCost: null,
          source: 'STATEMENT',
          ...costFields,
        },
      });
      holdingsRead += 1;
    }

    // A holding an earlier statement created that this one no longer lists was sold or transferred out: set it to zero
    // (the row and its cost history stay). Only custodians this statement covers, and only holdings a statement created,
    // so positions kept by hand (Ziidi Trader, which is not on a CDSC statement) and other custodians are left alone.
    const zeroed = await this.prisma.$transaction(
      [...listed.entries()].map(([brokerId, tickers]) =>
        this.prisma.holding.updateMany({
          where: { userId, brokerId, source: 'STATEMENT', quantity: { gt: 0 }, ticker: { notIn: [...tickers] } },
          data: { quantity: 0 },
        }),
      ),
    );
    const holdingsZeroed = zeroed.reduce((n, r) => n + r.count, 0);

    const trades = await this.recordStatementTrades(userId, parsed, brokerByCda, fallbackBroker);

    // Dividend-line parsing is best-effort - the real CDSC line format is
    // unconfirmed (see statement-parser.ts). Never let it fail the import.
    let dividendsRead = 0;
    for (const d of parsed.dividends ?? []) {
      try {
        const broker = brokerByCda.get(d.cdaCode) ?? fallbackBroker;
        if (!broker || !d.paymentDate) continue;

        const ticker = d.ticker.toUpperCase().trim();
        const existingDividend = await this.prisma.dividend.findFirst({
          where: {
            userId,
            brokerId: broker.id,
            ticker,
            paymentDate: d.paymentDate,
            amountKes: d.amountKes,
          },
        });
        if (existingDividend) continue;

        await this.prisma.dividend.create({
          data: {
            userId,
            brokerId: broker.id,
            ticker,
            amountKes: d.amountKes,
            paymentDate: d.paymentDate,
            source: 'CDSC_IMPORT',
          },
        });
        dividendsRead += 1;
      } catch (err) {
        this.logger.warn(`Skipped a dividend line during import: ${(err as Error).message}`);
      }
    }

    const record = await this.prisma.statementImport.create({
      data: {
        userId,
        filename,
        accountNo: parsed.accountNo,
        periodStart: parsed.periodStart,
        periodEnd: parsed.periodEnd,
        holdingsRead,
        status: 'completed',
      },
    });

    this.logger.log(
      `Imported statement for user ${userId}: ${holdingsRead} holdings, ${holdingsZeroed} zeroed, ${trades.recorded} trades recorded, ${dividendsRead} dividends`,
    );
    return { ...record, holdingsZeroed, trades };
  }

  /**
   * Finds the Sale / Purchase lines on a statement and records them as trades, so a re-upload also brings the trade journal
   * up to date. The statement carries quantities but never prices, so each trade is priced from the last recorded market
   * price on or before its day and flagged as an estimate (source CDSC_IMPORT, and the realized gain it creates is
   * marked estimated). Safe to repeat: a line already recorded is recognised by its statementKey, and a line that matches a
   * trade the member typed in themselves (same custodian, stock, day, side and quantity) is left to that trade.
   * Only blocks whose balances add up are used; the rest are reported, not guessed at.
   */
  private async recordStatementTrades(
    userId: string,
    parsed: ReturnType<typeof parseCdscStatement>,
    brokerByCda: Map<string | null, { id: string; feePercent: number }>,
    fallbackBroker: { id: string; feePercent: number } | null,
  ) {
    const out = {
      recorded: 0,
      alreadyRecorded: 0,
      matchedYours: 0,
      /** Lines found but not recorded because no market price exists for that day or earlier. */
      notPriced: [] as { ticker: string; date: string; side: string; quantity: number }[],
      /** Movements that are not a plain sale or purchase (transfers, bonus issues, allotments): never recorded. */
      otherMovements: [] as { ticker: string; date: string; particulars: string; quantity: number }[],
      /** Stocks whose lines do not add up to the statement's balances: nothing was recorded for them. */
      unreadable: [] as string[],
      /** Stocks where the trades already in the journal disagree with the statement, so the holding keeps the statement's balance. */
      outOfStep: [] as string[],
    };
    const claimed = new Set<string>();
    const touched = new Map<string, { brokerId: string; ticker: string; closing: number }>();

    for (const ledger of parsed.ledgers ?? []) {
      const broker = brokerByCda.get(ledger.cdaCode) ?? fallbackBroker;
      if (!broker) continue;
      const ticker = ledger.ticker.toUpperCase().trim();
      const dealings = ledger.movements.filter((m) => m.kind !== 'OTHER');
      for (const m of ledger.movements.filter((x) => x.kind === 'OTHER')) {
        out.otherMovements.push({ ticker, date: m.date.toISOString().slice(0, 10), particulars: m.particulars || 'Unlabelled movement', quantity: m.quantity });
      }
      // Every listed holding is anchored to the statement below (even with no movements), so a trade typed by hand never drifts it.
      touched.set(`${broker.id}|${ticker}`, { brokerId: broker.id, ticker, closing: ledger.closing });
      if (dealings.length === 0) continue;
      if (!ledger.consistent) {
        out.unreadable.push(ticker);
        continue;
      }

      for (const m of dealings) {
        const day = m.date.toISOString().slice(0, 10);
        const side = m.kind as 'BUY' | 'SELL';
        const key = [ledger.cdaCode, ticker, day, side, m.quantity, m.balanceAfter].join('|');

        if (await this.prisma.trade.findFirst({ where: { userId, statementKey: key }, select: { id: true } })) {
          out.alreadyRecorded += 1;
          continue;
        }
        const yours = await this.prisma.trade.findFirst({
          where: {
            userId,
            brokerId: broker.id,
            ticker,
            side,
            quantity: m.quantity,
            statementKey: null,
            tradeDate: { gte: m.date, lt: new Date(m.date.getTime() + 86_400_000) },
            id: { notIn: [...claimed] },
          },
          select: { id: true },
        });
        if (yours) {
          claimed.add(yours.id);
          out.matchedYours += 1;
          continue;
        }
        const price = await this.priceAtOrBefore(ticker, new Date(m.date.getTime() + 86_400_000 - 1));
        if (!price) {
          out.notPriced.push({ ticker, date: day, side, quantity: m.quantity });
          continue;
        }
        const feesKes = (m.quantity * price.price * broker.feePercent) / 100;
        await this.prisma.trade.create({
          data: {
            userId,
            brokerId: broker.id,
            ticker,
            companyName: parsed.holdings.find((h) => h.ticker.toUpperCase().trim() === ticker)?.companyName,
            side,
            quantity: m.quantity,
            pricePerShare: price.price,
            feesKes,
            totalKes: this.computeTotal(side, m.quantity, price.price, feesKes),
            tradeDate: m.date,
            notes: 'Found on your CDSC statement. The quantity is from the statement; the price is the last recorded market price on or before that day, so it is an estimate. Edit it to your contract-note price.',
            source: 'CDSC_IMPORT',
            statementKey: key,
            priceEstimated: true,
          },
        });
        out.recorded += 1;
      }
    }

    // Anchor each listed holding that has trades: whatever the trades do not explain is the opening balance, so replaying
    // them lands exactly on the statement's closing balance (plus any trade dated after the statement).
    const periodEnd = parsed.periodEnd ? new Date(parsed.periodEnd.getTime() + 86_400_000) : null;
    for (const t of touched.values()) {
      const all = await this.prisma.trade.findMany({ where: { userId, brokerId: t.brokerId, ticker: t.ticker }, select: { side: true, quantity: true, tradeDate: true } });
      if (all.length === 0) continue;
      const net = all.filter((x) => !periodEnd || x.tradeDate < periodEnd).reduce((n, x) => n + (x.side === 'BUY' ? x.quantity : -x.quantity), 0);
      const openingQuantity = t.closing - net;
      if (openingQuantity < 0) {
        out.outOfStep.push(t.ticker);
        continue;
      }
      const holding = await this.prisma.holding.findUnique({ where: { userId_brokerId_ticker: { userId, brokerId: t.brokerId, ticker: t.ticker } } });
      if (!holding) continue;
      // The opening shares cost what the holding was already costed at (typed by the member, or the import estimate).
      const keep = holding.openingQuantity > 0 && holding.openingCost != null;
      const openingCost = keep ? holding.openingCost : holding.avgCost;
      // Only a cost the member typed themselves is real; the import-day price and trade averages are estimates.
      const openingCostEstimated = keep ? holding.openingCostEstimated : holding.costSource !== 'MANUAL';
      await this.prisma.holding.update({ where: { id: holding.id }, data: { openingQuantity, openingCost, openingCostEstimated } });
      await this.syncHolding(userId, t.brokerId, t.ticker, holding.companyName);
    }
    return out;
  }

  listStatementImports(userId: string) {
    return this.prisma.statementImport.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createDividend(userId: string, dto: CreateDividendDto) {
    await this.findBrokerOrThrow(dto.brokerId);
    return this.prisma.dividend.create({
      data: {
        userId,
        brokerId: dto.brokerId,
        ticker: dto.ticker.toUpperCase().trim(),
        companyName: dto.companyName,
        amountKes: dto.amountKes,
        paymentDate: new Date(dto.paymentDate),
        notes: dto.notes,
        source: 'MANUAL',
      },
    });
  }

  listDividends(userId: string) {
    return this.prisma.dividend.findMany({
      where: { userId },
      include: { broker: true },
      orderBy: { paymentDate: 'desc' },
    });
  }

  async updateDividend(userId: string, dividendId: string, dto: UpdateDividendDto) {
    const existing = await this.prisma.dividend.findUnique({ where: { id: dividendId } });
    if (!existing || existing.userId !== userId) throw new NotFoundException('Dividend not found');

    if (dto.brokerId) await this.findBrokerOrThrow(dto.brokerId);

    return this.prisma.dividend.update({
      where: { id: dividendId },
      data: {
        brokerId: dto.brokerId ?? existing.brokerId,
        ticker: dto.ticker ? dto.ticker.toUpperCase().trim() : existing.ticker,
        companyName: dto.companyName ?? existing.companyName,
        amountKes: dto.amountKes ?? existing.amountKes,
        paymentDate: dto.paymentDate ? new Date(dto.paymentDate) : existing.paymentDate,
        notes: dto.notes ?? existing.notes,
      },
    });
  }

  async deleteDividend(userId: string, dividendId: string) {
    const existing = await this.prisma.dividend.findUnique({ where: { id: dividendId } });
    if (!existing || existing.userId !== userId) throw new NotFoundException('Dividend not found');

    await this.prisma.dividend.delete({ where: { id: dividendId } });
    return { success: true };
  }

  async getYieldOnCost(userId: string) {
    const [portfolio, sinceDate] = await Promise.all([
      this.getPortfolio(userId),
      Promise.resolve(new Date(Date.now() - YIELD_LOOKBACK_DAYS * 24 * 60 * 60 * 1000)),
    ]);

    const dividends = await this.prisma.dividend.findMany({
      where: { userId, paymentDate: { gte: sinceDate } },
    });

    const dividendsByTicker = new Map<string, number>();
    for (const d of dividends) {
      dividendsByTicker.set(d.ticker, (dividendsByTicker.get(d.ticker) ?? 0) + d.amountKes);
    }

    return portfolio.consolidated
      .filter((c) => c.costBasisKes != null && c.costBasisKes > 0)
      .map((c) => {
        const annualDividendsKes = dividendsByTicker.get(c.ticker) ?? 0;
        const costBasisKes = c.costBasisKes as number;
        return {
          ticker: c.ticker,
          companyName: c.companyName,
          annualDividendsKes,
          costBasisKes,
          yieldOnCostPct: (annualDividendsKes / costBasisKes) * 100,
        };
      })
      .sort((a, b) => b.yieldOnCostPct - a.yieldOnCostPct);
  }
}
