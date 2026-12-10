import { Module } from '@nestjs/common';
import { EbookService } from './ebook.service';
import { EbookController } from './ebook.controller';
import { EbookAdminController } from './ebook-admin.controller';
import { CatalogueService } from './catalogue.service';

@Module({
  controllers: [EbookController, EbookAdminController],
  providers: [EbookService, CatalogueService],
  exports: [EbookService],
})
export class EbookModule {}
