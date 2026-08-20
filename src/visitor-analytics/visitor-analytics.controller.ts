import {
  Controller,
  Post,
  Get,
  Body,
  Query,
  Param,
  Req,
  UseGuards,
} from '@nestjs/common';
import { VisitorAnalyticsService } from './visitor-analytics.service';
import { TrackVisitDto } from './dto/track-visit.dto';
import { TrackEventDto } from './dto/track-event.dto';
import { CaptureLeadDto } from './dto/capture-lead.dto';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Controller('visitor-analytics')
export class VisitorAnalyticsController {
  constructor(private readonly service: VisitorAnalyticsService) {}

  // ─── Public Tracking Endpoints (no auth) ─────────────────────────

  @Post('visit')
  async trackVisit(@Body() dto: TrackVisitDto, @Req() req: any) {
    const ipAddress =
      req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
      req.ip ||
      req.connection?.remoteAddress;
    const visitorId = await this.service.trackVisit(dto, ipAddress);
    return { success: true, data: visitorId };
  }

  @Post('event')
  async trackEvent(@Body() dto: TrackEventDto) {
    const eventId = await this.service.trackEvent(dto);
    return { success: true, data: eventId };
  }

  @Post('lead')
  async captureLead(@Body() dto: CaptureLeadDto) {
    const result = await this.service.captureLead(dto);
    return { success: true, data: result };
  }

  // ─── Admin Dashboard Endpoints (auth required) ───────────────────

  @Get('visitors')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin', 'marketer')
  async getVisitors(
    @Query('siteId') siteId: string = 'main_website',
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('hasEmail') hasEmail?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    const result = await this.service.getVisitors(
      siteId,
      page ? parseInt(page) : 1,
      limit ? parseInt(limit) : 50,
      {
        hasEmail: hasEmail === 'true',
        dateFrom,
        dateTo,
      },
    );
    return { success: true, data: result };
  }

  @Get('visitors/online')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin', 'marketer')
  async getOnlineVisitors(@Query('siteId') siteId: string = 'main_website') {
    const visitors = await this.service.getOnlineVisitors(siteId);
    return { success: true, data: visitors };
  }

  @Get('visitors/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin', 'marketer')
  async getVisitorDetail(@Param('id') id: string) {
    const result = await this.service.getVisitorDetail(id);
    return { success: true, data: result };
  }

  @Get('stats')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin', 'marketer')
  async getStats(
    @Query('siteId') siteId: string = 'main_website',
    @Query('period') period?: 'today' | '7d' | '30d',
  ) {
    const stats = await this.service.getStats(siteId, period || '7d');
    return { success: true, data: stats };
  }

  @Get('leads')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin', 'marketer')
  async getLeads(
    @Query('siteId') siteId: string = 'main_website',
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('dateFrom') dateFrom?: string,
  ) {
    const result = await this.service.getLeads(
      siteId,
      page ? parseInt(page) : 1,
      limit ? parseInt(limit) : 50,
      dateFrom,
    );
    return { success: true, data: result };
  }

  @Get('leads/export')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin', 'marketer')
  async exportLeads(
    @Query('siteId') siteId: string = 'main_website',
    @Query('dateFrom') dateFrom?: string,
  ) {
    const leads = await this.service.getAllLeadsForExport(siteId, dateFrom);
    return { success: true, data: leads };
  }
}
