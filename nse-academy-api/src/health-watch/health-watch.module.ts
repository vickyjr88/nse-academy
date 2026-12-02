import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { MarketingModule } from '../marketing/marketing.module';
import { HealthWatchService } from './health-watch.service';

@Module({
  imports: [PrismaModule, MarketingModule],
  providers: [HealthWatchService],
})
export class HealthWatchModule {}
