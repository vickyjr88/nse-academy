import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { GooglePlayClient } from './google-play.client';

/** Shared by plan subscriptions (payments) and one-off ebook purchases (ebook). */
@Module({
  imports: [ConfigModule],
  providers: [GooglePlayClient],
  exports: [GooglePlayClient],
})
export class GooglePlayModule {}
