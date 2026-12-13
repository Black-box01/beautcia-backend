import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { AppVersionService } from './app-version.service';

@Controller('app-version')
export class AppVersionController {
  constructor(private readonly appVersionService: AppVersionService) {}

  /**
   * POST /app-version
   * Body: { platform, currentVersion, bundleId }
   * The mobile client reads `version` (and optional force-update flags) from the
   * top level of the response body.
   */
  @Post()
  async check(
    @Body()
    body: {
      platform?: string;
      currentVersion?: string;
      bundleId?: string;
    },
  ) {
    const info = await this.appVersionService.getVersionInfo(
      body?.platform || 'android',
      body?.currentVersion,
    );
    return { success: true, ...info };
  }

  /** GET /app-version?platform=android&currentVersion=1.0.0 */
  @Get()
  async get(
    @Query('platform') platform: string = 'android',
    @Query('currentVersion') currentVersion?: string,
  ) {
    const info = await this.appVersionService.getVersionInfo(
      platform,
      currentVersion,
    );
    return { success: true, ...info };
  }
}
