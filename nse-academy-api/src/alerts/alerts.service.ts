import { BadRequestException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { PushService } from '../push/push.service';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { BrevoService } from '../brevo/brevo.service';
import { renderEmailHtml, renderEmailText } from '../brevo/email-template';
import { CreateAlertDto } from './dto/create-alert.dto';
import { UpdateAlertDto } from './dto/update-alert.dto';
import { currencyFor } from '../market-data/quote-status';
import { publicSiteUrl } from '../site-url';

interface NewNotification {
  userId: string;
  type: string;
  title: string;
  body: string;
  link?: string;
}

/** A member can keep this many alerts waiting at once, so a runaway form cannot fill the table. */
export const MAX_PENDING_ALERTS = 50;

/** The amount as the member should read it: shillings for most counters, US dollars for the dollar ones. */
export function alertMoney(ticker: string, amount: number): string {
  return `${currencyFor(ticker) === 'USD' ? 'US$' : 'KSh'} ${amount}`;
}

/** Whether the price has already reached the target, so the alert would fire at the next price update. */
export function alreadyMet(direction: string, target: number, price: number | null | undefined): boolean {
  if (!price) return false;
  return direction === 'ABOVE' ? price >= target : price <= target;
}

@Injectable()
export class AlertsService {
  private readonly logger = new Logger(AlertsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly brevo: BrevoService,
    private readonly config: ConfigService,
    @Optional() private readonly push?: PushService,
  ) {}

  private webUrl(): string {
    return (
      publicSiteUrl((key) => this.config.get<string>(key))
    );
  }

  /** The latest recorded price for a stock, or null when we have never priced it. */
  private async latestPrice(ticker: string): Promise<number | null> {
    const row = await this.prisma.stockPrice.findFirst({ where: { ticker, price: { gt: 0 } }, orderBy: { timestamp: 'desc' }, select: { price: true } });
    return row?.price ?? null;
  }

  /** Created alerts say whether the price is already past the target, so the screen can warn that it will fire at once. */
  async createAlert(userId: string, dto: CreateAlertDto) {
    const ticker = dto.ticker.toUpperCase().trim();
    const price = await this.latestPrice(ticker);
    if (price === null) throw new BadRequestException(`We have no prices for "${ticker}". Check the stock code.`);
    const waiting = await this.prisma.priceAlert.count({ where: { userId, status: 'pending' } });
    if (waiting >= MAX_PENDING_ALERTS) {
      throw new BadRequestException(`You can have up to ${MAX_PENDING_ALERTS} active alerts. Delete one you no longer need first.`);
    }
    const alert = await this.prisma.priceAlert.create({ data: { userId, ticker, targetPrice: dto.targetPrice, direction: dto.direction } });
    return { ...alert, alreadyMet: alreadyMet(alert.direction, alert.targetPrice, price) };
  }

  /**
   * Changes the target or the direction. An alert that has already fired is armed again by editing it, because the member
   * is asking for a new alert on the same stock: it goes back to waiting and fires once more when the price gets there.
   */
  async updateAlert(userId: string, id: string, dto: UpdateAlertDto) {
    const existing = await this.prisma.priceAlert.findUnique({ where: { id } });
    if (!existing || existing.userId !== userId) throw new NotFoundException('Alert not found');
    if (dto.targetPrice === undefined && dto.direction === undefined) {
      throw new BadRequestException('Give a new target price or direction.');
    }
    const targetPrice = dto.targetPrice ?? existing.targetPrice;
    const direction = dto.direction ?? existing.direction;
    const alert = await this.prisma.priceAlert.update({ where: { id }, data: { targetPrice, direction, status: 'pending', triggeredAt: null } });
    return { ...alert, alreadyMet: alreadyMet(alert.direction, alert.targetPrice, await this.latestPrice(alert.ticker)) };
  }

  listAlerts(userId: string) {
    return this.prisma.priceAlert.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async deleteAlert(userId: string, id: string) {
    const existing = await this.prisma.priceAlert.findUnique({ where: { id } });
    if (!existing || existing.userId !== userId) throw new NotFoundException('Alert not found');
    await this.prisma.priceAlert.delete({ where: { id } });
    return { success: true };
  }

  listNotifications(userId: string) {
    return this.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async markRead(userId: string, id: string) {
    const existing = await this.prisma.notification.findUnique({ where: { id } });
    if (!existing || existing.userId !== userId) throw new NotFoundException('Notification not found');
    return this.prisma.notification.update({ where: { id }, data: { read: true } });
  }

  async markAllRead(userId: string) {
    await this.prisma.notification.updateMany({
      where: { userId, read: false },
      data: { read: true },
    });
    return { success: true };
  }

  async unreadCount(userId: string) {
    const count = await this.prisma.notification.count({ where: { userId, read: false } });
    return { count };
  }

  private async createNotification(input: NewNotification) {
    const created = await this.prisma.notification.create({ data: input });
    void this.push?.notifyUser(input.userId, { type: input.type, title: input.title, body: input.body });
    return created;
  }

  /**
   * Called after each market-data poll with the tickers/prices just saved.
   * One-shot: a matched alert is marked 'triggered' and never re-fires, even
   * if the price keeps moving further past the target.
   */
  async checkAlertsForTickers(prices: { ticker: string; price: number }[]) {
    for (const { ticker, price } of prices) {
      if (!ticker || !price) continue;

      const matches = await this.prisma.priceAlert.findMany({
        where: {
          ticker,
          status: 'pending',
          OR: [
            { direction: 'ABOVE', targetPrice: { lte: price } },
            { direction: 'BELOW', targetPrice: { gte: price } },
          ],
        },
      });

      for (const alert of matches) {
        try {
          await this.fireAlert(alert, price);
        } catch (err) {
          this.logger.error(
            `Failed to fire alert ${alert.id} for ${ticker}: ${(err as Error).message}`,
          );
        }
      }
    }
  }

  private async fireAlert(
    alert: { id: string; userId: string; ticker: string; targetPrice: number; direction: string },
    price: number,
  ) {
    const directionWord = alert.direction === 'ABOVE' ? 'crossed above' : 'dropped below';
    const target = alertMoney(alert.ticker, alert.targetPrice);
    const title = `${alert.ticker} ${directionWord} ${target}`;
    const body = `${alert.ticker} is now trading at ${alertMoney(alert.ticker, price)}, ${directionWord} your target of ${target}.`;
    const link = `${this.webUrl()}/dashboard/alerts`;

    await this.createNotification({
      userId: alert.userId,
      type: 'PRICE_ALERT',
      title,
      body,
      link,
    });

    const user = await this.prisma.user.findUnique({ where: { id: alert.userId } });
    if (user) {
      const infoBox = `Current price: <strong>${alertMoney(alert.ticker, price)}</strong> &middot; Target: ${target} &middot; ${alert.direction === 'ABOVE' ? 'Above' : 'Below'}`;
      await this.brevo.sendTransactional({
        to: { email: user.email, name: user.name },
        subject: title,
        htmlContent: renderEmailHtml({
          eyebrow: 'Price Alert',
          heading: title,
          bodyHtml: [`Your price alert for <strong>${alert.ticker}</strong> has been triggered.`],
          infoBox,
          button: { label: 'View Your Alerts', url: link },
          siteUrl: this.webUrl(),
        }),
        textContent: renderEmailText({
          heading: title,
          bodyText: [body],
          button: { label: 'Your alerts', url: link },
          siteUrl: this.webUrl(),
        }),
        tags: ['price-alert'],
      });
    }

    await this.prisma.priceAlert.update({
      where: { id: alert.id },
      data: { status: 'triggered', triggeredAt: new Date() },
    });
  }
}
