import { Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { firstValueFrom } from 'rxjs';
import { DatabaseService } from '../database/database.service';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';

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
    private readonly platformSettingsService: PlatformSettingsService,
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
  async trackUserRegistration(
    userId: string,
    email: string,
    role: string,
    referralCode?: string,
  ) {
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
  async trackPaymentInitiated(
    userId: string,
    amount: number,
    currency: string,
    transactionId: string,
  ) {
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

  async trackPaymentSuccess(
    userId: string,
    amount: number,
    currency: string,
    transactionId: string,
    appointmentId?: string,
  ) {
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

  async trackPaymentFailed(
    userId: string,
    amount: number,
    error: string,
    transactionId: string,
  ) {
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
  async trackAppointmentCreated(
    userId: string,
    businessId: string,
    appointmentId: string,
    amount: number,
  ) {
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

  async trackAppointmentConfirmed(
    userId: string,
    businessId: string,
    appointmentId: string,
  ) {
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

  async trackAppointmentCancelled(
    userId: string,
    businessId: string,
    appointmentId: string,
    reason?: string,
  ) {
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

  async trackAppointmentCompleted(
    userId: string,
    businessId: string,
    appointmentId: string,
  ) {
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
  async trackBusinessCreated(
    businessId: string,
    userId: string,
    businessName: string,
  ) {
    await this.trackEvent({
      event_type: AnalyticsEventType.BUSINESS_CREATED,
      user_id: userId,
      business_id: businessId,
      properties: {
        business_name: businessName,
      },
    });
  }

  async trackBusinessProfileCompleted(
    businessId: string,
    userId: string,
    completionPercentage: number,
  ) {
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
  async trackApiError(
    endpoint: string,
    error: string,
    statusCode: number,
    userId?: string,
  ) {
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

  async trackApiPerformance(
    endpoint: string,
    duration: number,
    method: string,
    statusCode: number,
  ) {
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
          },
        ),
      );

      this.logger.debug(`Event sent to TikTok: ${event.event_type}`);
    } catch (error) {
      this.logger.error(
        `Failed to send event to TikTok: ${error.message}`,
        error.stack,
      );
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
          },
        ),
      );

      this.logger.debug(`Event sent to Clarity: ${event.event_type}`);
    } catch (error) {
      this.logger.error(
        `Failed to send event to Clarity: ${error.message}`,
        error.stack,
      );
    }
  }

  /**
   * Send event to all analytics providers
   */
  private async sendToAnalyticsProviders(event: AnalyticsEvent): Promise<void> {
    await Promise.all([this.sendToTikTok(event), this.sendToClarity(event)]);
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
      event_time: Math.floor(
        new Date(event.timestamp || Date.now()).getTime() / 1000,
      ),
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
      cost_per_conversion: 15.5,
      total_revenue: 12250,
      roi: 2.34,
    };
  }

  /**
   * Execute a query safely — returns fallback on error so Promise.all doesn't abort.
   */
  private async safeQuery(sql: string, fallback: any[] = []): Promise<any[]> {
    try {
      return await this.databaseService.query(sql);
    } catch (e) {
      this.logger.warn('Query failed:', (e as Error).message);
      return fallback;
    }
  }

  /**
   * Get comprehensive dashboard statistics
   */
  async getDashboardStats() {
    try {
      const cashTimestampSql = `CASE
        WHEN p.kind IN ('gateway_refund', 'direct_refund') THEN COALESCE(
          (p.metadata->>'confirmedAt')::timestamptz,
          (p.metadata->>'recordedAt')::timestamptz,
          p."updatedAt",
          p."createdAt"
        )
        ELSE p."createdAt"
      END`;

      // Monthly booking growth (last 12 months)
      let monthlyBookings: any = this.databaseService.query(
        `SELECT 
          TO_CHAR(date_trunc('month', "date"), 'Mon YYYY') as month,
          TO_CHAR(date_trunc('month', "date"), 'YYYY-MM') as monthKey,
          COUNT(*) as bookings,
          COUNT(*) FILTER (WHERE status = 'completed') as completed
        FROM "Booking"
        WHERE "date" >= NOW() - INTERVAL '12 months'
        GROUP BY date_trunc('month', "date"), TO_CHAR(date_trunc('month', "date"), 'Mon YYYY'), TO_CHAR(date_trunc('month', "date"), 'YYYY-MM')
        ORDER BY date_trunc('month', "date")`,
      );

      // Daily recorded customer cash (last 7 days)
      let dailyRevenue: any = this.databaseService.query(
        `SELECT
          TO_CHAR(date_trunc('day', ${cashTimestampSql}), 'Dy') as day,
          COALESCE(SUM(CASE
            WHEN p.kind IN ('gateway_payment', 'wallet_payment', 'direct_payment') THEN p.amount
            ELSE -p.amount
          END), 0) as amount
        FROM "BookingPayment" p
        WHERE ${cashTimestampSql} >= NOW() - INTERVAL '7 days'
          AND p.status = 'completed'
          AND p.kind IN (
            'gateway_payment', 'wallet_payment', 'direct_payment', 'gateway_refund', 'direct_refund'
          )
        GROUP BY date_trunc('day', ${cashTimestampSql}), TO_CHAR(date_trunc('day', ${cashTimestampSql}), 'Dy')
        ORDER BY date_trunc('day', ${cashTimestampSql})`,
      );

      // Top services by booking count
      let topServices: any = this.databaseService.query(
        `SELECT 
          s.name,
          COUNT(b.id) as count
        FROM "Booking" b
        JOIN "Service" s ON b."serviceId" = s.id
        GROUP BY s.id, s.name
        ORDER BY count DESC
        LIMIT 5`,
      );

      // User registration trends (monthly)
      let userGrowth: any = this.databaseService.query(
        `SELECT 
          TO_CHAR(date_trunc('month', "createdAt"), 'Mon YYYY') as day,
          TO_CHAR(date_trunc('month', "createdAt"), 'YYYY-MM') as monthKey,
          COUNT(*) as users
        FROM "User"
        WHERE "createdAt" >= NOW() - INTERVAL '7 months'
        GROUP BY date_trunc('month', "createdAt"), TO_CHAR(date_trunc('month', "createdAt"), 'Mon YYYY'), TO_CHAR(date_trunc('month', "createdAt"), 'YYYY-MM')
        ORDER BY date_trunc('month', "createdAt")`,
      );

      // Conversion funnel
      let totalUsers: any = this.databaseService.query(
        'SELECT COUNT(*) as count FROM "User"',
      );
      let totalBookingsResult: any = this.databaseService.query(
        'SELECT COUNT(*) as count FROM "Booking"',
      );
      let completedBookingsResult: any = this.databaseService.query(
        'SELECT COUNT(*) as count FROM "Booking" WHERE status = \'completed\'',
      );

      // New users (last 30 days)
      let newUsersResult: any = this.databaseService.query(
        'SELECT COUNT(*) as count FROM "User" WHERE "createdAt" >= NOW() - INTERVAL \'30 days\'',
      );

      // Device breakdown (from user deviceInfo JSON column)
      let deviceStats: any = this.databaseService.query(
        `SELECT 
          COALESCE("deviceInfo"->>'osName', 'Unknown') as name,
          COUNT(*) as value
        FROM "User"
        WHERE "deviceInfo" IS NOT NULL
        GROUP BY "deviceInfo"->>'osName'
        ORDER BY value DESC`,
      );

      // Reports/disputes
      let recentReports: any = this.databaseService.query(
        `SELECT id, "userId", "bookingId", reason, status, "createdAt"
        FROM "Report"
        ORDER BY "createdAt" DESC
        LIMIT 10`,
      );

      // Dispute metrics
      let disputeMetrics: any = this.databaseService.query(
        `SELECT
          COUNT(*) as total,
          COUNT(*) FILTER (WHERE status = 'resolved') as resolved,
          COUNT(*) FILTER (WHERE status = 'pending') as pending,
          CASE WHEN COUNT(*) > 0 
            THEN ROUND(COUNT(*) FILTER (WHERE status = 'resolved')::numeric / COUNT(*) * 100, 1)
            ELSE 0 END as resolutionRate
        FROM "Report"`,
      );

      // Attribute each booking once to the client's city. Business-city aggregation
      // would count the same booking again when both parties share a city.
      let cityStats: any = this.safeQuery(
        `WITH booking_amounts AS (
          SELECT b.*,
            ROUND(COALESCE(
              CASE
                WHEN LOWER(COALESCE(b.notes, '')) LIKE '%home%'
                  AND b."serviceHomeServicePrice" IS NOT NULL
                  THEN b."serviceHomeServicePrice"
                WHEN (
                  LOWER(COALESCE(b.notes, '')) LIKE '%on-site%'
                  OR LOWER(COALESCE(b.notes, '')) LIKE '%onsite%'
                  OR LOWER(COALESCE(b.notes, '')) LIKE '%office%'
                ) AND b."serviceOnSitePrice" IS NOT NULL
                  THEN b."serviceOnSitePrice"
                ELSE b."servicePrice"
              END,
              b."servicePrice"
            )::numeric, 2) AS "effectivePrice"
          FROM "Booking" b
        )
        SELECT
          COALESCE(NULLIF(u.city, ''), 'Unknown') as city,
          COUNT(DISTINCT u.id) as "registeredCount",
          COUNT(DISTINCT b."clientId") as "activeUserCount",
          COUNT(b.id) as "bookingCount",
          COALESCE(SUM(
            COALESCE(
              b."totalRecordedPayment",
              CASE WHEN b."paymentStatus" IN ('paid', 'held_in_escrow', 'paid_to_business')
                THEN b."effectivePrice" ELSE 0 END
            ) - COALESCE((
              SELECT SUM(p.amount) FROM "BookingPayment" p
              WHERE p."bookingId" = b.id AND p.status = 'completed'
                AND p.kind IN ('gateway_refund', 'direct_refund')
            ), 0)
          ), 0) as "revenue"
        FROM "User" u
        LEFT JOIN booking_amounts b ON b."clientId" = u.id
        GROUP BY COALESCE(NULLIF(u.city, ''), 'Unknown')
        HAVING COUNT(b.id) > 0
        ORDER BY "revenue" DESC
        LIMIT 5`,
      );

      // Active bookings and completed installments still awaiting direct collection.
      let activeBookings: any = this.databaseService.query(
        `SELECT b.id, b.status, b."servicePrice", b."platformFeeRate",
               b."serviceHomeServicePrice", b."serviceOnSitePrice", b.notes,
               b."platformFeeAmount", b."businessPaymentAmount",
               b."paymentPlanPercentage", b."paymentChannel", b."requiresDirectPayment",
               b."upfrontAmount", b."directPaymentAmount", b."totalRecordedPayment",
               b."outstandingAmount", b."platformFeeShortfallAmount",
               b."gatewayRefundAmount", b."directRefundDueAmount",
               b."directRefundRecordedAmount", b."settledAt",
               b.date, b."createdAt", b."paymentStatus",
               c.name as "clientName", c.id as "clientId",
               biz.name as "businessName", biz.id as "businessId",
               s.name as "serviceName"
        FROM "Booking" b
        JOIN "User" c ON b."clientId" = c.id
        JOIN "Business" biz ON b."businessId" = biz.id
        LEFT JOIN "Service" s ON b."serviceId" = s.id
        WHERE b.status IN ('pending', 'confirmed', 'in-progress', 'paid')
           OR (
             b.status = 'completed'
             AND b."requiresDirectPayment" = TRUE
             AND b."paymentStatus" = 'installment_balance_pending'
             AND COALESCE(b."outstandingAmount", 0) > 0
           )
        ORDER BY b.date DESC LIMIT 5`,
      );

      // Booking value, recorded customer payment, and unsettled obligations.
      // Payout estimates follow scheduler order so waiver use and debt offsets
      // are applied once per business rather than independently per booking.
      let revenueStats: any = this.databaseService.query(
        `WITH booking_amounts AS (
          SELECT b.*, bus."feeDebtBalance", bus."paidBookingCount",
                 c.status AS "checkoutStatus",
            ROUND(COALESCE(
              CASE
                WHEN LOWER(COALESCE(b.notes, '')) LIKE '%home%'
                  AND b."serviceHomeServicePrice" IS NOT NULL
                  THEN b."serviceHomeServicePrice"
                WHEN (
                  LOWER(COALESCE(b.notes, '')) LIKE '%on-site%'
                  OR LOWER(COALESCE(b.notes, '')) LIKE '%onsite%'
                  OR LOWER(COALESCE(b.notes, '')) LIKE '%office%'
                ) AND b."serviceOnSitePrice" IS NOT NULL
                  THEN b."serviceOnSitePrice"
                ELSE b."servicePrice"
              END,
              b."servicePrice"
            )::numeric, 2) AS "effectivePrice"
          FROM "Booking" b
          JOIN "Business" bus ON bus.id = b."businessId"
          LEFT JOIN "BookingCheckout" c ON c.id = b."checkoutId"
        ), payout_candidates AS (
          SELECT ba.*,
            ROW_NUMBER() OVER (
              PARTITION BY ba."businessId" ORDER BY ba.date, ba.id
            ) - 1 AS "priorPendingCount"
          FROM booking_amounts ba
          WHERE ba.status = 'completed'
            AND ba."paymentStatus" = 'held_in_escrow'
            AND ba."requiresDirectPayment" = FALSE
            AND ba.date + INTERVAL '30 minutes' <= NOW()
            AND (ba."paymentChannel" <> 'flutterwave'
              OR ba."checkoutStatus" IN ('paid', 'partially_refunded'))
            AND NOT EXISTS (
              SELECT 1 FROM "Report" r
              WHERE r."bookingId" = ba.id AND r.status = 'pending'
            )
        ), payout_amounts AS (
          SELECT pc.*,
            GREATEST(
              COALESCE(pc."upfrontAmount", pc."effectivePrice") -
              CASE WHEN pc."paidBookingCount" + pc."priorPendingCount" < 3 THEN 0::numeric
                ELSE ROUND(pc."effectivePrice" * pc."platformFeeRate" / 100, 2)
              END,
              0
            ) AS "grossCredit"
          FROM payout_candidates pc
        ), payout_estimates AS (
          SELECT pa.*,
            pa."grossCredit" - LEAST(
              pa."grossCredit",
              GREATEST(
                pa."feeDebtBalance" - COALESCE(SUM(pa."grossCredit") OVER (
                  PARTITION BY pa."businessId" ORDER BY pa.date, pa.id
                  ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
                ), 0),
                0
              )
            ) AS "estimatedWalletCredit"
          FROM payout_amounts pa
        )
        SELECT
          COALESCE(SUM("effectivePrice") FILTER (
            WHERE status IN ('completed', 'paid', 'confirmed')
          ), 0) AS "grossBookingValue",
          COALESCE(SUM("effectivePrice") FILTER (WHERE status = 'completed'), 0) AS "completedBookingValue",
          COALESCE(SUM("effectivePrice") FILTER (WHERE status = 'paid'), 0) AS "paidBookingValue",
          COALESCE(SUM(COALESCE(
            "totalRecordedPayment",
            CASE WHEN "paymentStatus" IN ('paid', 'held_in_escrow', 'paid_to_business')
              THEN "effectivePrice" ELSE 0 END
          )), 0) AS "totalRecordedPayment",
          COALESCE(SUM(COALESCE("outstandingAmount", 0)) FILTER (
            WHERE "requiresDirectPayment" = TRUE
              AND status IN ('pending', 'confirmed', 'in-progress', 'completed', 'paid', 'no-show')
              AND "paymentStatus" IN ('held_in_escrow', 'installment_balance_pending')
              AND COALESCE("outstandingAmount", 0) > 0
          ), 0) AS "outstandingBalance",
          COALESCE(SUM("effectivePrice") FILTER (
            WHERE status = 'completed' AND "paymentStatus" = 'held_in_escrow'
              AND "requiresDirectPayment" = FALSE
          ), 0) AS "heldEscrowBalance",
          COALESCE((SELECT SUM("estimatedWalletCredit") FROM payout_estimates), 0)
            AS "estimatedPendingPayouts"
        FROM booking_amounts`,
      );

      let recordedFees: any = this.databaseService.query(
        `SELECT
           COALESCE(SUM(CAST("platformFeeAmount" AS DECIMAL)) FILTER (
             WHERE "settledAt" IS NOT NULL
           ), 0) AS "platformEarnings",
           COALESCE(SUM(CAST("platformFeeShortfallAmount" AS DECIMAL)) FILTER (
             WHERE "settledAt" IS NOT NULL
           ), 0) AS "feeShortfalls",
           COALESCE(SUM(CAST("cancellationFee" AS DECIMAL)), 0) AS "cancellationFees"
         FROM "Booking"`,
      );

      let cashMetrics: any = this.databaseService.query(
        `SELECT
           COALESCE(SUM(p.amount) FILTER (
             WHERE p.kind = 'gateway_payment' AND p.status = 'completed'
           ), 0) AS "gatewayPayments",
           COALESCE(SUM(p.amount) FILTER (
             WHERE p.kind = 'wallet_payment' AND p.status = 'completed'
           ), 0) AS "walletPayments",
           COALESCE(SUM(p.amount) FILTER (
             WHERE p.kind = 'gateway_refund' AND p.status = 'completed'
           ), 0) AS "gatewayRefunds",
           COALESCE(SUM(p.amount) FILTER (
             WHERE p.kind = 'direct_payment' AND p.status = 'completed'
           ), 0) AS "directPayments",
           COALESCE(SUM(p.amount) FILTER (
             WHERE p.kind = 'direct_refund' AND p.status = 'completed'
           ), 0) AS "directRefunds",
           COALESCE(SUM(p.amount) FILTER (
             WHERE p.kind = 'wallet_payout' AND p.status = 'completed'
           ), 0) AS "walletPayouts",
           COALESCE(SUM(p.amount) FILTER (
             WHERE p.kind = 'wallet_payout_reversal' AND p.status = 'completed'
           ), 0) AS "walletReversals",
           (SELECT COALESCE(SUM(p.amount), 0) FROM "BookingPayment" p
            WHERE p.kind = 'gateway_refund'
              AND (p.status IN ('pending', 'processing', 'failed')
                OR COALESCE((p.metadata->>'reconciliationRequired')::boolean, FALSE)))
             AS "pendingGatewayRefunds",
           (SELECT COALESCE(SUM("feeDebtBalance"), 0) FROM "Business") AS "feeDebtBalance"
         FROM "BookingPayment" p`,
      );
      let platformSettings: any = this.platformSettingsService.getSettings();

      // Trend calculations (compare this month vs last month)
      let thisMonthBookings: any = this.databaseService.query(
        `SELECT COUNT(*) as count FROM "Booking" 
        WHERE "date" >= date_trunc('month', NOW())`,
      );
      let lastMonthBookings: any = this.databaseService.query(
        `SELECT COUNT(*) as count FROM "Booking" 
        WHERE "date" >= date_trunc('month', NOW() - INTERVAL '1 month') 
        AND "date" < date_trunc('month', NOW())`,
      );
      let thisMonthUsers: any = this.databaseService.query(
        `SELECT COUNT(*) as count FROM "User" 
        WHERE "createdAt" >= date_trunc('month', NOW())`,
      );
      let lastMonthUsers: any = this.databaseService.query(
        `SELECT COUNT(*) as count FROM "User" 
        WHERE "createdAt" >= date_trunc('month', NOW() - INTERVAL '1 month') 
        AND "createdAt" < date_trunc('month', NOW())`,
      );

      // Traffic sources (from WebsiteVisitor table, last 30 days)
      let trafficSourceStats: any = this.safeQuery(
        `SELECT
          COUNT(*) FILTER (WHERE source_cat = 'Organic Search') as organic,
          COUNT(*) FILTER (WHERE source_cat = 'Social Media') as social,
          COUNT(*) FILTER (WHERE source_cat = 'Referrals') as referrals,
          COUNT(*) FILTER (WHERE source_cat = 'Direct') as direct
        FROM (
          SELECT CASE
            WHEN "utmMedium" = 'organic' OR "utmSource" ILIKE '%google%' OR "utmSource" ILIKE '%bing%' OR "utmSource" ILIKE '%yahoo%'
              OR "referrer" ILIKE '%google.%' OR "referrer" ILIKE '%bing.%' OR "referrer" ILIKE '%yahoo.%' OR "referrer" ILIKE '%duckduckgo%'
            THEN 'Organic Search'
            WHEN "utmMedium" = 'social' OR "utmSource" ILIKE '%facebook%' OR "utmSource" ILIKE '%instagram%' OR "utmSource" ILIKE '%tiktok%'
              OR "utmSource" ILIKE '%twitter%' OR "utmSource" ILIKE '%linkedin%'
              OR "referrer" ILIKE '%facebook.%' OR "referrer" ILIKE '%instagram.%' OR "referrer" ILIKE '%tiktok.%'
              OR "referrer" ILIKE '%twitter.%' OR "referrer" ILIKE '%linkedin.%' OR "referrer" ILIKE '%pinterest.%' OR "referrer" ILIKE '%youtube.%'
            THEN 'Social Media'
            WHEN "referrer" IS NOT NULL AND "referrer" != '' THEN 'Referrals'
            ELSE 'Direct'
          END as source_cat
          FROM "WebsiteVisitor"
          WHERE "entryAt" >= NOW() - INTERVAL '30 days'
        ) classified`,
      );

      // Execute all queries in parallel
      [
        monthlyBookings,
        dailyRevenue,
        topServices,
        userGrowth,
        totalUsers,
        totalBookingsResult,
        completedBookingsResult,
        newUsersResult,
        deviceStats,
        recentReports,
        disputeMetrics,
        cityStats,
        activeBookings,
        revenueStats,
        recordedFees,
        cashMetrics,
        thisMonthBookings,
        lastMonthBookings,
        thisMonthUsers,
        lastMonthUsers,
        trafficSourceStats,
        platformSettings,
      ] = await Promise.all([
        monthlyBookings,
        dailyRevenue,
        topServices,
        userGrowth,
        totalUsers,
        totalBookingsResult,
        completedBookingsResult,
        newUsersResult,
        deviceStats,
        recentReports,
        disputeMetrics,
        cityStats,
        activeBookings,
        revenueStats,
        recordedFees,
        cashMetrics,
        thisMonthBookings,
        lastMonthBookings,
        thisMonthUsers,
        lastMonthUsers,
        trafficSourceStats,
        platformSettings,
      ]);

      return {
        bookingGrowth: monthlyBookings.map((r: any) => ({
          month: r.month,
          monthKey: r.monthkey,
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
          monthKey: r.monthkey,
          users: parseInt(r.users),
        })),
        funnel: {
          totalUsers: parseInt(totalUsers[0]?.count || '0'),
          totalBookings: parseInt(totalBookingsResult[0]?.count || '0'),
          completedBookings: parseInt(completedBookingsResult[0]?.count || '0'),
          newUsers: parseInt(newUsersResult[0]?.count || '0'),
        },
        deviceBreakdown:
          deviceStats.length > 0
            ? deviceStats.map((r: any) => ({
                name: r.name,
                value: parseInt(r.value),
              }))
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
          servicePrice: parseFloat(r.servicePrice || '0'),
          serviceHomeServicePrice:
            r.serviceHomeServicePrice == null
              ? null
              : parseFloat(r.serviceHomeServicePrice),
          serviceOnSitePrice:
            r.serviceOnSitePrice == null
              ? null
              : parseFloat(r.serviceOnSitePrice),
          notes: r.notes,
          platformFeeRate: parseFloat(r.platformFeeRate || '0'),
          platformFeeAmount:
            r.platformFeeAmount == null
              ? null
              : parseFloat(r.platformFeeAmount || '0'),
          businessPaymentAmount:
            r.businessPaymentAmount === null
              ? null
              : parseFloat(r.businessPaymentAmount || '0'),
          paymentPlanPercentage: parseInt(r.paymentPlanPercentage || '100'),
          paymentChannel: r.paymentChannel,
          requiresDirectPayment: r.requiresDirectPayment,
          upfrontAmount:
            r.upfrontAmount == null ? null : parseFloat(r.upfrontAmount || '0'),
          directPaymentAmount: parseFloat(r.directPaymentAmount || '0'),
          totalRecordedPayment:
            r.totalRecordedPayment == null
              ? null
              : parseFloat(r.totalRecordedPayment || '0'),
          outstandingAmount:
            r.outstandingAmount == null
              ? null
              : parseFloat(r.outstandingAmount || '0'),
          platformFeeShortfallAmount: parseFloat(
            r.platformFeeShortfallAmount || '0',
          ),
          gatewayRefundAmount: parseFloat(r.gatewayRefundAmount || '0'),
          directRefundDueAmount: parseFloat(r.directRefundDueAmount || '0'),
          directRefundRecordedAmount: parseFloat(
            r.directRefundRecordedAmount || '0',
          ),
          settledAt: r.settledAt,
          date: r.date,
          paymentStatus: r.paymentStatus,
          clientName: r.clientName,
          businessName: r.businessName,
          serviceName: r.serviceName,
        })),
        cityPerformance: cityStats.map((r: any) => ({
          name: r.city,
          users: parseInt(r.activeUserCount) || 0,
          registeredUsers: parseInt(r.registeredCount) || 0,
          bookings: parseInt(r.bookingCount) || 0,
          revenue: parseFloat(r.revenue) || 0,
        })),
        revenue: {
          total:
            parseFloat(cashMetrics[0]?.gatewayPayments || '0') -
            parseFloat(cashMetrics[0]?.gatewayRefunds || '0') +
            parseFloat(cashMetrics[0]?.walletPayments || '0') +
            parseFloat(cashMetrics[0]?.directPayments || '0') -
            parseFloat(cashMetrics[0]?.directRefunds || '0'),
          grossBookingValue: parseFloat(
            revenueStats[0]?.grossBookingValue || '0',
          ),
          completedBookingValue: parseFloat(
            revenueStats[0]?.completedBookingValue || '0',
          ),
          paidBookingValue: parseFloat(
            revenueStats[0]?.paidBookingValue || '0',
          ),
          totalRecordedPayment: parseFloat(
            revenueStats[0]?.totalRecordedPayment || '0',
          ),
          gatewayPayments: parseFloat(cashMetrics[0]?.gatewayPayments || '0'),
          walletPayments: parseFloat(cashMetrics[0]?.walletPayments || '0'),
          gatewayRefunds: parseFloat(cashMetrics[0]?.gatewayRefunds || '0'),
          directPayments: parseFloat(cashMetrics[0]?.directPayments || '0'),
          directRefunds: parseFloat(cashMetrics[0]?.directRefunds || '0'),
          totalRefunds:
            parseFloat(cashMetrics[0]?.gatewayRefunds || '0') +
            parseFloat(cashMetrics[0]?.directRefunds || '0'),
          platformCollectedCash:
            parseFloat(cashMetrics[0]?.gatewayPayments || '0') -
            parseFloat(cashMetrics[0]?.gatewayRefunds || '0') +
            parseFloat(cashMetrics[0]?.walletPayments || '0'),
          directCollectedCash:
            parseFloat(cashMetrics[0]?.directPayments || '0') -
            parseFloat(cashMetrics[0]?.directRefunds || '0'),
          outstandingBalance: parseFloat(
            revenueStats[0]?.outstandingBalance || '0',
          ),
          platformEarnings: parseFloat(
            recordedFees[0]?.platformEarnings || '0',
          ),
          cancellationFees: parseFloat(
            recordedFees[0]?.cancellationFees || '0',
          ),
          feeShortfalls: parseFloat(recordedFees[0]?.feeShortfalls || '0'),
          feeDebtBalance: parseFloat(cashMetrics[0]?.feeDebtBalance || '0'),
          pendingGatewayRefunds: parseFloat(
            cashMetrics[0]?.pendingGatewayRefunds || '0',
          ),
          heldEscrowBalance: parseFloat(
            revenueStats[0]?.heldEscrowBalance || '0',
          ),
          pendingPayouts: parseFloat(
            revenueStats[0]?.estimatedPendingPayouts || '0',
          ),
          grossWalletPayouts: parseFloat(cashMetrics[0]?.walletPayouts || '0'),
          walletReversals: parseFloat(cashMetrics[0]?.walletReversals || '0'),
          completedPayouts:
            parseFloat(cashMetrics[0]?.walletPayouts || '0') -
            parseFloat(cashMetrics[0]?.walletReversals || '0'),
        },
        companyProfitPercentage: platformSettings.companyProfitPercentage,
        trends: {
          usersGrowth: this.calculateGrowth(
            parseInt(thisMonthUsers[0]?.count || '0'),
            parseInt(lastMonthUsers[0]?.count || '0'),
          ),
          bookingsGrowth: this.calculateGrowth(
            parseInt(thisMonthBookings[0]?.count || '0'),
            parseInt(lastMonthBookings[0]?.count || '0'),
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
            {
              name: 'Organic Search',
              percentage: Math.round((o / total) * 100),
            },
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

  private calculateGrowth(
    current: number,
    previous: number,
  ): { value: string; isPositive: boolean } {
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
          count:
            newBookings.length > 0
              ? parseInt(String(newBookings[0]?.count || newBookings.length))
              : newBookings.length,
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

  /**
   * Analytics page data — real database values for revenue, users, bookings.
   * Accepts optional dateFrom/dateTo to filter by the global date range.
   */
  async getAnalyticsPage(dateFrom?: string, dateTo?: string) {
    try {
      // Only accept strict YYYY-MM-DD inputs before any interpolation —
      // /analytics/page is unauthenticated, so raw query params are attacker-controlled.
      // Anything else is treated as "no filter" (same path as unset params).
      dateFrom = /^\d{4}-\d{2}-\d{2}$/.test(dateFrom ?? '')
        ? dateFrom
        : undefined;
      dateTo = /^\d{4}-\d{2}-\d{2}$/.test(dateTo ?? '') ? dateTo : undefined;

      // Build date filter fragments
      const hasDateFilter = !!(dateFrom || dateTo);
      const bookingDateFilter = hasDateFilter
        ? `AND b.date >= '${dateFrom || '2020-01-01'}'::date AND b.date <= '${dateTo || '2099-12-31'}'::date + interval '1 day'`
        : '';
      const bookingDateFilterWhere = hasDateFilter
        ? `WHERE b.date >= '${dateFrom || '2020-01-01'}'::date AND b.date <= '${dateTo || '2099-12-31'}'::date + interval '1 day'`
        : '';
      const userDateFilter = hasDateFilter
        ? `AND "createdAt" >= '${dateFrom || '2020-01-01'}'::date AND "createdAt" <= '${dateTo || '2099-12-31'}'::date + interval '1 day'`
        : '';
      const userDateFilterWhere = hasDateFilter
        ? `WHERE "createdAt" >= '${dateFrom || '2020-01-01'}'::date AND "createdAt" <= '${dateTo || '2099-12-31'}'::date + interval '1 day'`
        : '';
      const cashTimestampSql = `CASE
        WHEN p.kind IN ('gateway_refund', 'direct_refund') THEN COALESCE(
          (p.metadata->>'confirmedAt')::timestamptz,
          (p.metadata->>'recordedAt')::timestamptz,
          p."updatedAt",
          p."createdAt"
        )
        ELSE p."createdAt"
      END`;
      const paymentDateFilter = hasDateFilter
        ? `AND ${cashTimestampSql} >= '${dateFrom || '2020-01-01'}'::date AND ${cashTimestampSql} <= '${dateTo || '2099-12-31'}'::date + interval '1 day'`
        : '';
      const effectivePriceSql = `ROUND(COALESCE(
        CASE
          WHEN LOWER(COALESCE(b.notes, '')) LIKE '%home%'
            AND b."serviceHomeServicePrice" IS NOT NULL
            THEN b."serviceHomeServicePrice"
          WHEN (
            LOWER(COALESCE(b.notes, '')) LIKE '%on-site%'
            OR LOWER(COALESCE(b.notes, '')) LIKE '%onsite%'
            OR LOWER(COALESCE(b.notes, '')) LIKE '%office%'
          ) AND b."serviceOnSitePrice" IS NOT NULL
            THEN b."serviceOnSitePrice"
          ELSE b."servicePrice"
        END,
        b."servicePrice"
      )::numeric, 2)`;
      const recordedPaymentSql = `COALESCE(
        b."totalRecordedPayment",
        CASE WHEN b."paymentStatus" IN ('paid', 'held_in_escrow', 'paid_to_business')
          THEN ${effectivePriceSql} ELSE 0 END
      )`;
      const recordedRevenueSql = `${recordedPaymentSql} - COALESCE((
        SELECT SUM(p.amount)
        FROM "BookingPayment" p
        WHERE p."bookingId" = b.id AND p.status = 'completed'
          AND p.kind IN ('gateway_refund', 'direct_refund')
      ), 0)`;

      // 1. Monthly recorded customer cash by payment timestamp
      let monthlyRevenue: any[] = [];
      try {
        const revenueWhere = hasDateFilter
          ? `WHERE TRUE ${paymentDateFilter}`
          : `WHERE ${cashTimestampSql} >= date_trunc('month', NOW()) - interval '5 months'`;
        monthlyRevenue = await this.databaseService.query(
          `SELECT TO_CHAR(date_trunc('month', ${cashTimestampSql}), 'Mon') as month,
                  TO_CHAR(date_trunc('month', ${cashTimestampSql}), 'YYYY-MM') as monthKey,
                  COALESCE(SUM(p.amount) FILTER (
                    WHERE p.kind IN ('gateway_payment', 'wallet_payment', 'direct_payment')
                  ), 0) as "recordedPayments",
                  COALESCE(SUM(p.amount) FILTER (
                    WHERE p.kind IN ('gateway_refund', 'direct_refund')
                  ), 0) as refunds,
                  COALESCE(SUM(CASE
                    WHEN p.kind IN ('gateway_payment', 'wallet_payment', 'direct_payment') THEN p.amount
                    ELSE -p.amount
                  END), 0) as revenue
           FROM "BookingPayment" p
           ${revenueWhere}
             AND p.status = 'completed'
             AND p.kind IN (
               'gateway_payment', 'wallet_payment', 'direct_payment', 'gateway_refund', 'direct_refund'
             )
           GROUP BY date_trunc('month', ${cashTimestampSql}), TO_CHAR(date_trunc('month', ${cashTimestampSql}), 'Mon')
           ORDER BY date_trunc('month', ${cashTimestampSql})`,
        );
      } catch (e) {
        this.logger.warn('Monthly revenue query failed:', (e as Error).message);
      }

      // 2. User acquisition — new clients vs vendors per month (last 6 months or date-filtered)
      let userAcquisition: any[] = [];
      try {
        const userWhere = hasDateFilter
          ? userDateFilterWhere
          : `WHERE "createdAt" >= date_trunc('month', NOW()) - interval '5 months'`;
        userAcquisition = await this.databaseService.query(
          `SELECT TO_CHAR(date_trunc('month', "createdAt"), 'Mon') as month,
                  TO_CHAR(date_trunc('month', "createdAt"), 'YYYY-MM') as monthKey,
                  COUNT(*) FILTER (WHERE role = 'client') as clients,
                  COUNT(*) FILTER (WHERE role IN ('business', 'vendor')) as vendors
           FROM "User"
           ${userWhere}
           GROUP BY date_trunc('month', "createdAt"), TO_CHAR(date_trunc('month', "createdAt"), 'Mon')
           ORDER BY date_trunc('month', "createdAt")`,
        );
      } catch (e) {
        this.logger.warn(
          'User acquisition query failed:',
          (e as Error).message,
        );
      }

      // 3. Booking categories — bookings grouped by service category
      let bookingCategories: any[] = [];
      try {
        bookingCategories = await this.databaseService.query(
          `SELECT COALESCE(NULLIF(s.category, ''), 'Other') as name,
                  COUNT(*) as value
           FROM "Booking" b
           JOIN "Service" s ON b."serviceId" = s.id
           ${bookingDateFilterWhere}
           GROUP BY COALESCE(NULLIF(s.category, ''), 'Other')
           ORDER BY value DESC
           LIMIT 5`,
        );
      } catch (e) {
        this.logger.warn(
          'Booking categories query failed:',
          (e as Error).message,
        );
      }

      // 4. Peak booking hours — bookings grouped by hour of day
      let hourlyBookings: any[] = [];
      try {
        hourlyBookings = await this.databaseService.query(
          `SELECT EXTRACT(HOUR FROM b.date) as hour,
                  COUNT(*) as count
           FROM "Booking" b
           ${bookingDateFilterWhere}
           GROUP BY EXTRACT(HOUR FROM b.date)
           ORDER BY hour`,
        );
      } catch (e) {
        this.logger.warn('Hourly bookings query failed:', (e as Error).message);
      }

      // 5. Booking status breakdown
      let bookingStatuses: any[] = [];
      try {
        bookingStatuses = await this.databaseService.query(
          `SELECT COALESCE(b.status, 'unknown') as status,
                  COUNT(*) as count
           FROM "Booking" b
           ${bookingDateFilterWhere}
           GROUP BY COALESCE(b.status, 'unknown')
           ORDER BY count DESC`,
        );
      } catch (e) {
        this.logger.warn('Booking status query failed:', (e as Error).message);
      }

      // 6. Top 10 services by revenue
      let topServices: any[] = [];
      try {
        const svcWhere = hasDateFilter
          ? `WHERE b."paymentStatus" IN ('paid', 'held_in_escrow', 'installment_balance_pending', 'paid_to_business', 'refund_pending', 'refunded') ${bookingDateFilter}`
          : `WHERE b."paymentStatus" IN ('paid', 'held_in_escrow', 'installment_balance_pending', 'paid_to_business', 'refund_pending', 'refunded')`;
        topServices = await this.databaseService.query(
          `SELECT s.name as service,
                  COALESCE(NULLIF(s.category, ''), 'Other') as category,
                  COUNT(*) as bookings,
                  COALESCE(SUM(${recordedRevenueSql}), 0) as revenue
           FROM "Booking" b
           JOIN "Service" s ON b."serviceId" = s.id
           ${svcWhere}
           GROUP BY s.id, s.name, s.category
           ORDER BY revenue DESC
           LIMIT 10`,
        );
      } catch (e) {
        this.logger.warn('Top services query failed:', (e as Error).message);
      }

      // 7. Top 10 businesses by revenue
      let topBusinesses: any[] = [];
      try {
        const busWhere = hasDateFilter
          ? `WHERE b."paymentStatus" IN ('paid', 'held_in_escrow', 'installment_balance_pending', 'paid_to_business', 'refund_pending', 'refunded') ${bookingDateFilter}`
          : `WHERE b."paymentStatus" IN ('paid', 'held_in_escrow', 'installment_balance_pending', 'paid_to_business', 'refund_pending', 'refunded')`;
        topBusinesses = await this.databaseService.query(
          `SELECT bus.name as business,
                  bus.city as city,
                  COUNT(b.id) as bookings,
                  COALESCE(SUM(${recordedRevenueSql}), 0) as revenue,
                  COALESCE(bus.rating, 0) as rating
           FROM "Booking" b
           JOIN "Business" bus ON b."businessId" = bus.id
           ${busWhere}
           GROUP BY bus.id, bus.name, bus.city, bus.rating
           ORDER BY revenue DESC
           LIMIT 10`,
        );
      } catch (e) {
        this.logger.warn('Top businesses query failed:', (e as Error).message);
      }

      // 8. Payment status breakdown
      let paymentStatuses: any[] = [];
      try {
        paymentStatuses = await this.databaseService.query(
          `SELECT COALESCE(b."paymentStatus", 'unknown') as status,
                  COUNT(*) as count,
                  COALESCE(SUM(${recordedPaymentSql}), 0) as amount
           FROM "Booking" b
           ${bookingDateFilterWhere}
           GROUP BY COALESCE(b."paymentStatus", 'unknown')
           ORDER BY count DESC`,
        );
      } catch (e) {
        this.logger.warn('Payment status query failed:', (e as Error).message);
      }

      // 9. Weekly booking trend (last 8 weeks or date-filtered)
      let weeklyBookings: any[] = [];
      try {
        const weekWhere = hasDateFilter
          ? bookingDateFilterWhere
          : `WHERE b.date >= date_trunc('week', NOW()) - interval '7 weeks'`;
        weeklyBookings = await this.databaseService.query(
          `SELECT TO_CHAR(date_trunc('week', b.date), 'Mon DD') as week,
                  TO_CHAR(date_trunc('week', b.date), 'YYYY-MM-DD') as weekKey,
                  COUNT(*) as bookings,
                  COALESCE(SUM(${recordedRevenueSql}), 0) as revenue
           FROM "Booking" b
           ${weekWhere}
           GROUP BY date_trunc('week', b.date), TO_CHAR(date_trunc('week', b.date), 'Mon DD')
           ORDER BY date_trunc('week', b.date)`,
        );
      } catch (e) {
        this.logger.warn('Weekly bookings query failed:', (e as Error).message);
      }

      // 10. Comprehensive summary KPIs
      let summary = {
        totalRevenue: 0,
        grossBookingValue: 0,
        totalRecordedPayment: 0,
        platformCollectedCash: 0,
        walletPayments: 0,
        directCollectedCash: 0,
        outstandingBalance: 0,
        platformFees: 0,
        feeShortfalls: 0,
        businessWalletPayouts: 0,
        feeDebtBalance: 0,
        pendingGatewayRefunds: 0,
        newUsers: 0,
        totalBookings: 0,
        avgOrderValue: 0,
        totalBusinesses: 0,
        totalVendors: 0,
        totalClients: 0,
        completedBookings: 0,
        cancelledBookings: 0,
        pendingBookings: 0,
        totalRefunds: 0,
        completionRate: 0,
        cancellationRate: 0,
        totalReviews: 0,
        avgRating: 0,
      };
      try {
        const kpiWhere = hasDateFilter ? bookingDateFilterWhere : '';
        const kpiRows = await this.databaseService.query(
          `SELECT
             COALESCE(SUM(${effectivePriceSql}), 0) as "grossBookingValue",
             COALESCE(SUM(${recordedPaymentSql}), 0) as "totalRecordedPayment",
             COALESCE(SUM(COALESCE(b."outstandingAmount", 0)) FILTER (
               WHERE b."requiresDirectPayment" = TRUE
                 AND b.status IN ('pending', 'confirmed', 'in-progress', 'completed', 'paid', 'no-show')
                 AND b."paymentStatus" IN ('held_in_escrow', 'installment_balance_pending')
                 AND COALESCE(b."outstandingAmount", 0) > 0
             ), 0) as "outstandingBalance",
             COALESCE(SUM(CAST(b."platformFeeAmount" AS DECIMAL)) FILTER (
               WHERE b."settledAt" IS NOT NULL
             ), 0) as "platformFees",
             COALESCE(SUM(CAST(b."platformFeeShortfallAmount" AS DECIMAL)) FILTER (
               WHERE b."settledAt" IS NOT NULL
             ), 0) as "feeShortfalls",
             COUNT(*) as "totalBookings",
             COUNT(*) FILTER (WHERE b.status = 'completed') as "completedBookings",
             COUNT(*) FILTER (WHERE b.status = 'cancelled') as "cancelledBookings",
             COUNT(*) FILTER (WHERE b.status = 'pending') as "pendingBookings"
           FROM "Booking" b
           ${kpiWhere}`,
        );
        const cashRows = await this.databaseService.query(
          `SELECT
             COALESCE(SUM(p.amount) FILTER (
               WHERE p.kind = 'gateway_payment' AND p.status = 'completed'
             ), 0) AS "gatewayPayments",
             COALESCE(SUM(p.amount) FILTER (
               WHERE p.kind = 'wallet_payment' AND p.status = 'completed'
             ), 0) AS "walletPayments",
             COALESCE(SUM(p.amount) FILTER (
               WHERE p.kind = 'gateway_refund' AND p.status = 'completed'
             ), 0) AS "gatewayRefunds",
             COALESCE(SUM(p.amount) FILTER (
               WHERE p.kind = 'direct_payment' AND p.status = 'completed'
             ), 0) AS "directPayments",
             COALESCE(SUM(p.amount) FILTER (
               WHERE p.kind = 'direct_refund' AND p.status = 'completed'
             ), 0) AS "directRefunds",
             COALESCE(SUM(p.amount) FILTER (
               WHERE p.kind = 'wallet_payout' AND p.status = 'completed'
             ), 0) AS "walletPayouts",
             COALESCE(SUM(p.amount) FILTER (
               WHERE p.kind = 'wallet_payout_reversal' AND p.status = 'completed'
             ), 0) AS "walletReversals",
             (SELECT COALESCE(SUM(p.amount), 0) FROM "BookingPayment" p
              WHERE p.kind = 'gateway_refund'
                AND (p.status IN ('pending', 'processing', 'failed')
                  OR COALESCE((p.metadata->>'reconciliationRequired')::boolean, FALSE)))
               AS "pendingGatewayRefunds",
             (SELECT COALESCE(SUM("feeDebtBalance"), 0) FROM "Business") AS "feeDebtBalance"
           FROM "BookingPayment" p
           WHERE TRUE ${paymentDateFilter}`,
        );
        const newUserFilter = hasDateFilter
          ? `"createdAt" >= '${dateFrom || '2020-01-01'}'::date AND "createdAt" <= '${dateTo || '2099-12-31'}'::date + interval '1 day'`
          : `"createdAt" >= date_trunc('month', NOW())`;
        const userRows = await this.databaseService.query(
          `SELECT
             COUNT(*) FILTER (WHERE ${newUserFilter}) as "newUsers",
             COUNT(*) FILTER (WHERE role = 'client') as "totalClients",
             COUNT(*) FILTER (WHERE role IN ('business', 'vendor')) as "totalVendors"
           FROM "User"`,
        );
        const businessRows = await this.databaseService.query(
          `SELECT COUNT(*) as count FROM "Business"`,
        );
        const reviewRows = await this.databaseService.query(
          `SELECT COUNT(*) as count, COALESCE(AVG(CAST(rating AS DECIMAL)), 0) as "avgRating" FROM "Review"`,
        );

        const gatewayPayments = parseFloat(cashRows[0]?.gatewayPayments || '0');
        const walletPayments = parseFloat(cashRows[0]?.walletPayments || '0');
        const gatewayRefunds = parseFloat(cashRows[0]?.gatewayRefunds || '0');
        const directPayments = parseFloat(cashRows[0]?.directPayments || '0');
        const directRefunds = parseFloat(cashRows[0]?.directRefunds || '0');
        const totalRevenue =
          gatewayPayments -
          gatewayRefunds +
          walletPayments +
          directPayments -
          directRefunds;
        const grossBookingValue = parseFloat(
          kpiRows[0]?.grossBookingValue || '0',
        );
        const totalRecordedPayment = parseFloat(
          kpiRows[0]?.totalRecordedPayment || '0',
        );
        const platformCollectedCash =
          gatewayPayments - gatewayRefunds + walletPayments;
        const directCollectedCash = directPayments - directRefunds;
        const outstandingBalance = parseFloat(
          kpiRows[0]?.outstandingBalance || '0',
        );
        const platformFees = parseFloat(kpiRows[0]?.platformFees || '0');
        const feeShortfalls = parseFloat(kpiRows[0]?.feeShortfalls || '0');
        const businessWalletPayouts =
          parseFloat(cashRows[0]?.walletPayouts || '0') -
          parseFloat(cashRows[0]?.walletReversals || '0');
        const feeDebtBalance = parseFloat(cashRows[0]?.feeDebtBalance || '0');
        const pendingGatewayRefunds = parseFloat(
          cashRows[0]?.pendingGatewayRefunds || '0',
        );
        const totalBookings = parseInt(kpiRows[0]?.totalBookings || '0');
        const completedBookings = parseInt(
          kpiRows[0]?.completedBookings || '0',
        );
        const cancelledBookings = parseInt(
          kpiRows[0]?.cancelledBookings || '0',
        );
        const pendingBookings = parseInt(kpiRows[0]?.pendingBookings || '0');
        const totalRefunds = gatewayRefunds + directRefunds;
        const newUsers = parseInt(userRows[0]?.newUsers || '0');
        const totalClients = parseInt(userRows[0]?.totalClients || '0');
        const totalVendors = parseInt(userRows[0]?.totalVendors || '0');
        const totalBusinesses = parseInt(businessRows[0]?.count || '0');
        const totalReviews = parseInt(reviewRows[0]?.count || '0');
        const avgRating = parseFloat(reviewRows[0]?.avgRating || '0');
        const avgOrderValue =
          totalBookings > 0 ? grossBookingValue / totalBookings : 0;
        const completionRate =
          totalBookings > 0
            ? Math.round((completedBookings / totalBookings) * 100)
            : 0;
        const cancellationRate =
          totalBookings > 0
            ? Math.round((cancelledBookings / totalBookings) * 100)
            : 0;

        summary = {
          totalRevenue,
          grossBookingValue,
          totalRecordedPayment,
          platformCollectedCash,
          walletPayments,
          directCollectedCash,
          outstandingBalance,
          platformFees,
          feeShortfalls,
          businessWalletPayouts,
          feeDebtBalance,
          pendingGatewayRefunds,
          newUsers,
          totalBookings,
          avgOrderValue,
          totalBusinesses,
          totalVendors,
          totalClients,
          completedBookings,
          cancelledBookings,
          pendingBookings,
          totalRefunds,
          completionRate,
          cancellationRate,
          totalReviews,
          avgRating: Math.round(avgRating * 10) / 10,
        };
      } catch (e) {
        this.logger.warn('Summary KPI query failed:', (e as Error).message);
      }

      return {
        monthlyRevenue: monthlyRevenue.map((r: any) => ({
          month: r.month,
          monthKey: r.monthkey,
          recordedPayments:
            parseFloat(r.recordedpayments || r.recordedPayments || '0') || 0,
          refunds: parseFloat(r.refunds || '0') || 0,
          revenue: parseFloat(r.revenue) || 0,
        })),
        userAcquisition: userAcquisition.map((r: any) => ({
          month: r.month,
          monthKey: r.monthkey,
          clients: parseInt(r.clients) || 0,
          vendors: parseInt(r.vendors) || 0,
        })),
        bookingCategories: bookingCategories.map((r: any) => ({
          name: r.name,
          value: parseInt(r.value) || 0,
        })),
        hourlyBookings: hourlyBookings.map((r: any) => {
          const h = parseInt(r.hour);
          const label =
            h === 0
              ? '12am'
              : h < 12
                ? `${h}am`
                : h === 12
                  ? '12pm'
                  : `${h - 12}pm`;
          return { hour: label, count: parseInt(r.count) || 0 };
        }),
        bookingStatuses: bookingStatuses.map((r: any) => ({
          status: r.status,
          count: parseInt(r.count) || 0,
        })),
        topServices: topServices.map((r: any) => ({
          service: r.service,
          category: r.category,
          bookings: parseInt(r.bookings) || 0,
          revenue: parseFloat(r.revenue) || 0,
        })),
        topBusinesses: topBusinesses.map((r: any) => ({
          business: r.business,
          city: r.city || '—',
          bookings: parseInt(r.bookings) || 0,
          revenue: parseFloat(r.revenue) || 0,
          rating: parseFloat(r.rating) || 0,
        })),
        paymentStatuses: paymentStatuses.map((r: any) => ({
          status: r.status,
          count: parseInt(r.count) || 0,
          amount: parseFloat(r.amount) || 0,
        })),
        weeklyBookings: weeklyBookings.map((r: any) => ({
          week: r.week,
          weekKey: r.weekkey,
          bookings: parseInt(r.bookings) || 0,
          revenue: parseFloat(r.revenue) || 0,
        })),
        summary,
      };
    } catch (error) {
      this.logger.error('Analytics page data error:', (error as Error).message);
      return {
        monthlyRevenue: [],
        userAcquisition: [],
        bookingCategories: [],
        hourlyBookings: [],
        bookingStatuses: [],
        topServices: [],
        topBusinesses: [],
        paymentStatuses: [],
        weeklyBookings: [],
        summary: {
          totalRevenue: 0,
          grossBookingValue: 0,
          totalRecordedPayment: 0,
          platformCollectedCash: 0,
          walletPayments: 0,
          directCollectedCash: 0,
          outstandingBalance: 0,
          platformFees: 0,
          feeShortfalls: 0,
          businessWalletPayouts: 0,
          feeDebtBalance: 0,
          pendingGatewayRefunds: 0,
          newUsers: 0,
          totalBookings: 0,
          avgOrderValue: 0,
          totalBusinesses: 0,
          totalVendors: 0,
          totalClients: 0,
          completedBookings: 0,
          cancelledBookings: 0,
          pendingBookings: 0,
          totalRefunds: 0,
          completionRate: 0,
          cancellationRate: 0,
          totalReviews: 0,
          avgRating: 0,
        },
      };
    }
  }
}
