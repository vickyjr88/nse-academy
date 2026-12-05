import { Body, Controller, Delete, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { AdminAuthGuard } from '../admin/admin-auth.guard';
import { BroadcastService } from './broadcast.service';
import { ComposeBroadcastDto } from './dto/compose-broadcast.dto';
import { BroadcastDraftDto } from './dto/broadcast-draft.dto';

@ApiTags('admin')
@ApiHeader({ name: 'x-admin-key', required: true, description: 'Admin API key' })
@UseGuards(AdminAuthGuard)
@Controller('admin/broadcast')
export class BroadcastController {
  constructor(private broadcast: BroadcastService) {}

  @Get('audience')
  @ApiOperation({ summary: 'Preview how many users a broadcast would reach' })
  @ApiQuery({ name: 'tier', required: false, enum: ['free', 'intermediary', 'premium'] })
  @ApiQuery({ name: 'tagId', required: false, description: 'Restrict to users with this tag, combined with tier as an AND filter' })
  getAudience(
    @Query('tier') tier?: 'free' | 'intermediary' | 'premium',
    @Query('tagId') tagId?: string,
  ) {
    return this.broadcast.getAudiencePreview(tier, tagId);
  }

  @Post('send')
  @ApiOperation({ summary: 'Compose and immediately send an announcement email to all (or filtered) users' })
  send(@Body() dto: ComposeBroadcastDto) {
    return this.broadcast.composeAndSend(dto);
  }

  @Get('drafts')
  @ApiOperation({ summary: 'Campaigns saved to be sent later' })
  listDrafts() {
    return this.broadcast.listDrafts();
  }

  @Post('drafts')
  @ApiOperation({ summary: 'Save a campaign as a draft. Nothing is sent; the audience is worked out when it is sent.' })
  createDraft(@Body() dto: BroadcastDraftDto) {
    return this.broadcast.createDraft(dto);
  }

  @Put('drafts/:id')
  @ApiOperation({ summary: 'Change a saved draft' })
  updateDraft(@Param('id') id: string, @Body() dto: BroadcastDraftDto) {
    return this.broadcast.updateDraft(id, dto);
  }

  @Delete('drafts/:id')
  @ApiOperation({ summary: 'Delete a saved draft' })
  deleteDraft(@Param('id') id: string) {
    return this.broadcast.deleteDraft(id);
  }

  @Get('campaigns')
  @ApiOperation({ summary: 'List past broadcast campaigns sent from this admin panel (paginated)' })
  @ApiQuery({ name: 'page', required: false, example: 1 })
  @ApiQuery({ name: 'limit', required: false, example: 20 })
  listCampaigns(@Query('page') page = '1', @Query('limit') limit = '20') {
    return this.broadcast.listCampaigns({
      page: parseInt(page, 10),
      limit: parseInt(limit, 10),
    });
  }
}
