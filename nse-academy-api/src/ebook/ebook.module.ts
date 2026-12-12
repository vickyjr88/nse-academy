import { Module } from '@nestjs/common';
import { EbookService } from './ebook.service';
import { EbookController } from './ebook.controller';
import { EbookAdminController } from './ebook-admin.controller';
import { CatalogueService } from './catalogue.service';
import { EbookPlayService } from './ebook-play.service';
import { GooglePlayModule } from '../google-play/google-play.module';

@Module({
  imports: [GooglePlayModule],
  controllers: [EbookController, EbookAdminController],
  providers: [EbookService, CatalogueService, EbookPlayService],
  exports: [EbookService, EbookPlayService],
})
export class EbookModule {}
