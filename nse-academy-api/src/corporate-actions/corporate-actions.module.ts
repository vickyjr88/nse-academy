import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AdminCorporateActionsController, PublicCorporateActionsController } from './corporate-actions.controller';
import { CorporateActionsService } from './corporate-actions.service';
import { CorporateActionAlertsService } from './corporate-action-alerts.service';

@Module({
  imports: [PrismaModule],
  controllers: [PublicCorporateActionsController, AdminCorporateActionsController],
  providers: [CorporateActionsService, CorporateActionAlertsService],
  exports: [CorporateActionsService],
})
export class CorporateActionsModule {}
