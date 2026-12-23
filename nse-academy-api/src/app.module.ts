import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { ProfilerModule } from './profiler/profiler.module';
import { StockAdvisorModule } from './stock-advisor/stock-advisor.module';
import { FinancialAdvisorModule } from './financial-advisors/financial-advisor.module';
import { PaymentsModule } from './payments/payments.module';
import { ReferralsModule } from './referrals/referrals.module';
import { AdminModule } from './admin/admin.module';
import { EbookModule } from './ebook/ebook.module';
import { CorporateModule } from './corporate/corporate.module';
import { ContactModule } from './contact/contact.module';
import { LeadsModule } from './leads/leads.module';
import { BrevoModule } from './brevo/brevo.module';
import { CommunityModule } from './community/community.module';
import { EmailSuppressionModule } from './email-suppression/email-suppression.module';
import { AllocationModule } from './allocation/allocation.module';
import { ModelPortfoliosModule } from './model-portfolios/model-portfolios.module';
import { ResearchModule } from './research/research.module';
import { BlogAutopilotModule } from './blog-autopilot/blog-autopilot.module';
import { PaystackModule } from './paystack/paystack.module';
import { OpenRouterModule } from './openrouter/openrouter.module';
import { TavilyModule } from './tavily/tavily.module';
import { AdminNotifierModule } from './admin-notifier/admin-notifier.module';
import { ReportsModule } from './reports/reports.module';
import { MarketReportModule } from './market-report/market-report.module';
import { ScheduleModule } from '@nestjs/schedule';
import { MarketDataModule } from './market-data/market-data.module';
import { JournalModule } from './journal/journal.module';
import { PortfolioWatchModule } from './portfolio-watch/portfolio-watch.module';
import { CampaignsModule } from './campaigns/campaigns.module';
import { MonitoringModule } from './monitoring/monitoring.module';
import { AdminOpsModule } from './admin-ops/admin-ops.module';
import { AdminAuditModule } from './admin-audit/admin-audit.module';
import { ActivityModule } from './activity/activity.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { BrokersModule } from './brokers/brokers.module';
import { AlertsModule } from './alerts/alerts.module';
import { PushModule } from './push/push.module';
import { BroadcastModule } from './broadcast/broadcast.module';
import { LifecycleModule } from './lifecycle/lifecycle.module';
import { BrevoWebhookModule } from './brevo-webhook/brevo-webhook.module';
import { MarketingModule } from './marketing/marketing.module';
import { HealthWatchModule } from './health-watch/health-watch.module';
import { WatchlistModule } from './watchlist/watchlist.module';
import { CorporateActionsModule } from './corporate-actions/corporate-actions.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ReengagementModule } from './reengagement/reengagement.module';
import { AnnouncementsModule } from './announcements/announcements.module';
import { ReengagementSignalsModule } from './reengagement/signals.service';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 100,
      },
    ]),
    ScheduleModule.forRoot(),
    PrismaModule,
    ReengagementSignalsModule,
    ReengagementModule,
    AnnouncementsModule,
    AuthModule,
    UsersModule,
    ProfilerModule,
    StockAdvisorModule,
    FinancialAdvisorModule,
    PaymentsModule,
    ReferralsModule,
    AdminModule,
    EbookModule,
    CorporateModule,
    ContactModule,
    BrevoModule,
    CommunityModule,
    EmailSuppressionModule,
    AllocationModule,
    ModelPortfoliosModule,
    ResearchModule,
    BlogAutopilotModule,
    PaystackModule,
    OpenRouterModule,
    TavilyModule,
    AdminNotifierModule,
    ReportsModule,
    MarketReportModule,
    LeadsModule,
    MarketDataModule,
    JournalModule,
    PortfolioWatchModule,
    CampaignsModule,
    MonitoringModule,
    AdminOpsModule,
    AdminAuditModule,
    ActivityModule,
    AnalyticsModule,
    BrokersModule,
    AlertsModule,
    PushModule,
    BroadcastModule,
    LifecycleModule,
    BrevoWebhookModule,
    MarketingModule,
    HealthWatchModule,
    WatchlistModule,
    CorporateActionsModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
