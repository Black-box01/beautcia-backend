import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { EmailService } from '../email/email.service';

// Lazy-loaded Expo SDK (ESM-only module — cannot use static import in CommonJS)
let _Expo: any = null;
let _expoInstance: any = null;
let _warnedNoAccessToken = false;

// TypeScript compiles `await import()` down to `require()` in CommonJS output,
// which crashes on older Node serverless runtimes (Vercel) with
// "require() of ES Module expo-server-sdk ... not supported". `new Function`
// hides the import() from tsc so a TRUE dynamic ESM import survives compilation
// on any Node >= 12.17, regardless of the deployed runtime version.
const trueDynamicImport = new Function('specifier', 'return import(specifier)') as (
  specifier: string,
) => Promise<any>;

async function getExpo() {
  if (!_Expo) {
    // The literal require() keeps expo-server-sdk visible to Vercel's
    // file tracer (invisible dynamic imports get omitted from the lambda
    // bundle: "Cannot find package 'expo-server-sdk'"). On runtimes that
    // support require(esm) it resolves directly; on older ones it throws
    // ERR_REQUIRE_ESM and we fall back to a true runtime import().
    let mod: any;
    try {
      mod = require('expo-server-sdk');
    } catch {
      mod = await trueDynamicImport('expo-server-sdk');
    }
    _Expo = mod.Expo;
    // accessToken is undefined-safe: Expo client works without it (unauthenticated
    // rate limits), but a token raises send quotas and is required for large
    // broadcasts. Set EXPO_ACCESS_TOKEN in .env / Vercel project env.
    _expoInstance = new _Expo({ accessToken: process.env.EXPO_ACCESS_TOKEN });
  }
  return { Expo: _Expo, expo: _expoInstance };
}

function warnIfNoExpoAccessToken(logger: Logger) {
  if (!process.env.EXPO_ACCESS_TOKEN && !_warnedNoAccessToken) {
    _warnedNoAccessToken = true;
    logger.warn(
      'EXPO_ACCESS_TOKEN is not set — push sends use unauthenticated rate limits. ' +
      'Generate one at expo.ai → Account → Tokens (or run: eas config --get EXPO_ACCESS_TOKEN).',
    );
  }
}

