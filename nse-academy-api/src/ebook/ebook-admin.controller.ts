import { BadRequestException, Body, Controller, Get, Param, Post, Put, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminAuthGuard } from '../admin/admin-auth.guard';
import { CatalogueService, MAX_FILE_BYTES } from './catalogue.service';
import { ImportEbookFileDto, SaveEbookDto } from './dto/save-ebook.dto';

@ApiTags('admin')
@UseGuards(AdminAuthGuard)
@Controller('admin/ebooks')
export class EbookAdminController {
  constructor(private catalogue: CatalogueService) {}

  @Get()
  @ApiOperation({ summary: 'Every ebook and add-on, with sales' })
  list() {
    return this.catalogue.adminList();
  }

  @Get('courses')
  @ApiOperation({ summary: 'Add-on courses an ebook can be attached to' })
  courses() {
    return this.catalogue.addonCourses();
  }

  @Post()
  create(@Body() body: SaveEbookDto) {
    return this.catalogue.create(body);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() body: SaveEbookDto) {
    return this.catalogue.update(id, body);
  }

  @Post(':id/file')
  @ApiOperation({ summary: 'Upload the PDF or EPUB for an ebook' })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_FILE_BYTES, files: 1 } }))
  upload(@Param('id') id: string, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Choose a file to upload.');
    // Multer reads the name as latin1; browsers send UTF-8.
    return this.catalogue.saveFile(id, file.buffer, Buffer.from(file.originalname, 'latin1').toString('utf8'));
  }

  @Post(':id/import-dexter')
  @ApiOperation({ summary: 'Copy the file Dexter holds into our own storage' })
  import(@Param('id') id: string, @Body() body: ImportEbookFileDto) {
    return this.catalogue.importFromDexter(id, body.dexterProductId);
  }
}
