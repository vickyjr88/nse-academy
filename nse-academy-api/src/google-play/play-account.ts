import * as crypto from 'crypto';
import { ConfigService } from '@nestjs/config';

/** The opaque id the app attaches to a purchase (Play's obfuscatedAccountId). It carries no personal data. */
export function playAccountId(config: ConfigService, userId: string): string {
  const secret = config.get<string>('JWT_SECRET') || process.env.JWT_SECRET || 'changeme';
  return crypto.createHmac('sha256', secret).update(`play:${userId}`).digest('hex');
}
