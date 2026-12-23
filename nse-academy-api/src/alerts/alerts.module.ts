import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AlertsController, NotificationsController } from './alerts.controller';
import { AlertsService } from './alerts.service';

@Module({
  imports: [PrismaModule],
  controllers: [AlertsController, NotificationsController],
  providers: [AlertsService],
  exports: [AlertsService],
})
export class AlertsModule {}
