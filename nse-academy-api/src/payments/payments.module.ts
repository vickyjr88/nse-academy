import { Module } from '@nestjs/common';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { PlayBillingService } from './play-billing.service';
import { GooglePlayModule } from '../google-play/google-play.module';
import { PrismaModule } from '../prisma/prisma.module';
import { ConfigModule } from '@nestjs/config';
import { ReferralsModule } from '../referrals/referrals.module';
import { EbookModule } from '../ebook/ebook.module';

@Module({
  imports: [PrismaModule, ConfigModule, ReferralsModule, EbookModule, GooglePlayModule],
  controllers: [PaymentsController],
  providers: [PaymentsService, PlayBillingService],
})
export class PaymentsModule {}
