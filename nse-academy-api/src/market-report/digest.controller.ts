import { BadRequestException, Body, Controller, Get, HttpCode, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AdminAuthGuard } from '../admin/admin-auth.guard';
import { MarketDigestService } from './market-digest.service';

class DigestPreferenceDto {
  @IsBoolean()
  enabled!: boolean;
}

class RunDigestDto {
  /** A published session in the last week, e.g. "2026-11-25". Left out: today's, as the evening job does. */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  session?: string;

  /** True: report who would get it and who would be blocked, and send nothing. */
  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;
}

class UnsubscribeDto {
  @IsString()
  @MaxLength(64)
  u!: string;

  @IsString()
  @MaxLength(64)
  t!: string;
}

@ApiTags('digest')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('digest')
export class DigestController {
  constructor(private digest: MarketDigestService) {}

  @Get()
  get(@Req() req: { user: { id: string } }) {
    return this.digest.getPreference(req.user.id);
  }

  @Put()
  set(@Req() req: { user: { id: string } }, @Body() body: DigestPreferenceDto) {
    return this.digest.setPreference(req.user.id, body.enabled);
  }
}

/** The one-click unsubscribe from an email. A POST so a mail scanner opening the link cannot switch anything off. */
@Controller('public/digest')
export class PublicDigestController {
  constructor(private digest: MarketDigestService) {}

  /**
   * Two callers: the website's confirmation page (JSON body with u and t) and a mail app's one-click Unsubscribe
   * (RFC 8058: a POST to the address in the List-Unsubscribe header, with u and t in its query string).
   */
  @Post('unsubscribe')
  @HttpCode(200)
  async unsubscribe(@Body() body: Partial<UnsubscribeDto>, @Query() query: Partial<UnsubscribeDto>) {
    const u = String(body?.u ?? query?.u ?? '').slice(0, 64);
    const t = String(body?.t ?? query?.t ?? '').slice(0, 64);
    if (!u || !t || !(await this.digest.unsubscribe(u, t))) throw new BadRequestException('This link is not valid. Turn the digest off in your settings instead.');
    return { enabled: false };
  }
}

@Controller('admin/digest')
@UseGuards(AdminAuthGuard)
export class AdminDigestController {
  constructor(private digest: MarketDigestService) {}

  /** Body: { email }. Sends the latest report's digest to that member now, opted in or not. */
  @Post('test')
  test(@Body() body: { email?: string }) {
    if (!body?.email) throw new BadRequestException('email is required');
    return this.digest.sendTest(body.email);
  }

  /** Runs the evening job now. Body (optional): { session, dryRun }. Members who already had that session are skipped. */
  @Post('run')
  run(@Body() body: RunDigestDto) {
    return this.digest.runAll(new Date(), { session: body?.session, dryRun: body?.dryRun });
  }
}
