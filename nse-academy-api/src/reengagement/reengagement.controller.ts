import { BadRequestException, Body, Controller, Get, HttpCode, Param, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsBoolean, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AdminAuthGuard } from '../admin/admin-auth.guard';
import { ReengagementService } from './reengagement.service';

class ReminderPreferenceDto {
  @IsBoolean()
  enabled!: boolean;
}

class UpdateConfigDto {
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @IsBoolean() promotionalAllowed?: boolean;
  @IsOptional() @IsBoolean() emailEnabled?: boolean;
  @IsOptional() @IsBoolean() pushEnabled?: boolean;
  @IsOptional() @IsBoolean() inAppEnabled?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(50) holdoutPct?: number;
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) disabledRules?: string[];
}

class UnsubscribeDto {
  @IsString() @MaxLength(64) u!: string;
  @IsString() @MaxLength(64) t!: string;
}

/** The member's own switch for tips and reminders (account settings). */
@ApiTags('reminders')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('reminders')
export class RemindersController {
  constructor(private svc: ReengagementService) {}

  @Get()
  get(@Req() req: { user: { id: string } }) {
    return this.svc.getPreference(req.user.id);
  }

  @Put()
  set(@Req() req: { user: { id: string } }, @Body() body: ReminderPreferenceDto) {
    return this.svc.setPreference(req.user.id, body.enabled);
  }
}

/** The one-click "stop reminders" link. A POST so a mail scanner opening the link cannot switch anything off. */
@Controller('public/reminders')
export class PublicRemindersController {
  constructor(private svc: ReengagementService) {}

  /** The website's confirmation page (JSON body) and a mail app's one-click Unsubscribe (RFC 8058, query string). */
  @Post('unsubscribe')
  @HttpCode(200)
  async unsubscribe(@Body() body: Partial<UnsubscribeDto>, @Query() query: Partial<UnsubscribeDto>) {
    const u = String(body?.u ?? query?.u ?? '').slice(0, 64);
    const t = String(body?.t ?? query?.t ?? '').slice(0, 64);
    if (!u || !t || !(await this.svc.unsubscribe(u, t))) throw new BadRequestException('This link is not valid. Turn reminders off in your account settings instead.');
    return { enabled: false };
  }
}

@ApiTags('admin')
@ApiHeader({ name: 'x-admin-key', required: true })
@UseGuards(AdminAuthGuard)
@Controller('admin/reengagement')
export class AdminReengagementController {
  constructor(private svc: ReengagementService) {}

  @Get()
  @ApiOperation({ summary: 'Switches, whether sends are live (and why not), and the rules' })
  status() {
    return this.svc.status();
  }

  @Put('config')
  @ApiOperation({ summary: 'Change the switches. Turning on sends still needs REENGAGEMENT_SENDS_ENABLED=true on the server.' })
  update(@Body() body: UpdateConfigDto, @Req() req: { headers: Record<string, string | undefined> }) {
    return this.svc.updateConfig(body, (req.headers['x-admin-user'] || '').slice(0, 120) || undefined);
  }

  @Get('segments')
  @ApiOperation({ summary: 'How many members each rule matches now, and how many could be nudged after caps and opt-outs' })
  segments() {
    return this.svc.segmentSizes();
  }

  @Get('overview')
  @ApiOperation({ summary: 'What nudged and held-back members did next, per rule, with revenue' })
  overview(@Query('days') days?: string) {
    return this.svc.overview(days ? Number(days) : 30);
  }

  @Get('recent')
  recent(@Query('limit') limit?: string) {
    return this.svc.recent(limit ? Number(limit) : 50);
  }

  @Post('preview')
  @ApiOperation({ summary: 'Who would get which nudge right now. Sends and saves nothing.' })
  preview() {
    return this.svc.run(new Date(), { preview: true });
  }

  @Get('explain/:userId')
  @ApiOperation({ summary: 'Why one member would or would not be nudged right now' })
  explain(@Param('userId') userId: string) {
    return this.svc.explain(userId);
  }
}
