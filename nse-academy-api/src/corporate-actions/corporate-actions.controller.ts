import { Body, Controller, Delete, Get, Header, NotFoundException, Param, Post, Put, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminAuthGuard } from '../admin/admin-auth.guard';
import { CorporateActionsService } from './corporate-actions.service';

const TICKER = /^[A-Za-z0-9.-]{1,12}$/;

/** The dividend calendar. Read by visitors and crawlers with no login: only published announcements, nothing about members. */
@ApiTags('public-corporate-actions')
@Controller('public/corporate-actions')
export class PublicCorporateActionsController {
  constructor(private actions: CorporateActionsService) {}

  @Get()
  @Header('Cache-Control', 'public, max-age=300, s-maxage=600')
  @ApiOperation({ summary: 'Upcoming and recent dividends and other company announcements (no login)' })
  calendar() {
    return this.actions.calendar();
  }

  @Get(':ticker')
  @Header('Cache-Control', 'public, max-age=300, s-maxage=600')
  @ApiOperation({ summary: "One company's announcements over the last two years (no login)" })
  async forTicker(@Param('ticker') ticker: string) {
    if (!TICKER.test(ticker)) throw new NotFoundException('Unknown ticker');
    return this.actions.forTicker(ticker);
  }
}

@ApiTags('admin-corporate-actions')
@Controller('admin/corporate-actions')
@UseGuards(AdminAuthGuard)
export class AdminCorporateActionsController {
  constructor(private actions: CorporateActionsService) {}

  @Get()
  list() {
    return this.actions.listAll();
  }

  @Post()
  create(@Body() body: Record<string, unknown>) {
    return this.actions.create(body);
  }

  // Declared before ':id' so "extract" is not taken for an id.
  @Post('extract')
  @ApiOperation({ summary: 'Draft an announcement from pasted text. Saves nothing.' })
  extract(@Body() body: { text?: string }) {
    return this.actions.extract(body?.text ?? '');
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() body: Record<string, unknown>) {
    return this.actions.update(id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.actions.remove(id);
  }
}
