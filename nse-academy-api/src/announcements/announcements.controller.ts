import { Body, Controller, Get, HttpCode, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsEmail, IsIn, IsInt, IsOptional, IsString, MaxLength, Min, ValidateNested } from 'class-validator';
import { AdminAuthGuard } from '../admin/admin-auth.guard';
import { AnnouncementsService } from './announcements.service';

class AudienceDto {
  @IsIn(['all', 'tier', 'tag', 'behaviour', 'app']) kind!: 'all' | 'tier' | 'tag' | 'behaviour' | 'app';
  @IsOptional() @IsString() @MaxLength(64) value?: string;
  @IsOptional() @IsBoolean() skipOptedOut?: boolean;
}

class AnnouncementDto {
  @IsString() @MaxLength(65) title!: string;
  @IsString() @MaxLength(240) body!: string;
  @IsString() @MaxLength(40) destination!: string;
  @ValidateNested() @Type(() => AudienceDto) audience!: AudienceDto;
  @IsOptional() @IsBoolean() inApp?: boolean;
  @IsOptional() @IsBoolean() push?: boolean;
}

class SendDto extends AnnouncementDto {
  @IsInt() @Min(1) expectedMembers!: number;
}

class TestDto extends AnnouncementDto {
  @IsEmail() email!: string;
}

const adminUser = (req: { headers: Record<string, string | undefined> }) => (req.headers['x-admin-user'] || '').slice(0, 120) || undefined;

@ApiTags('admin')
@ApiHeader({ name: 'x-admin-key', required: true })
@UseGuards(AdminAuthGuard)
@Controller('admin/announcements')
export class AdminAnnouncementsController {
  constructor(private svc: AnnouncementsService) {}

  @Get('options')
  @ApiOperation({ summary: 'Audiences, tap destinations and how many phones have notifications on' })
  options() {
    return this.svc.options();
  }

  @Post('preview')
  @HttpCode(200)
  @ApiOperation({ summary: 'How many members an audience reaches now. Sends nothing.' })
  preview(@Body() body: AudienceDto) {
    return this.svc.preview(body);
  }

  @Post('test')
  @HttpCode(200)
  @ApiOperation({ summary: 'Send the announcement to one member only (yourself), marked as a test' })
  test(@Req() req, @Body() body: TestDto) {
    return this.svc.sendTest(body, adminUser(req));
  }

  @Post('send')
  @HttpCode(200)
  @ApiOperation({ summary: 'Send the announcement to everyone in the audience: in-app notification and app push' })
  send(@Req() req, @Body() body: SendDto) {
    return this.svc.send(body, adminUser(req));
  }

  @Get()
  @ApiOperation({ summary: 'Past announcements with delivery and read counts' })
  list(@Query('limit') limit = '30') {
    return this.svc.list(parseInt(limit, 10) || 30);
  }
}
