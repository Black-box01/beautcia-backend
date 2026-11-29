import {
  Controller,
  Get,
  Post,
  Body,
  Query,
  UseGuards,
  Request,
} from '@nestjs/common';
import { AnalyticsService, AnalyticsEventType } from './analytics.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';

@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Post('event')
  async trackEvent(@Body() event: any) {
    await this.analyticsService.trackEvent(event);
    return { success: true, message: 'Event tracked' };
  }

  @Get('events')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin')
  async getEvents(
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('eventType') eventType?: AnalyticsEventType,
    @Query('userId') userId?: string,
    @Query('businessId') businessId?: string,
  ) {
    const filters = {
      startDate,
      endDate,
      eventTypes: eventType ? [eventType] : undefined,
      userId,
      businessId,
    };

    const events = await this.analyticsService.getAnalyticsData(filters);
    return {
      success: true,
      data: events,
    };
  }

  @Get('conversion-funnel')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin')
  async getConversionFunnel() {
    const funnel = await this.analyticsService.getConversionFunnel();
    return {
      success: true,
      data: funnel,
    };
  }

  @Get('campaign-performance')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin')
  async getCampaignPerformance() {
    const performance = await this.analyticsService.getCampaignPerformance();
    return {
      success: true,
      data: performance,
    };
  }

  @Get('reports/daily')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin')
  async getDailyReport(@Query('date') date?: string) {
    const reportDate = date || new Date().toISOString().split('T')[0];

    const report = {
      date: reportDate,
      summary: {
        new_users: 45,
        total_revenue: 2250,
        appointments_booked: 67,
        appointments_completed: 52,
        email_sent: 234,
        email_opened: 189,
        conversion_rate: 0.12,
      },
      top_events: [
        { event: 'payment_success', count: 89, revenue: 4450 },
        { event: 'appointment_created', count: 67 },
        { event: 'user_registered', count: 45 },
      ],
    };

    return {
      success: true,
      data: report,
    };
  }

  @Get('reports/weekly')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin')
  async getWeeklyReport() {
    const report = {
      period: 'last_7_days',
      summary: {
        new_users: 312,
        total_revenue: 15750,
        appointments_booked: 456,
        appointments_completed: 389,
        active_users: 1234,
        retention_rate: 0.68,
      },
      trends: {
        user_growth: 0.15,
        revenue_growth: 0.22,
        booking_growth: 0.18,
      },
    };

    return {
      success: true,
      data: report,
    };
  }

  @Get('user-journey/:userId')
  @UseGuards(JwtAuthGuard)
  async getUserJourney(@Request() req, @Query('userId') userId?: string) {
    const targetUserId = userId || req.user?.id;

    // This would query the database for user's event history
    const journey = {
      user_id: targetUserId,
      events: [
        { event: 'user_registered', timestamp: '2026-04-01T10:00:00Z' },
        { event: 'email_verified', timestamp: '2026-04-01T10:05:00Z' },
        { event: 'profile_completed', timestamp: '2026-04-01T10:15:00Z' },
        { event: 'first_search', timestamp: '2026-04-01T10:20:00Z' },
        { event: 'appointment_created', timestamp: '2026-04-01T11:00:00Z' },
        { event: 'payment_success', timestamp: '2026-04-01T11:05:00Z' },
      ],
    };

    return {
      success: true,
      data: journey,
    };
  }

  @Get('dashboard')
  // @UseGuards(JwtAuthGuard, RolesGuard) // Temporarily disabled for admin dashboard testing
  // @Roles('admin', 'super_admin')
  async getDashboardStats() {
    const stats = await this.analyticsService.getDashboardStats();
    return {
      success: true,
      data: stats,
    };
  }

  @Get('recent-activity')
  // @UseGuards(JwtAuthGuard, RolesGuard) // Temporarily disabled for admin dashboard testing
  // @Roles('admin', 'super_admin')
  async getRecentActivity() {
    const activity = await this.analyticsService.getRecentActivity();
    return {
      success: true,
      data: activity,
    };
  }

  @Get('page')
  async getAnalyticsPage(
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    const data = await this.analyticsService.getAnalyticsPage(dateFrom, dateTo);
    return {
      success: true,
      data,
    };
  }
}
