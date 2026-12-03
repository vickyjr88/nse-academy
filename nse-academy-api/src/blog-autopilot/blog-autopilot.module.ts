import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { MarketReportModule } from '../market-report/market-report.module';
import { MarketDataModule } from '../market-data/market-data.module';
import { CorporateActionsModule } from '../corporate-actions/corporate-actions.module';
import { TavilyModule } from '../tavily/tavily.module';
import { OpenRouterModule } from '../openrouter/openrouter.module';
import { AdminNotifierModule } from '../admin-notifier/admin-notifier.module';
import { BlogAutopilotController } from './blog-autopilot.controller';
import { BlogAutopilotService } from './blog-autopilot.service';
import { StrapiArticlesService } from './strapi-articles.service';

@Module({
  imports: [PrismaModule, MarketReportModule, MarketDataModule, CorporateActionsModule, TavilyModule, OpenRouterModule, AdminNotifierModule],
  controllers: [BlogAutopilotController],
  providers: [BlogAutopilotService, StrapiArticlesService],
  exports: [BlogAutopilotService],
})
export class BlogAutopilotModule {}
