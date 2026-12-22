import { Module } from '@nestjs/common';
import { ReengagementService } from './reengagement.service';
import { AdminReengagementController, PublicRemindersController, RemindersController } from './reengagement.controller';

@Module({
  controllers: [RemindersController, PublicRemindersController, AdminReengagementController],
  providers: [ReengagementService],
  exports: [ReengagementService],
})
export class ReengagementModule {}
