import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleAuth } from 'google-auth-library';
import { PrismaService } from '../prisma/prisma.service';

/** Where in the app a tap on a notification should land, by notification type. */
export function routeForNotification(type: string): string {
  switch (type) {
    case 'PRICE_ALERT':
      return '/tools/alerts';
    case 'PORTFOLIO_WATCH':
      return '/tools/portfolio';
    case 'ADVISOR_QUERY':
    case 'ADVISOR_QUERY_ANSWERED':
      return '/advisers/questions';
    case 'ADVISOR_INSIGHT':
      return '/advisers/insights';
    case 'ADVISOR_ALERT':
      return '/advisers';
    default:
      return '/tools/alerts';
  }
}

export interface PushMessage {
  type: string;
  title: string;
  body: string;
  /** Where a tap lands in the app; defaults to the screen for `type`. */
  route?: string;
  /** Sent along so the app can count opens of an announcement. */
  campaignId?: string;
}

export interface PushTally {
  devices: number;
  sent: number;
  failed: number;
  /** Phones Firebase no longer recognises (app removed or reinstalled); their tokens are deleted. */
  removed: number;
}

/** The Android notification channel the app creates (see the app's AndroidManifest and push_gateway.dart). */
export const ANDROID_CHANNEL_ID = 'nse_updates';
const PUSH_CONCURRENCY = 20;

/**
 * Push notifications to the Android app through Firebase Cloud Messaging. Off until FIREBASE_SERVICE_ACCOUNT_JSON (a
 * Firebase service-account key, as JSON or base64) is set; until then every call is a quiet no-op, so nothing that creates
 * a notification can fail because push is not configured. A device only has a token here if the member switched
 * notifications on in the app, and the app removes it when they switch them off or sign out.
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  private auth: GoogleAuth | null = null;
  private projectId: string | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  get enabled(): boolean {
    return !!this.config.get<string>('FIREBASE_SERVICE_ACCOUNT_JSON');
  }

  private init(): GoogleAuth {
    if (this.auth) return this.auth;
    const raw = (this.config.get<string>('FIREBASE_SERVICE_ACCOUNT_JSON') || '').trim();
    const credentials = JSON.parse(raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'));
    this.projectId = credentials.project_id;
    this.auth = new GoogleAuth({ credentials, scopes: ['https://www.googleapis.com/auth/firebase.messaging'] });
    return this.auth;
  }

  async register(userId: string, token: string, platform = 'android') {
    if (!token || token.length < 20 || token.length > 4096) return { registered: false };
    const now = new Date();
    // A token belongs to one phone; if a different member signs in on it, it moves to them.
    await this.prisma.deviceToken.upsert({
      where: { token },
      create: { token, userId, platform, lastSeenAt: now },
      update: { userId, platform, lastSeenAt: now },
    });
    return { registered: true };
  }

  async unregister(userId: string, token: string) {
    await this.prisma.deviceToken.deleteMany({ where: { token, userId } });
    return { registered: false };
  }

  /** Sends one notification to every phone the member has switched notifications on for. Never throws. `route` overrides where a tap lands. */
  async notifyUser(userId: string, n: PushMessage): Promise<void> {
    if (!this.enabled) return;
    try {
      const devices = await this.prisma.deviceToken.findMany({ where: { userId }, select: { token: true } });
      if (devices.length === 0) return;
      await this.sendToTokens(devices.map((d) => d.token), n, `user ${userId}`);
    } catch (err) {
      this.logger.error(`Push to user ${userId} failed: ${(err as Error).message}`);
    }
  }

  /**
   * One notification to many members (an admin announcement). Phones are sent to a few at a time so a large audience
   * neither floods FCM nor holds the API up. Never throws; returns how many phones it reached.
   */
  async notifyMany(userIds: string[], n: PushMessage): Promise<PushTally> {
    const tally: PushTally = { devices: 0, sent: 0, failed: 0, removed: 0 };
    if (!this.enabled || userIds.length === 0) return tally;
    try {
      for (let i = 0; i < userIds.length; i += 500) {
        const devices = await this.prisma.deviceToken.findMany({ where: { userId: { in: userIds.slice(i, i + 500) } }, select: { token: true } });
        const t = await this.sendToTokens(devices.map((d) => d.token), n, 'announcement');
        tally.devices += t.devices;
        tally.sent += t.sent;
        tally.failed += t.failed;
        tally.removed += t.removed;
      }
    } catch (err) {
      this.logger.error(`Announcement push failed: ${(err as Error).message}`);
    }
    return tally;
  }

  /** Phones with notifications switched on, and how many members they belong to. */
  async reach(): Promise<{ configured: boolean; devices: number; members: number }> {
    const [devices, members] = await Promise.all([
      this.prisma.deviceToken.count(),
      this.prisma.deviceToken.groupBy({ by: ['userId'] }).then((r) => r.length),
    ]);
    return { configured: this.enabled, devices, members };
  }

  private async sendToTokens(tokens: string[], n: PushMessage, who: string): Promise<PushTally> {
    const tally: PushTally = { devices: tokens.length, sent: 0, failed: 0, removed: 0 };
    if (tokens.length === 0) return tally;
    const auth = this.init();
    const url = `https://fcm.googleapis.com/v1/projects/${this.projectId}/messages:send`;
    const body = n.body.length > 180 ? `${n.body.slice(0, 177)}...` : n.body;
    const data: Record<string, string> = { route: n.route ?? routeForNotification(n.type), type: n.type };
    if (n.campaignId) data.campaignId = n.campaignId;
    for (let i = 0; i < tokens.length; i += PUSH_CONCURRENCY) {
      await Promise.all(
        tokens.slice(i, i + PUSH_CONCURRENCY).map(async (token) => {
          try {
            const res = await auth.request<any>({
              url,
              method: 'POST',
              data: { message: { token, notification: { title: n.title, body }, data, android: { priority: 'HIGH', notification: { channel_id: ANDROID_CHANNEL_ID } } } },
              validateStatus: () => true,
            });
            if (res.status === 404 || res.data?.error?.details?.some((d: any) => d.errorCode === 'UNREGISTERED')) {
              await this.prisma.deviceToken.deleteMany({ where: { token } });
              tally.removed++;
            } else if (res.status >= 300) {
              tally.failed++;
              this.logger.warn(`FCM answered ${res.status} for a push to ${who}`);
            } else {
              tally.sent++;
            }
          } catch (err) {
            tally.failed++;
            this.logger.warn(`Push to ${who} failed: ${(err as Error).message}`);
          }
        }),
      );
    }
    return tally;
  }
}
