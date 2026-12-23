import { Module } from '@nestjs/common';
import { ReengagementModule } from '../reengagement/reengagement.module';
import { AdminAnnouncementsController } from './announcements.controller';
import { AnnouncementsService } from './announcements.service';

@Module({
  imports: [ReengagementModule],
  controllers: [AdminAnnouncementsController],
  providers: [AnnouncementsService],
})
export class AnnouncementsModule {}
