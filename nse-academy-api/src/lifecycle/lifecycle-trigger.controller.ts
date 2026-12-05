import { Body, Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { IsISO8601 } from 'class-validator';
import { ApiHeader, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { AdminAuthGuard } from '../admin/admin-auth.guard';
import { LifecycleService } from './lifecycle.service';

class ScheduleFlowDto {
  /** When to run it: an ISO 8601 time with its offset, e.g. 2026-12-06T09:00:00+03:00. */
  @IsISO8601() runAt: string;
}

/**
 * Manual backfill trigger for the signup-nurture flows (day1/7/14), kept as
 * its own controller (separate from LifecycleController's tag CRUD) since
 * it's a distinct admin concern - "run this flow against existing users
 * right now" rather than "manage segments."
 */
@ApiTags('admin')
@ApiHeader({ name: 'x-admin-key', required: true, description: 'Admin API key' })
@UseGuards(AdminAuthGuard)
@Controller('admin/lifecycle')
export class LifecycleTriggerController {
  constructor(private lifecycle: LifecycleService) {}

  @Get('trigger/:flow/preview')
  @ApiOperation({ summary: 'Preview how many existing users would receive this flow if triggered now' })
  @ApiParam({ name: 'flow', enum: ['day1-nurture', 'day7-nurture', 'day14-nurture'] })
  preview(@Param('flow') flow: string) {
    return this.lifecycle.previewManualTrigger(flow);
  }

  @Post('trigger/:flow')
  @ApiOperation({ summary: 'Manually run a signup-nurture flow against every currently-eligible existing user, ignoring signup date' })
  @ApiParam({ name: 'flow', enum: ['day1-nurture', 'day7-nurture', 'day14-nurture'] })
  trigger(@Param('flow') flow: string) {
    return this.lifecycle.triggerManually(flow);
  }

  @Post('trigger/:flow/schedule')
  @ApiOperation({ summary: 'Run a flow once at a chosen time instead of now. The admin is emailed the result.' })
  @ApiParam({ name: 'flow', enum: ['day1-nurture', 'day7-nurture', 'day14-nurture', 'download-mobile-app'] })
  schedule(@Param('flow') flow: string, @Body() body: ScheduleFlowDto) {
    return this.lifecycle.scheduleFlow(flow, new Date(body.runAt));
  }

  @Get('schedules')
  @ApiOperation({ summary: 'Scheduled flow runs, newest first' })
  schedules() {
    return this.lifecycle.listSchedules();
  }

  @Delete('schedules/:id')
  @ApiOperation({ summary: 'Cancel a scheduled run that has not started' })
  cancel(@Param('id') id: string) {
    return this.lifecycle.cancelSchedule(id);
  }
}
