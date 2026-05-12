import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { EmailService } from '../email/email.service';
import { Cron, CronExpression } from '@nestjs/schedule';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly emailService: EmailService,
  ) {}

  @Cron(CronExpression.EVERY_HOUR) // Check every hour for appointments in the next 24-48 hours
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
         WHERE b.date >= $1 AND b.date <= $2 AND b.status = 'confirmed'`[
          (in24Hours.toISOString(), in25Hours.toISOString())
        ],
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
  @Cron(CronExpression.EVERY_DAY_AT_6PM)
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
         WHERE b.date >= $1 AND b.date < $2 AND b.status = 'confirmed'`[
          (tomorrow.toISOString(), dayAfterTomorrow.toISOString())
        ],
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

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT) // Check daily for recurring appointments to create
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
        // Check if an appointment already exists for this date to avoid duplicates
        const existingAppointments = await this.databaseService.query(
          `SELECT id FROM "Booking" WHERE "clientId" = $1 AND "serviceId" = $2 AND date = $3`,
          [
            recurringAppointment.clientId,
            recurringAppointment.serviceId,
            nextOccurrence.toISOString(),
          ],
        );

        if (existingAppointments.length === 0) {
          // Create a new appointment instance
          const { v4: uuidv4 } = require('uuid');

          const newAppointment = await this.databaseService.query(
            `INSERT INTO "Booking" (id, date, status, "paymentStatus", notes, "clientId", "serviceId", "businessId", "staffId", "isRecurring", "recurrenceInterval", "recurrenceEndDate", "recurrencePattern", "createdAt", "updatedAt") 
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) 
             RETURNING *`,
            [
              uuidv4(),
              nextOccurrence.toISOString(),
              'confirmed', // Default to confirmed for recurring appointments
              'pending',
              recurringAppointment.notes,
              recurringAppointment.clientId,
              recurringAppointment.serviceId,
              recurringAppointment.businessId,
              recurringAppointment.staffId,
              false, // New instance is not recurring itself
              null,
              null,
              null,
              new Date().toISOString(),
              new Date().toISOString(),
            ],
          );

          this.logger.log(
            `Created new recurring appointment instance for booking ${recurringAppointment.id} on ${nextOccurrence.toISOString()}`,
          );

          // Send notification for the new recurring appointment
          if (newAppointment && newAppointment.length > 0) {
            // Get the full appointment details with client and business information
            const appointmentDetails = await this.databaseService.query(
              `SELECT b.*, 
                      u.email as "clientEmail", u.name as "clientName",
                      s.name as "serviceName",
                      bus.name as "businessName", bus."ownerId" as "businessOwnerId"
               FROM "Booking" b
               JOIN "User" u ON b."clientId" = u.id
               JOIN "Service" s ON b."serviceId" = s.id
               JOIN "Business" bus ON b."businessId" = bus.id
               WHERE b.id = $1`,
              [newAppointment[0].id],
            );

            if (appointmentDetails && appointmentDetails.length > 0) {
              await this.sendAppointmentReminder(
                appointmentDetails[0],
                'today',
              );
            }
          }
        }
      }
    } catch (error) {
      this.logger.error(
        `Failed to process recurring appointment ${recurringAppointment.id}:`,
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
   * Send push notification using Expo
   */
  private async sendPushNotification(
    pushToken: string,
    title: string,
    body: string,
  ) {
    try {
      const response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          to: pushToken,
          title,
          body,
          sound: 'default',
          badge: 1,
        }),
      });

      // Define interface for Expo push notification response
      interface ExpoPushResponse {
        data?: Array<{ status: string; id?: string; message?: string }>;
        errors?: Array<{ code: string; message: string }>;
      }

      const result = (await response.json()) as ExpoPushResponse;
      if (result.errors) {
        this.logger.error('Failed to send push notification:', result.errors);
      } else {
        this.logger.log('Push notification sent successfully');
      }
    } catch (error) {
      this.logger.error('Error sending push notification:', error);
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
  ) {
    try {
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

      // Send the push notification
      await this.sendPushNotification(pushToken, title, body);
      
      this.logger.log(`Push notification sent to user ${userId}`);
    } catch (error) {
      this.logger.error(`Error sending push notification to user ${userId}:`, error);
      throw error;
    }
  }
}
