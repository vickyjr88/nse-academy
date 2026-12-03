import { BadRequestException, Body, Controller, Get, Post, Put, UseGuards } from '@nestjs/common';
import { AdminAuthGuard } from '../admin/admin-auth.guard';
import { BLOG_CATEGORIES, BlogCategory } from './categories';
import { BlogAutopilotService } from './blog-autopilot.service';

@Controller('admin/blog-autopilot')
@UseGuards(AdminAuthGuard)
export class BlogAutopilotController {
  constructor(private autopilot: BlogAutopilotService) {}

  /** The settings, whether the keys it needs are in place, and what it has written lately. */
  @Get()
  async overview() {
    const [config, status, posts] = await Promise.all([this.autopilot.getConfig(), this.autopilot.status(), this.autopilot.recent()]);
    return { config, status, categories: BLOG_CATEGORIES, posts };
  }

  @Put('config')
  saveConfig(@Body() body: unknown) {
    return this.autopilot.saveConfig(body);
  }

  /**
   * "Run now" for one category, ignoring the day it normally runs on. With dryRun it only builds and checks the post and
   * returns it for reading: nothing is published, recorded or emailed.
   */
  @Post('run')
  run(@Body() body: { category?: string; dryRun?: boolean }) {
    if (!BLOG_CATEGORIES.includes(body?.category as BlogCategory)) throw new BadRequestException(`category must be one of: ${BLOG_CATEGORIES.join(', ')}`);
    return this.autopilot.run(body.category as BlogCategory, { dryRun: body.dryRun !== false, force: true });
  }
}
