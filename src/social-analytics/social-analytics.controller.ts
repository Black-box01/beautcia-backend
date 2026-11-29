import {
  Controller,
  Post,
  Get,
  Delete,
  Body,
  Query,
  Param,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { SocialAnalyticsService } from './social-analytics.service';
import {
  AppConversionService,
  AppConversionContext,
} from './app-conversion.service';
import { AttachAttributionDto } from './dto/attach-attribution.dto';
import { TrackConversionDto } from './dto/track-conversion.dto';
import { AppConversionDto } from './dto/app-conversion.dto';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Controller('social-analytics')
export class SocialAnalyticsController {
  constructor(
    private readonly service: SocialAnalyticsService,
    private readonly appConversion: AppConversionService,
  ) {}

  /**
   * Extract the caller IP + User-Agent for the ip_address/user_agent
   * identifier pair (X requires both together). Behind Vercel/proxies the
   * real client IP is in x-forwarded-for.
   */
  private requestContext(req: Request): AppConversionContext {
    const xff = req.headers['x-forwarded-for'];
    const ip =
      (Array.isArray(xff) ? xff[0] : xff)?.split(',')?.[0]?.trim() ||
      req.ip ||
      req.socket?.remoteAddress ||
      '';
    return { ip, userAgent: req.headers['user-agent'] || '' };
  }

  // ─── Public ingestion endpoints (mobile app, no auth) ────────────

  @Post('attribution')
  async attachAttribution(@Body() dto: AttachAttributionDto) {
    const result = await this.service.attachAttribution(dto);
    return { success: true, data: result };
  }

  @Post('conversion')
  async trackConversion(@Body() dto: TrackConversionDto) {
    const result = await this.service.sendXConversion(dto);
    return { success: true, data: result };
  }

  // ─── X App Conversion API (measurement endpoint, token-authed) ─────

  /**
   * Public ingest used by the mobile app to report an app event (INSTALL, …).
   * The backend relays to the X App Conversion API using the server-only
   * X_APP_CONVERSION_TOKEN; the device never sees the token.
   */
  @Post('app-conversion')
  async trackAppConversion(@Body() dto: AppConversionDto, @Req() req: Request) {
    const result = await this.appConversion.trackAppConversion(
      dto,
      this.requestContext(req),
    );
    return { success: result.status === 'sent', data: result };
  }

  /**
   * Admin-only manual trigger to verify the token + endpoint wiring returns a
   * 200 (e.g. send a test INSTALL). Body is an optional App Conversion DTO.
   */
  @Post('app-conversion/test')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin', 'marketer')
  async testAppConversion(@Body() dto: AppConversionDto, @Req() req: Request) {
    const payload: AppConversionDto = {
      event_name: 'INSTALL',
      ...dto,
    };
    const result = await this.appConversion.trackAppConversion(
      payload,
      this.requestContext(req),
    );
    return { success: result.status === 'sent', data: result };
  }

  // ─── Admin dashboard endpoints (auth required) ───────────────────

  @Get('stats')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin', 'marketer')
  async getStats(
    @Query('period') period: string = '30d',
    @Query('source') source: string = 'x',
    @Query('refresh') refresh?: string,
  ) {
    const stats = await this.service.getStats(
      period,
      source,
      refresh === 'true',
    );
    return { success: true, data: stats };
  }

  @Get('attributions')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin', 'marketer')
  async getAttributions(
    @Query('source') source: string = 'x',
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    const result = await this.service.getAttributions(
      source,
      page ? parseInt(page) : 1,
      limit ? parseInt(limit) : 25,
      dateFrom,
      dateTo,
    );
    return { success: true, data: result };
  }

  @Get('accounts')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin', 'marketer')
  async getAccounts(@Query('provider') provider: string = 'x') {
    const accounts = await this.service.getAccounts(provider);
    return { success: true, data: accounts };
  }

  @Delete('accounts/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin', 'marketer')
  async unlinkAccount(@Param('id') id: string) {
    const result = await this.service.unlinkAccount(id);
    return { success: true, data: result };
  }

  @Post('refresh')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin', 'marketer')
  async refresh(
    @Query('source') source: string = 'x',
    @Query('days') days?: string,
  ) {
    const upserted = await this.service.refreshCampaignMetrics(
      source,
      days ? parseInt(days) : 30,
    );
    const outbox = await this.service.retryOutbox();
    return { success: true, data: { metricsUpserted: upserted, ...outbox } };
  }

  // ─── X OAuth 2.0 (PKCE) connect flow ─────────────────────────────

  @Get('x/connect-url')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin', 'marketer')
  async getConnectUrl(@Query('redirectUri') redirectUri?: string) {
    const uri = redirectUri || process.env.X_OAUTH_REDIRECT_URI;
    if (!uri) {
      return {
        success: false,
        message:
          'No redirect URI provided and X_OAUTH_REDIRECT_URI is not configured',
      };
    }
    const data = await this.service.getXConnectUrl(uri);
    return { success: true, data };
  }

  /**
   * OAuth redirect target. Exchanges the code, links the account, then
   * returns a tiny page that postMessages the admin popup and closes.
   */
  @Get('x/callback')
  async callback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Res() res: Response,
  ) {
    // redirect_uri is resolved from the persisted OAuth state; the env value
    // is only a legacy fallback for rows created without a stored redirect.
    const fallbackRedirectUri = process.env.X_OAUTH_REDIRECT_URI;
    try {
      if (!code || !state) {
        throw new Error('Missing code or state');
      }
      const result = await this.service.handleXCallback(
        code,
        state,
        fallbackRedirectUri,
      );
      res.send(this.callbackHtml(true, result.accountName || 'X account', ''));
    } catch (err) {
      res
        .status(400)
        .send(this.callbackHtml(false, '', (err as Error).message));
    }
  }

  private callbackHtml(ok: boolean, account: string, error: string): string {
    const payload = JSON.stringify({ ok, account, error });
    return `<!doctype html><html><head><meta charset="utf-8"><title>Link X Account</title></head>
<body style="font-family:sans-serif;text-align:center;padding:40px">
<h2>${ok ? 'X account connected' : 'Connection failed'}</h2>
<p>${ok ? account : error}</p>
<script>
  try {
    if (window.opener) {
      window.opener.postMessage({ type: 'x_oauth_callback', payload: ${payload} }, '*');
    }
  } catch (e) {}
  window.close();
</script>
</body></html>`;
  }
}