/** Result of a single push dispatch attempt through Expo. */
export interface PushDeliveryOutcome {
  status: 'ok' | 'failed';
  error?: string;
  errorCode?: string;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  // Plan B: In-memory queue for fallback polling (last 15 minutes)
  private notificationQueue: Map<string, Array<{ title: string; body: string; createdAt: number }>> = new Map();

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly emailService: EmailService,
  ) {
    // Clean up old entries every 5 minutes
    setInterval(() => this.cleanupQueue(), 5 * 60 * 1000);
  }

  private cleanupQueue() {
    const fifteenMinutesAgo = Date.now() - 15 * 60 * 1000;
    for (const [userId, notifications] of this.notificationQueue.entries()) {
      const recent = notifications.filter(n => n.createdAt > fifteenMinutesAgo);
      if (recent.length === 0) {
        this.notificationQueue.delete(userId);
      } else {
        this.notificationQueue.set(userId, recent);
      }
    }
  }

  /**
   * Queue a notification for Plan B fallback polling
   */
  private queueNotification(userId: string, title: string, body: string) {
    const existing = this.notificationQueue.get(userId) || [];
    existing.push({ title, body, createdAt: Date.now() });
    // Keep max 20 notifications per user
    if (existing.length > 20) existing.splice(0, existing.length - 20);
    this.notificationQueue.set(userId, existing);
  }

  /**
   * Get pending notifications for a user (Plan B fallback)
   * Returns and clears pending notifications
   */
  async getPendingForUser(userId: string): Promise<Array<{ title: string; body: string; createdAt: number }>> {
    const pending = this.notificationQueue.get(userId) || [];
    this.notificationQueue.delete(userId);
    return pending;
  }

  async handleAppointmentReminders() {
    this.logger.log('Checking for appointments in the next 24-48 hours...');

    try {
      // Get current time and calculate time ranges
      const now = new Date();

      // Check for appointments in the next 24-48 hours (48 hours before)
      const in48Hours = new Date(now.getTime() + 48 * 60 * 60 * 1000);
      const in49Hours = new Date(now.getTime() + 49 * 60 * 60 * 1000);

      // Check for appointments in the next 24 hours (24 hours before)
      const in24Hours = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      const in25Hours = new Date(now.getTime() + 25 * 60 * 60 * 1000);

      // Query for appointments that need 48-hour reminders
      const appointments48Hours = await this.databaseService.query(
        `SELECT b.*, 
                u.email as "clientEmail", u.name as "clientName",
                s.name as "serviceName",
                bus.name as "businessName", bus."ownerId" as "businessOwnerId"
         FROM "Booking" b
         JOIN "User" u ON b."clientId" = u.id
         JOIN "Service" s ON b."serviceId" = s.id
         JOIN "Business" bus ON b."businessId" = bus.id
         WHERE b.date >= $1 AND b.date <= $2 AND b.status = 'confirmed'`,
        [in48Hours.toISOString(), in49Hours.toISOString()],
      );

      // Query for appointments that need 24-hour reminders
      const appointments24Hours = await this.databaseService.query(
        `SELECT b.*, 
                u.email as "clientEmail", u.name as "clientName",
                s.name as "serviceName",
                bus.name as "businessName", bus."ownerId" as "businessOwnerId"
         FROM "Booking" b
         JOIN "User" u ON b."clientId" = u.id
         JOIN "Service" s ON b."serviceId" = s.id
         JOIN "Business" bus ON b."businessId" = bus.id
         WHERE b.date >= $1 AND b.date <= $2 AND b.status = 'confirmed'`,
        [in24Hours.toISOString(), in25Hours.toISOString()],
      );

      this.logger.log(
        `Found ${appointments48Hours.length} appointments for 48-hour reminder`,
      );
      this.logger.log(
        `Found ${appointments24Hours.length} appointments for 24-hour reminder`,
      );

      // Send 48-hour reminders
      for (const appointment of appointments48Hours) {
        await this.sendAppointmentReminder(appointment, '48-hour');
      }

      // Send 24-hour reminders
      for (const appointment of appointments24Hours) {
        await this.sendAppointmentReminder(appointment, '24-hour');
      }
    } catch (error) {
      this.logger.error('Failed to send appointment reminders:', error);
    }
  }

  // Old method kept for compatibility, but now handled by the main method
  async handleAppointmentPreReminders() {
    this.logger.log(
      'Checking for appointments tomorrow (compatibility method)...',
    );

    try {
      // Get all appointments for tomorrow that are confirmed
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      tomorrow.setHours(0, 0, 0, 0);

      const dayAfterTomorrow = new Date(tomorrow);
      dayAfterTomorrow.setDate(dayAfterTomorrow.getDate() + 1);

      const appointments = await this.databaseService.query(
        `SELECT b.*, 
                u.email as "clientEmail", u.name as "clientName",
                s.name as "serviceName",
                bus.name as "businessName", bus."ownerId" as "businessOwnerId"
         FROM "Booking" b
         JOIN "User" u ON b."clientId" = u.id
         JOIN "Service" s ON b."serviceId" = s.id
         JOIN "Business" bus ON b."businessId" = bus.id
         WHERE b.date >= $1 AND b.date < $2 AND b.status = 'confirmed'`,
        [tomorrow.toISOString(), dayAfterTomorrow.toISOString()],
      );

      this.logger.log(`Found ${appointments.length} appointments for tomorrow`);

      // Send pre-reminders to each client and business owner
      for (const appointment of appointments) {
        await this.sendAppointmentReminder(appointment, '24-hour');
      }
    } catch (error) {
      this.logger.error('Failed to send appointment pre-reminders:', error);
    }
  }

  private async sendAppointmentReminder(
    appointment: any,
    reminderType: '48-hour' | '24-hour' | 'today' = 'today',
  ) {
    try {
      // Get business owner details
      const owners = await this.databaseService.query(
        'SELECT * FROM "User" WHERE id = $1',
        [appointment.businessOwnerId],
      );

      const bookingDate = new Date(appointment.date);
      const formattedDate = bookingDate.toLocaleDateString();
      const formattedTime = bookingDate.toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });

      const bookingDetails = {
        serviceName: appointment.serviceName,
        date: formattedDate,
        time: formattedTime,
      };

      // Determine subject and message based on reminder type
      let subject = 'Appointment Reminder';
      let messageIntro = 'This is a reminder for your appointment';
      let pushNotificationMessage = `Your appointment for ${bookingDetails.serviceName}`;

      if (reminderType === '48-hour') {
        subject = 'Appointment Reminder - 48 Hours';
        messageIntro = 'This is a reminder for your appointment in 48 hours';
        pushNotificationMessage = `Your appointment for ${bookingDetails.serviceName} is in 48 hours at ${bookingDetails.time}`;
      } else if (reminderType === '24-hour') {
        subject = 'Appointment Reminder - 24 Hours';
        messageIntro = 'This is a reminder for your appointment in 24 hours';
        pushNotificationMessage = `Your appointment for ${bookingDetails.serviceName} is in 24 hours at ${bookingDetails.time}`;
      } else if (reminderType === 'today') {
        subject = 'Appointment Reminder - Today';
        messageIntro = 'This is a reminder for your appointment today';
        pushNotificationMessage = `Your appointment for ${bookingDetails.serviceName} is today at ${bookingDetails.time}`;
      }

      // Send reminder to client
      await this.emailService.sendEmail(
        appointment.clientEmail,
        subject,
        `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h1>${subject}</h1>
          <p>Hello ${appointment.clientName},</p>
          <p>${messageIntro}:</p>
          <ul>
            <li><strong>Service:</strong> ${bookingDetails.serviceName}</li>
            <li><strong>Date:</strong> ${bookingDetails.date}</li>
            <li><strong>Time:</strong> ${bookingDetails.time}</li>
          </ul>
          <p>We look forward to seeing you!</p>
          <br>
          <p>Best regards,<br>The Beautcia Team</p>
        </div>
        `,
      );

      // Send push notification to client if they have a push token
      const client = await this.databaseService.query(
        'SELECT * FROM "User" WHERE id = $1',
        [appointment.clientId],
      );

      if (client.length > 0 && client[0].pushToken) {
        await this.sendPushNotification(
          client[0].pushToken,
          subject,
          pushNotificationMessage,
        );
      }

      // Send reminder to business owner
      if (owners.length > 0) {
        const owner = owners[0];

        let businessSubject = 'Appointment Reminder';
        let businessMessageIntro =
          'This is a reminder for an appointment scheduled';
        let businessPushNotificationMessage = `You have an appointment for ${bookingDetails.serviceName}`;

        if (reminderType === '48-hour') {
          businessSubject = 'Appointment Reminder - 48 Hours';
          businessMessageIntro =
            'This is a reminder for an appointment scheduled in 48 hours';
          businessPushNotificationMessage = `You have an appointment for ${bookingDetails.serviceName} in 48 hours at ${bookingDetails.time} with ${appointment.clientName}`;
        } else if (reminderType === '24-hour') {
          businessSubject = 'Appointment Reminder - 24 Hours';
          businessMessageIntro =
            'This is a reminder for an appointment scheduled in 24 hours';
          businessPushNotificationMessage = `You have an appointment for ${bookingDetails.serviceName} in 24 hours at ${bookingDetails.time} with ${appointment.clientName}`;
        } else if (reminderType === 'today') {
          businessSubject = 'Appointment Reminder - Today';
          businessMessageIntro =
            'This is a reminder for an appointment scheduled today';
          businessPushNotificationMessage = `You have an appointment for ${bookingDetails.serviceName} today at ${bookingDetails.time} with ${appointment.clientName}`;
        }

        await this.emailService.sendEmail(
          owner.email,
          businessSubject,
          `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h1>${businessSubject}</h1>
            <p>Hello ${owner.name},</p>
            <p>${businessMessageIntro}:</p>
            <ul>
              <li><strong>Service:</strong> ${bookingDetails.serviceName}</li>
              <li><strong>Client:</strong> ${appointment.clientName}</li>
              <li><strong>Date:</strong> ${bookingDetails.date}</li>
              <li><strong>Time:</strong> ${bookingDetails.time}</li>
            </ul>
            <p>Please ensure everything is prepared for the appointment.</p>
            <br>
            <p>Best regards,<br>The Beautcia Team</p>
          </div>
          `,
        );

        // Send push notification to business owner if they have a push token
        if (owner.pushToken) {
          await this.sendPushNotification(
            owner.pushToken,
            businessSubject,
            businessPushNotificationMessage,
          );
        }
      }

      this.logger.log(
        `Sent ${reminderType} appointment reminders for booking ${appointment.id}`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to send ${reminderType} appointment reminder for booking ${appointment.id}:`,
        error,
      );
    }
  }

  private async sendAppointmentPreReminder(appointment: any) {
    try {
      // Get business owner details
      const owners = await this.databaseService.query(
        'SELECT * FROM "User" WHERE id = $1',
        [appointment.businessOwnerId],
      );

      const bookingDate = new Date(appointment.date);
      const formattedDate = bookingDate.toLocaleDateString();
      const formattedTime = bookingDate.toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });

      const bookingDetails = {
        serviceName: appointment.serviceName,
        date: formattedDate,
        time: formattedTime,
      };

      // Send pre-reminder to client
      await this.emailService.sendEmail(
        appointment.clientEmail,
        'Appointment Reminder - Tomorrow',
        `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h1>Appointment Reminder</h1>
          <p>Hello ${appointment.clientName},</p>
          <p>This is a reminder for your appointment tomorrow:</p>
          <ul>
            <li><strong>Service:</strong> ${bookingDetails.serviceName}</li>
            <li><strong>Date:</strong> ${bookingDetails.date}</li>
            <li><strong>Time:</strong> ${bookingDetails.time}</li>
          </ul>
          <p>We look forward to seeing you!</p>
          <br>
          <p>Best regards,<br>The Beautcia Team</p>
        </div>
        `,
      );

      // Send push notification to client if they have a push token
      const client = await this.databaseService.query(
        'SELECT * FROM "User" WHERE id = $1',
        [appointment.clientId],
      );

      if (client.length > 0 && client[0].pushToken) {
        await this.sendPushNotification(
          client[0].pushToken,
          'Appointment Reminder - Tomorrow',
          `Your appointment for ${bookingDetails.serviceName} is tomorrow at ${bookingDetails.time}`,
        );
      }

      // Send pre-reminder to business owner
      if (owners.length > 0) {
        const owner = owners[0];
        await this.emailService.sendEmail(
          owner.email,
          'Appointment Reminder - Tomorrow',
          `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h1>Appointment Reminder</h1>
            <p>Hello ${owner.name},</p>
            <p>This is a reminder for an appointment scheduled for tomorrow:</p>
            <ul>
              <li><strong>Service:</strong> ${bookingDetails.serviceName}</li>
              <li><strong>Client:</strong> ${appointment.clientName}</li>
              <li><strong>Date:</strong> ${bookingDetails.date}</li>
              <li><strong>Time:</strong> ${bookingDetails.time}</li>
            </ul>
            <p>Please ensure everything is prepared for the appointment.</p>
            <br>
            <p>Best regards,<br>The Beautcia Team</p>
          </div>
          `,
        );

        // Send push notification to business owner if they have a push token
        if (owner.pushToken) {
          await this.sendPushNotification(
            owner.pushToken,
            'Appointment Reminder - Tomorrow',
            `You have an appointment for ${bookingDetails.serviceName} tomorrow at ${bookingDetails.time} with ${appointment.clientName}`,
          );
        }
      }

      this.logger.log(
        `Sent appointment pre-reminders for booking ${appointment.id}`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to send appointment pre-reminder for booking ${appointment.id}:`,
        error,
      );
    }
  }

  /**
   * Handle recurring appointments - create payment requests for upcoming occurrences
   * Runs daily at midnight
   */
  async handleRecurringAppointments() {
    this.logger.log('Checking for recurring appointments to create...');

    try {
      // Get all recurring appointments that are still active
      const recurringAppointments = await this.databaseService.query(
        `SELECT b.*
         FROM "Booking" b
         WHERE b."isRecurring" = true
           AND (b."recurrenceEndDate" IS NULL OR b."recurrenceEndDate" > NOW())`,
        [],
      );

      this.logger.log(
        `Found ${recurringAppointments.length} recurring appointments`,
      );

      for (const recurringAppointment of recurringAppointments) {
        await this.processRecurringAppointment(recurringAppointment);
      }
    } catch (error) {
      this.logger.error('Failed to process recurring appointments:', error);
    }
  }

  private async processRecurringAppointment(recurringAppointment: any) {
    try {
      // Calculate next occurrence based on recurrence pattern
      const lastOccurrence = new Date(recurringAppointment.date);
      const nextOccurrence = this.calculateNextOccurrence(
        lastOccurrence,
        recurringAppointment.recurrenceInterval,
        recurringAppointment.recurrencePattern,
      );

      // Check if the next occurrence should be created
      if (
        nextOccurrence &&
        (!recurringAppointment.recurrenceEndDate ||
          nextOccurrence <= new Date(recurringAppointment.recurrenceEndDate))
      ) {
        // Check if a request already exists for this date to avoid duplicates
        const existingRequests = await this.databaseService.query(
          `SELECT id FROM "RecurringAppointmentRequest" 
           WHERE "originalBookingId" = $1 AND "scheduledDate" = $2`,
          [
            recurringAppointment.id,
            nextOccurrence.toISOString(),
          ],
        );

        if (existingRequests.length === 0) {
          // Create a PENDING request instead of booking
          const { v4: uuidv4 } = require('uuid');
          const requestId = uuidv4();

          await this.databaseService.query(
            `INSERT INTO "RecurringAppointmentRequest" 
             (id, "originalBookingId", "clientId", "businessId", "serviceId", "staffId", 
              "scheduledDate", "servicePrice", status, "createdAt", "updatedAt")
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending', $9, $10)`,
            [
              requestId,
              recurringAppointment.id,
              recurringAppointment.clientId,
              recurringAppointment.businessId,
              recurringAppointment.serviceId,
              recurringAppointment.staffId,
              nextOccurrence.toISOString(),
              recurringAppointment.servicePrice,
              new Date().toISOString(),
              new Date().toISOString(),
            ],
          );

          this.logger.log(
            `Created recurring payment request ${requestId} for booking ${recurringAppointment.id} on ${nextOccurrence.toISOString()}`,
          );

          // Send payment notification to client
          await this.sendRecurringPaymentNotification(
            recurringAppointment,
            nextOccurrence,
            requestId,
          );
        }
      }
    } catch (error) {
      this.logger.error(
        `Failed to process recurring appointment ${recurringAppointment.id}:`,
        error,
      );
    }
  }

  private async sendRecurringPaymentNotification(
    appointment: any,
    nextOccurrence: Date,
    requestId: string,
  ) {
    try {
      const formattedDate = nextOccurrence.toLocaleDateString();
      const formattedTime = nextOccurrence.toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });

      // Get client details
      const client = await this.databaseService.query(
        'SELECT * FROM "User" WHERE id = $1',
        [appointment.clientId],
      );

      if (client.length === 0) return;

      // Get service and business names
      const service = await this.databaseService.query(
        'SELECT name FROM "Service" WHERE id = $1',
        [appointment.serviceId],
      );

      const business = await this.databaseService.query(
        'SELECT name FROM "Business" WHERE id = $1',
        [appointment.businessId],
      );

      const serviceName = service.length > 0 ? service[0].name : 'Service';
      const businessName = business.length > 0 ? business[0].name : 'Business';

      // Send email
      await this.emailService.sendEmail(
        client[0].email,
        'Your Recurring Appointment Needs Payment',
        `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Recurring Appointment Payment Required</h2>
          <p>Hello ${client[0].name},</p>
          <p>Your recurring appointment is coming up:</p>
          <ul>
            <li><strong>Service:</strong> ${serviceName}</li>
            <li><strong>Business:</strong> ${businessName}</li>
            <li><strong>Date:</strong> ${formattedDate}</li>
            <li><strong>Time:</strong> ${formattedTime}</li>
            <li><strong>Amount:</strong> ₦${appointment.servicePrice}</li>
          </ul>
          <p>Please approve and make payment to confirm this appointment.</p>
          <p>You can also skip this occurrence or cancel the entire recurring series.</p>
          <br>
          <p>Best regards,<br>The Beautcia Team</p>
        </div>
        `,
      );

      // Send push notification
      if (client[0].pushToken) {
        await this.sendPushNotification(
          client[0].pushToken,
          'Recurring Appointment Payment Required',
          `Your recurring ${serviceName} appointment on ${formattedDate} needs payment. Tap to approve & pay.`,
        );
      }

      this.logger.log(
        `Sent recurring payment notification for request ${requestId}`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to send recurring payment notification:`,
        error,
      );
    }
  }

  private calculateNextOccurrence(
    lastDate: Date,
    interval: string,
    pattern?: string,
  ): Date | null {
    const nextDate = new Date(lastDate);

    switch (interval) {
      case 'daily':
        nextDate.setDate(nextDate.getDate() + 1);
        break;
      case 'weekly':
        nextDate.setDate(nextDate.getDate() + 7);
        break;
      case 'monthly':
        nextDate.setMonth(nextDate.getMonth() + 1);
        break;
      case 'custom':
        // For custom patterns like every 2-3 days, parse the pattern
        if (pattern) {
          // Simple parsing for patterns like "every 2 days", "every 3 days"
          const match = pattern.match(/every\s+(\d+)\s+days?/i);
          if (match) {
            const days = parseInt(match[1]);
            nextDate.setDate(nextDate.getDate() + days);
          } else {
            // Default to 2 days if pattern doesn't match
            nextDate.setDate(nextDate.getDate() + 2);
          }
        } else {
          // Default to 2 days
          nextDate.setDate(nextDate.getDate() + 2);
        }
        break;
      default:
        // Default to weekly if interval is not recognized
        nextDate.setDate(nextDate.getDate() + 7);
        break;
    }

    return nextDate;
  }

  /**
   * Send push notification using Expo.
   * Returns the real delivery outcome instead of swallowing ticket errors,
   * so callers (e.g. the admin broadcast endpoint) can report truthfully.
   */
  private async sendPushNotification(
    pushToken: string,
    title: string,
    body: string,
  ): Promise<PushDeliveryOutcome> {
    try {
      warnIfNoExpoAccessToken(this.logger);
      const { Expo, expo } = await getExpo();

      // Validate token before sending
      if (!Expo.isExpoPushToken(pushToken)) {
        this.logger.warn(`Invalid Expo push token: ${pushToken}`);
        return { status: 'failed', error: 'Invalid Expo push token', errorCode: 'InvalidToken' };
      }

      // Send via Expo SDK (ticket-level errors are returned synchronously —
      // e.g. Android InvalidCredentials when the EAS project has no FCM key)
      // iOS-specific options: priority 'default' ensures immediate delivery,
      // _displayInForeground shows notification when app is in foreground
      const chunks = expo.chunkPushNotifications([
        {
          to: pushToken,
          title,
          body,
          sound: 'default' as const,
          badge: 1,
          priority: 'default' as const,
          _displayInForeground: true,
        },
      ]);

      // Collect all ticket IDs for receipt checking
      const allTicketIds: string[] = [];
      let failedOutcome: PushDeliveryOutcome | null = null;

      for (const chunk of chunks) {
        try {
          const tickets = await expo.sendPushNotificationsAsync(chunk);

          // Check each ticket for immediate errors and collect IDs
          for (const ticket of tickets) {
            if (ticket.id) {
              allTicketIds.push(ticket.id);
            }
            if (ticket.status === 'error') {
              this.logger.error(`Push ticket error: ${ticket.message}`);
              failedOutcome = {
                status: 'failed',
                error: ticket.message,
                errorCode: ticket.details?.error,
              };
              // Clear stale token when device is no longer registered
              if (ticket.details?.error === 'DeviceNotRegistered') {
                await this.databaseService.query(
                  'UPDATE "User" SET "pushToken" = NULL WHERE "pushToken" = $1',
                  [pushToken],
                );
                this.logger.log('Cleared stale push token for DeviceNotRegistered');
              }
            }
          }
        } catch (chunkError) {
          this.logger.error('Error sending push chunk:', chunkError);
          failedOutcome = {
            status: 'failed',
            error: chunkError?.message || 'Failed to send push chunk',
            errorCode: 'ChunkError',
          };
        }
      }

      // Schedule receipt check (fire-and-forget) to detect APNs/FCM delivery errors
      // Receipts take ~30s to be available; this reveals if APNs rejected the notification.
      // NOTE: on serverless (Vercel) the function may be frozen before this timer fires —
      // ticket-level errors above are synchronous and already cover credential failures.
      if (allTicketIds.length > 0) {
        setTimeout(() => this.checkPushReceipts(allTicketIds, pushToken), 30000);
      }

      if (failedOutcome) {
        return failedOutcome;
      }

      this.logger.log(`Push notification sent successfully (${allTicketIds.length} ticket(s))`);
      return { status: 'ok' };
    } catch (error) {
      this.logger.error('Error sending push notification:', error);
      return {
        status: 'failed',
        error: error?.message || 'Unexpected error sending push notification',
        errorCode: 'SendException',
      };
    }
  }

  /**
   * Check push delivery receipts to detect APNs/FCM delivery errors.
   * Called 30s after sending to allow receipts to become available.
   */
  private async checkPushReceipts(ticketIds: string[], originalToken: string) {
    try {
      const { expo } = await getExpo();
      // expo-server-sdk v7: the method is getPushNotificationReceiptsAsync and
      // returns an object keyed by receipt id (NOT an array) — requires an ids array.
      const receiptsById = await expo.getPushNotificationReceiptsAsync(ticketIds);

      for (const receipt of Object.values(receiptsById as any[])) {
        if (receipt.status === 'error') {
          this.logger.error(
            `Push receipt error for ticket ${receipt.id}: ${receipt.message}`,
          );
          // Common APNs errors: MissingCredentials, DeviceNotRegistered, BadDeviceToken
          // FCM errors: InvalidCredentials (missing FCM server key / google-services.json)
          if (receipt.details?.error === 'DeviceNotRegistered' || receipt.details?.error === 'BadDeviceToken') {
            await this.databaseService.query(
              'UPDATE "User" SET "pushToken" = NULL WHERE "pushToken" = $1',
              [originalToken],
            );
            this.logger.log(`Cleared stale push token for ${receipt.details.error}`);
          }
          if (receipt.details?.error === 'MissingCredentials') {
            this.logger.error(
              'APNs/FCM credentials not configured! iOS push requires an APNs key (.p8) uploaded to Expo. ' +
              'Run: eas credentials --platform ios (or expo push:ios:upload)',
            );
          }
          if (receipt.details?.error === 'InvalidCredentials') {
            this.logger.error(
              'FCM credentials not configured for Android push! The EAS project needs ' +
              'android.googleServicesFile (google-services.json) and a rebuilt app.',
            );
          }
        }
      }
    } catch (error) {
      this.logger.error('Error checking push receipts:', error);
    }
  }

  /**
   * Get all users with push tokens
   */
  async getAllUsersWithPushTokens() {
    try {
      const result = await this.databaseService.query(
        `SELECT id, name, email, role, "pushToken" 
         FROM "User" 
         WHERE "pushToken" IS NOT NULL AND "pushToken" != ''`,
      );
      return result;
    } catch (error) {
      this.logger.error('Error getting users with push tokens:', error);
      return [];
    }
  }

  /**
   * Get users with push tokens by role
   */
  async getUsersWithPushTokensByRole(role: string) {
    try {
      const result = await this.databaseService.query(
        `SELECT id, name, email, role, "pushToken" 
         FROM "User" 
         WHERE "pushToken" IS NOT NULL AND "pushToken" != '' AND role = $1`,
        [role],
      );
      return result;
    } catch (error) {
      this.logger.error('Error getting users with push tokens by role:', error);
      return [];
    }
  }

  /**
   * Send push notification to a specific user by ID
   */
  async sendPushNotificationToUser(
    userId: string,
    title: string,
    body: string,
  ): Promise<PushDeliveryOutcome> {
    // Get user's push token
    const userResult = await this.databaseService.query(
      `SELECT "pushToken" FROM "User" WHERE id = $1`,
      [userId],
    );

    if (!userResult || userResult.length === 0) {
      throw new Error(`User ${userId} not found`);
    }

    const pushToken = userResult[0].pushToken;
    if (!pushToken) {
      throw new Error(`User ${userId} has no push token registered`);
    }

    // Queue for Plan B fallback polling
    this.queueNotification(userId, title, body);

    // Send the push notification — return the real delivery outcome so callers
    // can distinguish "accepted by Expo" from actual dispatch failures
    const outcome = await this.sendPushNotification(pushToken, title, body);

    if (outcome.status === 'ok') {
      this.logger.log(`Push notification sent to user ${userId}`);
    } else {
      this.logger.error(
        `Push notification FAILED for user ${userId}: [${outcome.errorCode}] ${outcome.error}`,
      );
    }
    return outcome;
  }

  /**
   * Send push notification by token directly (public wrapper for use by other services)
   */
  async sendPushNotificationByToken(pushToken: string, title: string, body: string) {
    await this.sendPushNotification(pushToken, title, body);
  }

  /**
   * Process appointment lifecycle - auto-completion and no-show detection
   */
  async processAppointmentLifecycle() {
    this.logger.log('Processing appointment lifecycle...');

    try {
      // 1. Auto-complete finished appointments
      await this.autoCompleteFinishedAppointments();
      
      // 2. Handle unstarted appointments (no-shows)
      await this.handleUnstartedAppointments();
    } catch (error) {
      this.logger.error('Failed to process appointment lifecycle:', error);
    }
  }

  /**
   * Auto-complete appointments that have finished
   */
  private async autoCompleteFinishedAppointments() {
    // Find in-progress appointments that should be completed
    const appointments = await this.databaseService.query(`
      SELECT b.*, 
             s.duration as service_duration
      FROM "Booking" b
      JOIN "Service" s ON b."serviceId" = s.id
      WHERE b.status = 'in-progress'
        AND b."appointmentStartedAt" IS NOT NULL
        AND b."appointmentStartedAt" + (COALESCE(s.duration, 60) || ' minutes')::interval < NOW()
        AND b."autoCompletionChecked" = false
        AND b."paymentStatus" = 'paid'
    `);

    this.logger.log(`Found ${appointments.length} appointments to auto-complete`);

    for (const appointment of appointments) {
      // Check for disputes
      const hasDispute = await this.checkForDisputes(appointment.id);
      
      if (!hasDispute) {
        // Mark as completed
        await this.databaseService.query(`
          UPDATE "Booking" 
          SET status = 'completed',
              "actualEndTime" = NOW(),
              "autoCompletionChecked" = true,
              "updatedAt" = NOW()
          WHERE id = $1
        `, [appointment.id]);

        // Process vendor payment
        await this.processVendorPayment(appointment);

        // Send notifications
        try {
          await this.sendPushNotificationToUser(
            appointment.clientId,
            'Appointment Completed',
            'Your appointment has been completed. Thank you for using our service!'
          );

          // Get business owner's userId for push notification
          const ownerResult = await this.databaseService.query(
            'SELECT "ownerId" FROM "Business" WHERE id = $1',
            [appointment.businessId],
          );
          const businessOwnerId = ownerResult[0]?.ownerId;
          if (businessOwnerId) {
            await this.sendPushNotificationToUser(
              businessOwnerId,
              'Payment Processed',
              `Payment for completed appointment has been processed to your account.`
            );
          }

          this.logger.log(`Auto-completed appointment ${appointment.id}`);
        } catch (error) {
          this.logger.error(`Failed to send completion notifications for ${appointment.id}:`, error);
        }
      }
    }
  }

  /**
   * Handle appointments that never started (no-shows)
   */
  private async handleUnstartedAppointments() {
    // Find confirmed appointments where time has passed but code not entered
    const unstartedAppointments = await this.databaseService.query(`
      SELECT * FROM "Booking"
      WHERE status = 'confirmed'
        AND "codeVerifiedAt" IS NULL
        AND date < NOW() - interval '30 minutes'
        AND date > NOW() - interval '24 hours'
    `);

    this.logger.log(`Found ${unstartedAppointments.length} unstarted appointments`);

    for (const appointment of unstartedAppointments) {
      try {
        // Check if appointment was rescheduled
        const wasRescheduled = appointment.isRescheduled || appointment.rescheduleCount > 0;
        
        if (wasRescheduled) {
          // Rescheduled appointment that didn't happen - cancel and refund
          await this.processRescheduledAppointmentCancellation(appointment);
        } else {
          // Regular no-show - send notifications and mark as no-show
          await this.sendPushNotificationToUser(
            appointment.clientId,
            'Appointment Not Started',
            `Your appointment was scheduled but hasn't started. Please contact your service provider or reschedule.`
          );

          // Get business owner's userId for push notification
          const noShowOwnerResult = await this.databaseService.query(
            'SELECT "ownerId" FROM "Business" WHERE id = $1',
            [appointment.businessId],
          );
          const noShowBusinessOwnerId = noShowOwnerResult[0]?.ownerId;
          if (noShowBusinessOwnerId) {
            await this.sendPushNotificationToUser(
              noShowBusinessOwnerId,
              'Missed Appointment',
              `You have an unstarted appointment. Please enter the appointment code or contact the client to reschedule.`
            );
          }

          // Update status to no-show
          await this.databaseService.query(`
            UPDATE "Booking"
            SET status = 'no-show',
                "updatedAt" = NOW()
            WHERE id = $1
          `, [appointment.id]);

          this.logger.log(`Marked appointment ${appointment.id} as no-show`);
        }
      } catch (error) {
        this.logger.error(`Failed to handle unstarted appointment ${appointment.id}:`, error);
      }
    }
  }

  /**
   * Check if there are any disputes/reports for a booking
   */
  private async checkForDisputes(bookingId: string): Promise<boolean> {
    const reports = await this.databaseService.query(
      'SELECT COUNT(*) FROM "Report" WHERE "bookingId" = $1',
      [bookingId]
    );
    return parseInt(reports[0]?.count || '0') > 0;
  }

  /**
   * Process vendor payment when appointment is completed
   */
  private async processVendorPayment(appointment: any) {
    // Get service price
    const services = await this.databaseService.query(
      'SELECT price FROM "Service" WHERE id = $1',
      [appointment.serviceId]
    );

    if (services.length === 0) {
      this.logger.warn(`Service not found for appointment ${appointment.id}`);
      return;
    }

    const servicePrice = services[0].price;
    const completedCountResult = await this.databaseService.query(
      `SELECT COUNT(*) as count FROM "Booking" 
       WHERE "businessId" = $1 AND status IN ('completed', 'paid') 
       AND "paymentStatus" = 'paid_to_business'`,
      [appointment.businessId],
    );
    const completedCount = parseInt(completedCountResult[0]?.count || '0', 10);
    const isFreeBooking = completedCount < 3;
    const platformFee = isFreeBooking ? 0 : servicePrice * 0.10;
    const vendorAmount = servicePrice - platformFee;

    // Add to vendor balance
    await this.databaseService.query(
      `UPDATE "Business" 
       SET balance = balance + $1 
       WHERE id = $2`,
      [vendorAmount, appointment.businessId]
    );

    // Record transaction
    await this.databaseService.query(
      `INSERT INTO "Transaction" (id, "userId", type, amount, status, description, "createdAt")
       VALUES (gen_random_uuid(), $1, 'appointment_payment', $2, 'completed', 'Payment for completed appointment', NOW())`,
      [appointment.businessId, vendorAmount]
    );

    this.logger.log(`Processed payment of ${vendorAmount} for business ${appointment.businessId}`);
  }

  /**
   * Process cancellation and refund for rescheduled appointments that didn't happen
   */
  private async processRescheduledAppointmentCancellation(appointment: any) {
    this.logger.log(`Processing cancellation for rescheduled appointment ${appointment.id}`);

    // Get service price
    const services = await this.databaseService.query(
      'SELECT price FROM "Service" WHERE id = $1',
      [appointment.serviceId]
    );

    if (services.length === 0) {
      this.logger.warn(`Service not found for appointment ${appointment.id}`);
      return;
    }

    const servicePrice = services[0].price;

    // Check if payment was made (not pending)
    if (appointment.paymentStatus === 'paid' || appointment.paymentStatus === 'paid_to_business') {
      // Refund full amount to client's wallet
      await this.databaseService.query(
        `UPDATE "User" 
         SET balance = balance + $1 
         WHERE id = $2`,
        [servicePrice, appointment.clientId]
      );

      // Record refund transaction
      await this.databaseService.query(
        `INSERT INTO "Transaction" (id, "userId", type, amount, status, description, "createdAt")
         VALUES (gen_random_uuid(), $1, 'refund', $2, 'completed', 'Refund for rescheduled appointment that was not honored', NOW())`,
        [appointment.clientId, servicePrice]
      );

      this.logger.log(`Refunded ${servicePrice} to client ${appointment.clientId} for appointment ${appointment.id}`);
    }

    // Update booking status to cancelled
    await this.databaseService.query(`
      UPDATE "Booking"
      SET status = 'cancelled',
          "cancellationReason" = 'Rescheduled appointment not honored - automatic cancellation',
          "autoRefundProcessed" = true,
          "autoRefundAmount" = $1,
          "updatedAt" = NOW()
      WHERE id = $2
    `, [servicePrice, appointment.id]);

    // Send notifications
    try {
      await this.sendPushNotificationToUser(
        appointment.clientId,
        'Appointment Cancelled & Refunded',
        `Your rescheduled appointment was not honored. It has been cancelled and ₦${servicePrice} has been refunded to your wallet.`
      );

      // Get business owner's userId for push notification
      const cancelOwnerResult = await this.databaseService.query(
        'SELECT "ownerId" FROM "Business" WHERE id = $1',
        [appointment.businessId],
      );
      const cancelBusinessOwnerId = cancelOwnerResult[0]?.ownerId;
      if (cancelBusinessOwnerId) {
        await this.sendPushNotificationToUser(
          cancelBusinessOwnerId,
          'Appointment Cancelled',
          `The rescheduled appointment has been cancelled due to no-show. Full refund has been processed to the client.`
        );
      }

      this.logger.log(`Cancellation notifications sent for appointment ${appointment.id}`);
    } catch (error) {
      this.logger.error(`Failed to send cancellation notifications for ${appointment.id}:`, error);
    }
  }

  /**
   * Get all users (for email notifications)
   */
  async getAllUsers() {
    try {
      const result = await this.databaseService.query(
        `SELECT id, name, email, role, "isEmailVerified" 
         FROM "User" 
         WHERE "isEmailVerified" = true`,
      );
      return result;
    } catch (error) {
      this.logger.error('Error getting all users:', error);
      return [];
    }
  }

  /**
   * Get users by role (for email notifications)
   */
  async getUsersByRole(role: string) {
    try {
      const result = await this.databaseService.query(
        `SELECT id, name, email, role, "isEmailVerified" 
         FROM "User" 
         WHERE role = $1 AND "isEmailVerified" = true`,
        [role],
      );
      return result;
    } catch (error) {
      this.logger.error('Error getting users by role:', error);
      return [];
    }
  }

  /**
   * Send email to a specific user
   */
  async sendEmailToUser(
    userId: string,
    subject: string,
    body: string,
  ) {
    try {
      // Get user's email
      const userResult = await this.databaseService.query(
        `SELECT email, name FROM "User" WHERE id = $1`,
        [userId],
      );

      if (!userResult || userResult.length === 0) {
        throw new Error(`User ${userId} not found`);
      }

      const user = userResult[0];

      // Use fetch to call Resend API directly
      const resendApiKey = process.env.RESEND_API_KEY;
      const emailFrom = process.env.EMAIL_FROM || 'onboarding@resend.dev';

      if (!resendApiKey) {
        throw new Error('RESEND_API_KEY not configured');
      }

      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: emailFrom,
          to: user.email,
          subject: subject,
          html: body,
        }),
      });

      if (!response.ok) {
        const errorData: any = await response.json();
        throw new Error(errorData.message || 'Failed to send email');
      }

      this.logger.log(`Email sent to ${user.email} (${userId})`);
    } catch (error) {
      this.logger.error(`Failed to send email to user ${userId}:`, error);
      throw error;
    }
  }

  /**
   * Persist an admin notification record (push/email) to the NotificationLog
   * table for the History tab.
   * NOTE: the "targetScope" column name is quoted camelCase and must match
   * migrations/20260913000001_add_notification_log.sql exactly — an unquoted
   * definition created a lowercase `targetscope` drift that silently broke
   * every write. Keep this INSERT in sync with the live schema.
   */
  async logNotification(params: {
    recipientId?: string;
    recipientName?: string;
    recipientEmail?: string;
    type: 'push' | 'email';
    title?: string;
    body?: string;
    targetScope?: string;
    targetRole?: string;
    sentById?: string;
    sentByName?: string;
    sentByEmail?: string;
    status?: string;
    errorMessage?: string;
  }) {
    try {
      await this.databaseService.query(
        `INSERT INTO "NotificationLog"
         (id, "recipientId", "recipientName", "recipientEmail", type, title, body,
          "targetScope", "targetRole", "sentById", "sentByName", "sentByEmail",
          status, "errorMessage", "createdAt")
         VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW())`,
        [
          params.recipientId || null,
          params.recipientName || null,
          params.recipientEmail || null,
          params.type,
          params.title || null,
          params.body || null,
          params.targetScope || null,
          params.targetRole || null,
          params.sentById || null,
          params.sentByName || null,
          params.sentByEmail || null,
          params.status || 'success',
          params.errorMessage || null,
        ],
      );
    } catch (error) {
      // Non-fatal for the send itself, but NEVER silent: a swallowed failure
      // here hides the entire admin notification history
      this.logger.error(
        `NOTIFICATION LOG WRITE FAILED (${params.type}/${params.status || 'success'} to ${params.recipientEmail || params.recipientId || '?'}): ${error?.message || error}`,
      );
    }
  }

  /**
   * Get notification history for admin dashboard.
   * Excludes the development account (onyevide@gmail.com).
   */
  async getNotificationHistory(params: {
    page?: number;
    limit?: number;
    type?: string;
    search?: string;
  }) {
    try {
      const page = Math.max(1, params.page || 1);
      const limit = Math.min(100, Math.max(1, params.limit || 20));
      const offset = (page - 1) * limit;

      let whereClause = `WHERE nl."recipientEmail" != 'onyevide@gmail.com'`;
      const queryParams: any[] = [];
      let paramIndex = 1;

      if (params.type && params.type !== 'all') {
        queryParams.push(params.type);
        whereClause += ` AND nl.type = $${paramIndex++}`;
      }

      if (params.search) {
        queryParams.push(`%${params.search}%`);
        whereClause += ` AND (nl."recipientName" ILIKE $${paramIndex} OR nl."recipientEmail" ILIKE $${paramIndex} OR nl.title ILIKE $${paramIndex})`;
        paramIndex++;
      }

      // Get total count
      const countResult = await this.databaseService.query(
        `SELECT COUNT(*) as total FROM "NotificationLog" nl ${whereClause}`,
        queryParams,
      );
      const total = parseInt(countResult[0]?.total || '0');

      // Get paginated results
      queryParams.push(limit, offset);
      const logs = await this.databaseService.query(
        `SELECT nl.id, nl."recipientId", nl."recipientName", nl."recipientEmail",
                nl.type, nl.title, nl.body, nl."targetScope", nl."targetRole",
                nl."sentById", nl."sentByName", nl."sentByEmail",
                nl.status, nl."errorMessage", nl."createdAt"
         FROM "NotificationLog" nl
         ${whereClause}
         ORDER BY nl."createdAt" DESC
         LIMIT $${paramIndex++} OFFSET $${paramIndex}`,
        queryParams,
      );

      return { logs, total, page, limit };
    } catch (error) {
      this.logger.error('Failed to get notification history:', error);
      return { logs: [], total: 0, page: 1, limit: 20 };
    }
  }

  /**
   * Get summary stats for notification history
   */
  async getNotificationStats() {
    try {
      const result = await this.databaseService.query(
        `SELECT
           COUNT(*) FILTER (WHERE type = 'push') as "totalPush",
           COUNT(*) FILTER (WHERE type = 'email') as "totalEmail",
           COUNT(*) FILTER (WHERE type = 'push' AND status = 'success') as "pushSuccess",
           COUNT(*) FILTER (WHERE type = 'email' AND status = 'success') as "emailSuccess",
           COUNT(*) as "totalAll"
         FROM "NotificationLog"
         WHERE "recipientEmail" != 'onyevide@gmail.com'`,
      );
      return result[0] || {};
    } catch (error) {
      this.logger.error('Failed to get notification stats:', error);
      return {};
    }
  }
}
