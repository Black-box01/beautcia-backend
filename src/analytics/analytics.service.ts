import { Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { firstValueFrom } from 'rxjs';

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
}
