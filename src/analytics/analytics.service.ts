import { Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { firstValueFrom } from 'rxjs';
import { DatabaseService } from '../database/database.service';

export enum AnalyticsEventType {
  // User Events
  USER_REGISTERED = 'user_registered',
  USER_LOGIN = 'user_login',
  USER_LOGOUT = 'user_logout',
  EMAIL_VERIFIED = 'email_verified',
  PROFILE_COMPLETED = 'profile_completed',
  
  // Email Events
  EMAIL_SENT = 'email_sent',
  EMAIL_DELIVERED = 'email_delivered',
  EMAIL_FAILED = 'email_failed',
  EMAIL_OPENED = 'email_opened',
  
  // Payment Events
  PAYMENT_INITIATED = 'payment_initiated',
  PAYMENT_SUCCESS = 'payment_success',
  PAYMENT_FAILED = 'payment_failed',
  PAYMENT_REFUNDED = 'payment_refunded',
  WALLET_FUNDED = 'wallet_funded',
  WALLET_WITHDRAWN = 'wallet_withdrawn',
  
  // Appointment Events
  APPOINTMENT_CREATED = 'appointment_created',
  APPOINTMENT_CONFIRMED = 'appointment_confirmed',
  APPOINTMENT_CANCELLED = 'appointment_cancelled',
  APPOINTMENT_COMPLETED = 'appointment_completed',
  APPOINTMENT_RESCHEDULED = 'appointment_rescheduled',
  
  // Business Events
  BUSINESS_CREATED = 'business_created',
  BUSINESS_PROFILE_COMPLETED = 'business_profile_completed',
  SERVICE_CREATED = 'service_created',
  SERVICE_BOOKED = 'service_booked',
  
  // Review Events
  REVIEW_CREATED = 'review_created',
  REVIEW_RATING = 'review_rating',
  
  // Messaging Events
  MESSAGE_SENT = 'message_sent',
  MESSAGE_RECEIVED = 'message_received',
  
  // System Events
  API_ERROR = 'api_error',
  API_PERFORMANCE = 'api_performance',
  ERROR_RATE = 'error_rate',
}

export interface AnalyticsEvent {
  event_type: AnalyticsEventType;
  user_id?: string;
  business_id?: string;
  properties: Record<string, any>;
  timestamp?: string;
  value?: number;
  currency?: string;
}

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);
  private readonly tiktokAppId: string;
  private readonly tiktokAppSecret: string;
  private readonly clarityProjectId: string;
  private eventQueue: AnalyticsEvent[] = [];

  constructor(
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
    private readonly databaseService: DatabaseService,
  ) {
    this.tiktokAppId = this.configService.get('TIKTOK_APP_ID', '');
    this.tiktokAppSecret = this.configService.get('TIKTOK_APP_SECRET', '');
    this.clarityProjectId = this.configService.get('CLARITY_PROJECT_ID', '');
    
    // Process queued events every 30 seconds
    setInterval(() => this.processEventQueue(), 30000);
  }

  /**
   * Track an analytics event
   */
  async trackEvent(event: AnalyticsEvent): Promise<void> {
    const eventData = {
      ...event,
      timestamp: event.timestamp || new Date().toISOString(),
    };

    // Add to queue for batch processing
    this.eventQueue.push(eventData);

    // Log event for debugging
    this.logger.debug(`Event queued: ${event.event_type}`, event.user_id);

    // Send immediately for high-priority events
    if (this.isHighPriority(event.event_type)) {
      await this.sendToAnalyticsProviders(eventData);
    }
  }

  /**
   * Track user registration
   */
  async trackUserRegistration(userId: string, email: string, role: string, referralCode?: string) {
    await this.trackEvent({
      event_type: AnalyticsEventType.USER_REGISTERED,
      user_id: userId,
      properties: {
        email,
        role,
        referral_code: referralCode,
        registration_method: 'email',
      },
    });
  }

  /**
   * Track email events
   */
  async trackEmailSent(userId: string, emailType: string, email: string) {
    await this.trackEvent({
      event_type: AnalyticsEventType.EMAIL_SENT,
      user_id: userId,
      properties: {
        email_type: emailType,
        recipient: email,
      },
    });
  }

  async trackEmailDelivered(userId: string, emailType: string) {
    await this.trackEvent({
      event_type: AnalyticsEventType.EMAIL_DELIVERED,
      user_id: userId,
      properties: {
        email_type: emailType,
      },
    });
  }

  async trackEmailFailed(userId: string, emailType: string, error: string) {
    await this.trackEvent({
      event_type: AnalyticsEventType.EMAIL_FAILED,
      user_id: userId,
      properties: {
        email_type: emailType,
        error,
      },
    });
  }

  /**
   * Track payment events
   */
  async trackPaymentInitiated(userId: string, amount: number, currency: string, transactionId: string) {
    await this.trackEvent({
      event_type: AnalyticsEventType.PAYMENT_INITIATED,
      user_id: userId,
      value: amount,
      currency,
      properties: {
        transaction_id: transactionId,
        payment_method: 'flutterwave',
      },
    });
  }

  async trackPaymentSuccess(userId: string, amount: number, currency: string, transactionId: string, appointmentId?: string) {
    await this.trackEvent({
      event_type: AnalyticsEventType.PAYMENT_SUCCESS,
      user_id: userId,
      value: amount,
      currency,
      properties: {
        transaction_id: transactionId,
        appointment_id: appointmentId,
        payment_method: 'flutterwave',
        payment_status: 'completed',
      },
    });
  }

  async trackPaymentFailed(userId: string, amount: number, error: string, transactionId: string) {
    await this.trackEvent({
      event_type: AnalyticsEventType.PAYMENT_FAILED,
      user_id: userId,
      value: amount,
      properties: {
        transaction_id: transactionId,
        error,
        payment_method: 'flutterwave',
      },
    });
  }

  /**
   * Track appointment events
   */
  async trackAppointmentCreated(userId: string, businessId: string, appointmentId: string, amount: number) {
    await this.trackEvent({
      event_type: AnalyticsEventType.APPOINTMENT_CREATED,
      user_id: userId,
      business_id: businessId,
      value: amount,
      properties: {
        appointment_id: appointmentId,
        status: 'pending',
      },
    });
  }

  async trackAppointmentConfirmed(userId: string, businessId: string, appointmentId: string) {
    await this.trackEvent({
      event_type: AnalyticsEventType.APPOINTMENT_CONFIRMED,
      user_id: userId,
      business_id: businessId,
      properties: {
        appointment_id: appointmentId,
        status: 'confirmed',
      },
    });
  }

  async trackAppointmentCancelled(userId: string, businessId: string, appointmentId: string, reason?: string) {
    await this.trackEvent({
      event_type: AnalyticsEventType.APPOINTMENT_CANCELLED,
      user_id: userId,
      business_id: businessId,
      properties: {
        appointment_id: appointmentId,
        status: 'cancelled',
        reason,
      },
    });
  }

  async trackAppointmentCompleted(userId: string, businessId: string, appointmentId: string) {
    await this.trackEvent({
      event_type: AnalyticsEventType.APPOINTMENT_COMPLETED,
      user_id: userId,
      business_id: businessId,
      properties: {
        appointment_id: appointmentId,
        status: 'completed',
      },
    });
  }

  /**
   * Track business events
   */
  async trackBusinessCreated(businessId: string, userId: string, businessName: string) {
    await this.trackEvent({
      event_type: AnalyticsEventType.BUSINESS_CREATED,
      user_id: userId,
      business_id: businessId,
      properties: {
        business_name: businessName,
      },
    });
  }

  async trackBusinessProfileCompleted(businessId: string, userId: string, completionPercentage: number) {
    await this.trackEvent({
      event_type: AnalyticsEventType.BUSINESS_PROFILE_COMPLETED,
      user_id: userId,
      business_id: businessId,
      properties: {
        completion_percentage: completionPercentage,
      },
    });
  }

  /**
   * Track API errors and performance
   */
  async trackApiError(endpoint: string, error: string, statusCode: number, userId?: string) {
    await this.trackEvent({
      event_type: AnalyticsEventType.API_ERROR,
      user_id: userId,
      properties: {
        endpoint,
        error,
        status_code: statusCode,
        timestamp: new Date().toISOString(),
      },
    });
  }

  async trackApiPerformance(endpoint: string, duration: number, method: string, statusCode: number) {
    await this.trackEvent({
      event_type: AnalyticsEventType.API_PERFORMANCE,
      properties: {
        endpoint,
        duration_ms: duration,
        method,
        status_code: statusCode,
      },
    });
  }

  /**
   * Send event to TikTok Business API
   */
  private async sendToTikTok(event: AnalyticsEvent): Promise<void> {
    if (!this.tiktokAppId || !this.tiktokAppSecret) {
      this.logger.warn('TikTok credentials not configured');
      return;
    }

    try {
      const tiktokEvent = this.mapToTikTokEvent(event);
      
      await firstValueFrom(
        this.httpService.post(
          `https://business-api.tiktok.com/open_api/v1.3/event/track`,
          {
            event_source: 'app',
            app_id: this.tiktokAppId,
            event: tiktokEvent,
          },
          {
            headers: {
              'Access-Token': this.tiktokAppSecret,
              'Content-Type': 'application/json',
            },
          }
        )
      );
      
      this.logger.debug(`Event sent to TikTok: ${event.event_type}`);
    } catch (error) {
      this.logger.error(`Failed to send event to TikTok: ${error.message}`, error.stack);
    }
  }

  /**
   * Send event to Microsoft Clarity API
   */
  private async sendToClarity(event: AnalyticsEvent): Promise<void> {
    if (!this.clarityProjectId) {
      this.logger.warn('Clarity project ID not configured');
      return;
    }

    try {
      // Clarity API for server-side events
      await firstValueFrom(
        this.httpService.post(
          `https://clarity.microsoft.com/api/v1/projects/${this.clarityProjectId}/events`,
          {
            event: event.event_type,
            properties: event.properties,
            user_id: event.user_id,
            timestamp: event.timestamp,
            value: event.value,
            currency: event.currency,
          },
          {
            headers: {
              'Content-Type': 'application/json',
            },
          }
        )
      );
      
      this.logger.debug(`Event sent to Clarity: ${event.event_type}`);
    } catch (error) {
      this.logger.error(`Failed to send event to Clarity: ${error.message}`, error.stack);
    }
  }

  /**
   * Send event to all analytics providers
   */
  private async sendToAnalyticsProviders(event: AnalyticsEvent): Promise<void> {
    await Promise.all([
      this.sendToTikTok(event),
      this.sendToClarity(event),
    ]);
  }

  /**
   * Process event queue
   */
  private async processEventQueue(): Promise<void> {
    if (this.eventQueue.length === 0) return;

    const events = [...this.eventQueue];
    this.eventQueue = [];

    this.logger.log(`Processing ${events.length} queued events`);

    for (const event of events) {
      await this.sendToAnalyticsProviders(event);
    }
  }

  /**
   * Check if event is high priority
   */
  private isHighPriority(eventType: AnalyticsEventType): boolean {
    const highPriorityEvents = [
      AnalyticsEventType.PAYMENT_SUCCESS,
      AnalyticsEventType.PAYMENT_FAILED,
      AnalyticsEventType.USER_REGISTERED,
      AnalyticsEventType.APPOINTMENT_CREATED,
      AnalyticsEventType.APPOINTMENT_COMPLETED,
    ];

    return highPriorityEvents.includes(eventType);
  }

  /**
   * Map event to TikTok event format
   */
  private mapToTikTokEvent(event: AnalyticsEvent): any {
    const eventMapping: Record<string, string> = {
      [AnalyticsEventType.USER_REGISTERED]: 'CompleteRegistration',
      [AnalyticsEventType.PAYMENT_SUCCESS]: 'Purchase',
      [AnalyticsEventType.PAYMENT_INITIATED]: 'InitiateCheckout',
      [AnalyticsEventType.APPOINTMENT_CREATED]: 'Schedule',
      [AnalyticsEventType.EMAIL_SENT]: 'Contact',
    };

    return {
      event_name: eventMapping[event.event_type] || 'CustomEvent',
      event_id: `${event.event_type}_${Date.now()}`,
      event_time: Math.floor(new Date(event.timestamp || Date.now()).getTime() / 1000),
      user: {
        external_id: event.user_id,
      },
      properties: {
        ...event.properties,
        value: event.value,
        currency: event.currency,
      },
    };
  }

  /**
   * Get analytics data for reporting
   */
  async getAnalyticsData(filters: {
    startDate?: string;
    endDate?: string;
    eventTypes?: AnalyticsEventType[];
    userId?: string;
    businessId?: string;
  }): Promise<any[]> {
    // This would query your database for analytics events
    // For now, return mock data structure
    return [
      {
        event_type: AnalyticsEventType.USER_REGISTERED,
        count: 150,
        date: '2026-04-24',
      },
      {
        event_type: AnalyticsEventType.PAYMENT_SUCCESS,
        count: 89,
        total_value: 4450,
        date: '2026-04-24',
      },
      {
        event_type: AnalyticsEventType.APPOINTMENT_CREATED,
        count: 120,
        date: '2026-04-24',
      },
    ];
  }

  /**
   * Get conversion funnel data
   */
  async getConversionFunnel(): Promise<any> {
    return {
      registration_to_email_verified: 0.85,
      email_verified_to_first_booking: 0.45,
      first_booking_to_repeat_customer: 0.62,
      booking_to_payment_success: 0.78,
    };
  }

  /**
   * Get campaign performance data
   */
  async getCampaignPerformance(): Promise<any> {
    return {
      total_conversions: 245,
      conversion_rate: 0.12,
      cost_per_conversion: 15.50,
      total_revenue: 12250,
      roi: 2.34,
    };
  }

  /**
   * Get comprehensive dashboard statistics
   */
  async getDashboardStats() {
    try {
      // Monthly booking growth (last 12 months)
      const monthlyBookings = await this.databaseService.query(
        `SELECT 
          TO_CHAR(date_trunc('month', "date"), 'Mon YYYY') as month,
          TO_CHAR(date_trunc('month', "date"), 'YYYY-MM') as monthKey,
          COUNT(*) as bookings,
          COUNT(*) FILTER (WHERE status = 'completed') as completed
        FROM "Booking"
        WHERE "date" >= NOW() - INTERVAL '12 months'
        GROUP BY date_trunc('month', "date"), TO_CHAR(date_trunc('month', "date"), 'Mon YYYY'), TO_CHAR(date_trunc('month', "date"), 'YYYY-MM')
        ORDER BY date_trunc('month', "date")`
      );

      // Daily revenue (last 7 days)
      const dailyRevenue = await this.databaseService.query(
        `SELECT 
          TO_CHAR(date_trunc('day', "date"), 'Dy') as day,
          COALESCE(SUM(CAST("servicePrice" AS DECIMAL)), 0) as amount
        FROM "Booking"
        WHERE "date" >= NOW() - INTERVAL '7 days'
          AND status IN ('completed', 'paid', 'confirmed')
        GROUP BY date_trunc('day', "date"), TO_CHAR(date_trunc('day', "date"), 'Dy')
        ORDER BY date_trunc('day', "date")`
      );

      // Top services by booking count
      const topServices = await this.databaseService.query(
        `SELECT 
          s.name,
          COUNT(b.id) as count
        FROM "Booking" b
        JOIN "Service" s ON b."serviceId" = s.id
        GROUP BY s.id, s.name
        ORDER BY count DESC
        LIMIT 5`
      );

      // User registration trends (monthly)
      const userGrowth = await this.databaseService.query(
        `SELECT 
          TO_CHAR(date_trunc('month', "createdAt"), 'Mon YYYY') as day,
          COUNT(*) as users
        FROM "User"
        WHERE "createdAt" >= NOW() - INTERVAL '7 months'
        GROUP BY date_trunc('month', "createdAt"), TO_CHAR(date_trunc('month', "createdAt"), 'Mon YYYY')
        ORDER BY date_trunc('month', "createdAt")`
      );

      // Conversion funnel
      const totalUsers = await this.databaseService.query('SELECT COUNT(*) as count FROM "User"');
      const totalBookingsResult = await this.databaseService.query('SELECT COUNT(*) as count FROM "Booking"');
      const completedBookingsResult = await this.databaseService.query(
        'SELECT COUNT(*) as count FROM "Booking" WHERE status = \'completed\''
      );

      // New users (last 30 days)
      const newUsersResult = await this.databaseService.query(
        'SELECT COUNT(*) as count FROM "User" WHERE "createdAt" >= NOW() - INTERVAL \'30 days\''
      );

      // Device breakdown (from user deviceInfo JSON column)
      const deviceStats = await this.databaseService.query(
        `SELECT 
          COALESCE("deviceInfo"->>'osName', 'Unknown') as name,
          COUNT(*) as value
        FROM "User"
        WHERE "deviceInfo" IS NOT NULL
        GROUP BY "deviceInfo"->>'osName'
        ORDER BY value DESC`
      );

      // Reports/disputes
      const recentReports = await this.databaseService.query(
        `SELECT id, "userId", "bookingId", reason, status, "createdAt"
        FROM "Report"
        ORDER BY "createdAt" DESC
        LIMIT 10`
      );

      // Dispute metrics
      const disputeMetrics = await this.databaseService.query(
        `SELECT
          COUNT(*) as total,
          COUNT(*) FILTER (WHERE status = 'resolved') as resolved,
          COUNT(*) FILTER (WHERE status = 'pending') as pending,
          CASE WHEN COUNT(*) > 0 
            THEN ROUND(COUNT(*) FILTER (WHERE status = 'resolved')::numeric / COUNT(*) * 100, 1)
            ELSE 0 END as resolutionRate
        FROM "Report"`
      );

      // Top cities (by user city column, with real booking revenue)
      let cityStats: any[] = [];
      try {
        cityStats = await this.databaseService.query(
          `SELECT 
            COALESCE(NULLIF(u.city, ''), 'Unknown') as city,
            COUNT(DISTINCT u.id) as "userCount",
            COUNT(b.id) as "bookingCount",
            COALESCE(SUM(CAST(b."servicePrice" AS DECIMAL)), 0) as "revenue"
          FROM "User" u
          LEFT JOIN "Booking" b ON b."clientId" = u.id
          WHERE u.city IS NOT NULL AND u.city != ''
          GROUP BY u.city
          ORDER BY "userCount" DESC
          LIMIT 5`
        );
      } catch (err) {
        this.logger.warn('City stats query failed:', (err as Error).message);
      }

      // Active bookings (confirmed or in-progress)
      const activeBookings = await this.databaseService.query(
        `SELECT b.id, b.status, b."servicePrice", b.date, b."createdAt", b."paymentStatus",
               c.name as "clientName", c.id as "clientId",
               biz.name as "businessName", biz.id as "businessId",
               s.name as "serviceName"
        FROM "Booking" b
        JOIN "User" c ON b."clientId" = c.id
        JOIN "Business" biz ON b."businessId" = biz.id
        LEFT JOIN "Service" s ON b."serviceId" = s.id
        WHERE b.status IN ('confirmed', 'in-progress')
        ORDER BY b.date DESC LIMIT 5`
      );

      // Revenue by status + payout breakdown
      const revenueStats = await this.databaseService.query(
        `SELECT 
          COALESCE(SUM(CAST("servicePrice" AS DECIMAL)), 0) as "totalRevenue",
          COALESCE(SUM(CAST("servicePrice" AS DECIMAL)) FILTER (WHERE status = 'completed'), 0) as "completedRevenue",
          COALESCE(SUM(CAST("servicePrice" AS DECIMAL)) FILTER (WHERE status = 'paid'), 0) as "paidRevenue",
          COALESCE(SUM(CAST("servicePrice" AS DECIMAL)) FILTER (WHERE status = 'completed' AND "paymentStatus" != 'paid_to_business'), 0) as "pendingPayouts",
          COALESCE(SUM(CAST("servicePrice" AS DECIMAL)) FILTER (WHERE status = 'completed' AND "paymentStatus" = 'paid_to_business'), 0) as "completedPayouts"
        FROM "Booking"
        WHERE status IN ('completed', 'paid', 'confirmed')`
      );

      // Trend calculations (compare this month vs last month)
      const thisMonthBookings = await this.databaseService.query(
        `SELECT COUNT(*) as count FROM "Booking" 
        WHERE "date" >= date_trunc('month', NOW())`
      );
      const lastMonthBookings = await this.databaseService.query(
        `SELECT COUNT(*) as count FROM "Booking" 
        WHERE "date" >= date_trunc('month', NOW() - INTERVAL '1 month') 
        AND "date" < date_trunc('month', NOW())`
      );
      const thisMonthUsers = await this.databaseService.query(
        `SELECT COUNT(*) as count FROM "User" 
        WHERE "createdAt" >= date_trunc('month', NOW())`
      );
      const lastMonthUsers = await this.databaseService.query(
        `SELECT COUNT(*) as count FROM "User" 
        WHERE "createdAt" >= date_trunc('month', NOW() - INTERVAL '1 month') 
        AND "createdAt" < date_trunc('month', NOW())`
      );

      // Traffic sources (from WebsiteVisitor table, last 30 days)
      let trafficSourceStats: any[] = [];
      try {
        trafficSourceStats = await this.databaseService.query(
          `SELECT
            COUNT(*) FILTER (WHERE source_cat = 'Organic Search') as organic,
            COUNT(*) FILTER (WHERE source_cat = 'Social Media') as social,
            COUNT(*) FILTER (WHERE source_cat = 'Referrals') as referrals,
            COUNT(*) FILTER (WHERE source_cat = 'Direct') as direct
          FROM (
            SELECT CASE
              WHEN "utmMedium" = 'organic'
                OR "utmSource" ILIKE '%google%'
                OR "utmSource" ILIKE '%bing%'
                OR "utmSource" ILIKE '%yahoo%'
                OR "referrer" ILIKE '%google.%'
                OR "referrer" ILIKE '%bing.%'
                OR "referrer" ILIKE '%yahoo.%'
                OR "referrer" ILIKE '%duckduckgo%'
              THEN 'Organic Search'
              WHEN "utmMedium" = 'social'
                OR "utmSource" ILIKE '%facebook%'
                OR "utmSource" ILIKE '%instagram%'
                OR "utmSource" ILIKE '%tiktok%'
                OR "utmSource" ILIKE '%twitter%'
                OR "utmSource" ILIKE '%linkedin%'
                OR "referrer" ILIKE '%facebook.%'
                OR "referrer" ILIKE '%instagram.%'
                OR "referrer" ILIKE '%tiktok.%'
                OR "referrer" ILIKE '%twitter.%'
                OR "referrer" ILIKE '%linkedin.%'
                OR "referrer" ILIKE '%pinterest.%'
                OR "referrer" ILIKE '%youtube.%'
              THEN 'Social Media'
              WHEN "referrer" IS NOT NULL AND "referrer" != ''
              THEN 'Referrals'
              ELSE 'Direct'
            END as source_cat
            FROM "WebsiteVisitor"
            WHERE "entryAt" >= NOW() - INTERVAL '30 days'
          ) classified`
        );
      } catch (err) {
        this.logger.warn('Traffic sources query failed:', (err as Error).message);
      }

      return {
        bookingGrowth: monthlyBookings.map((r: any) => ({
          month: r.month,
          bookings: parseInt(r.bookings),
          completed: parseInt(r.completed),
        })),
        dailyRevenue: dailyRevenue.map((r: any) => ({
          day: r.day,
          amount: parseFloat(r.amount) || 0,
        })),
        topServices: topServices.map((r: any) => ({
          name: r.name,
          count: parseInt(r.count),
          growth: '0%',
        })),
        userGrowth: userGrowth.map((r: any) => ({
          day: r.day,
          users: parseInt(r.users),
        })),
        funnel: {
          totalUsers: parseInt(totalUsers[0]?.count || '0'),
          totalBookings: parseInt(totalBookingsResult[0]?.count || '0'),
          completedBookings: parseInt(completedBookingsResult[0]?.count || '0'),
          newUsers: parseInt(newUsersResult[0]?.count || '0'),
        },
        deviceBreakdown: deviceStats.length > 0
          ? deviceStats.map((r: any) => ({ name: r.name, value: parseInt(r.value) }))
          : [],
        recentDisputes: recentReports.map((r: any) => ({
          id: r.id,
          reason: r.reason,
          status: r.status,
          createdAt: r.createdAt,
        })),
        disputeMetrics: {
          total: parseInt(disputeMetrics[0]?.total || '0'),
          resolved: parseInt(disputeMetrics[0]?.resolved || '0'),
          pending: parseInt(disputeMetrics[0]?.pending || '0'),
          resolutionRate: parseFloat(disputeMetrics[0]?.resolutionrate || '0'),
        },
        activeBookings: activeBookings.map((r: any) => ({
          id: r.id,
          status: r.status,
          servicePrice: parseFloat(r.serviceprice || '0'),
          date: r.date,
          paymentStatus: r.paymentstatus,
          clientName: r.clientName,
          businessName: r.businessName,
          serviceName: r.servicename,
        })),
        cityPerformance: cityStats.map((r: any) => ({
          name: r.city,
          users: parseInt(r.usercount),
          bookings: parseInt(r.bookingcount),
          revenue: parseFloat(r.revenue) || 0,
        })),
        revenue: {
          total: parseFloat(revenueStats[0]?.totalRevenue || '0'),
          completed: parseFloat(revenueStats[0]?.completedRevenue || '0'),
          paid: parseFloat(revenueStats[0]?.paidRevenue || '0'),
          platformEarnings: parseFloat(revenueStats[0]?.totalRevenue || '0') * 0.10,
          pendingPayouts: parseFloat(revenueStats[0]?.pendingPayouts || '0'),
          completedPayouts: parseFloat(revenueStats[0]?.completedPayouts || '0'),
        },
        trends: {
          usersGrowth: this.calculateGrowth(
            parseInt(thisMonthUsers[0]?.count || '0'),
            parseInt(lastMonthUsers[0]?.count || '0')
          ),
          bookingsGrowth: this.calculateGrowth(
            parseInt(thisMonthBookings[0]?.count || '0'),
            parseInt(lastMonthBookings[0]?.count || '0')
          ),
        },
        trafficSources: (() => {
          const o = parseInt(trafficSourceStats[0]?.organic || '0');
          const s = parseInt(trafficSourceStats[0]?.social || '0');
          const r = parseInt(trafficSourceStats[0]?.referrals || '0');
          const d = parseInt(trafficSourceStats[0]?.direct || '0');
          const total = o + s + r + d;
          if (total === 0) return [];
          return [
            { name: 'Organic Search', percentage: Math.round((o / total) * 100) },
            { name: 'Social Media', percentage: Math.round((s / total) * 100) },
            { name: 'Referrals', percentage: Math.round((r / total) * 100) },
            { name: 'Direct', percentage: Math.round((d / total) * 100) },
          ];
        })(),
      };
    } catch (error) {
      this.logger.error('Error fetching dashboard stats:', error.message);
      throw error;
    }
  }

  private calculateGrowth(current: number, previous: number): { value: string; isPositive: boolean } {
    if (previous === 0) return { value: '0%', isPositive: true };
    const growth = ((current - previous) / previous) * 100;
    return {
      value: `${Math.abs(growth).toFixed(1)}%`,
      isPositive: growth >= 0,
    };
  }

  async getRecentActivity() {
    try {
      // New bookings in last 24 hours
      const newBookings = await this.databaseService.query(
        `SELECT b.id, b."createdAt", b.status,
                COALESCE(c.name, 'Unknown') as "clientName",
                COALESCE(s.name, 'Unknown') as "serviceName",
                COALESCE(biz.name, 'Unknown') as "businessName"
         FROM "Booking" b
         LEFT JOIN "User" c ON b."clientId" = c.id
         LEFT JOIN "Service" s ON b."serviceId" = s.id
         LEFT JOIN "Business" biz ON b."businessId" = biz.id
         WHERE b."createdAt" >= NOW() - INTERVAL '24 hours'
         ORDER BY b."createdAt" DESC
         LIMIT 5`,
      );

      // New transactions in last 24 hours
      const newTransactions = await this.databaseService.query(
        `SELECT t.id, t."createdAt", t.amount, t.type, t.status,
                COALESCE(u.name, 'Unknown') as "userName"
         FROM "Transaction" t
         LEFT JOIN "User" u ON t."userId" = u.id
         WHERE t."createdAt" >= NOW() - INTERVAL '24 hours'
         ORDER BY t."createdAt" DESC
         LIMIT 5`,
      );

      // Open/pending disputes
      const openDisputes = await this.databaseService.query(
        `SELECT r.id, r."createdAt", r.reason, r.status,
                COALESCE(u.name, 'Unknown') as "userName"
         FROM "Report" r
         LEFT JOIN "User" u ON r."userId" = u.id
         WHERE r.status = 'pending'
         ORDER BY r."createdAt" DESC
         LIMIT 5`,
      );

      // Recently created businesses (not yet confirmed)
      const pendingBusinesses = await this.databaseService.query(
        `SELECT id, name, email, "createdAt",
                COALESCE(city, 'N/A') as city
         FROM "Business"
         WHERE confirmed = false
         ORDER BY "createdAt" DESC
         LIMIT 5`,
      );

      return {
        newBookings: {
          count: newBookings.length > 0 ? parseInt(String(newBookings[0]?.count || newBookings.length)) : newBookings.length,
          items: newBookings,
        },
        newTransactions: {
          count: newTransactions.length,
          items: newTransactions,
        },
        openDisputes: {
          count: openDisputes.length,
          items: openDisputes,
        },
        pendingBusinesses: {
          count: pendingBusinesses.length,
          items: pendingBusinesses,
        },
      };
    } catch (error) {
      this.logger.error('Error fetching recent activity:', error.message);
      throw error;
    }
  }
}
