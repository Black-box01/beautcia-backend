import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { EmailService } from '../email/email.service';
import { Cron, CronExpression } from '@nestjs/schedule';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly emailService: EmailService
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_9AM)
  async handleAppointmentReminders() {
    this.logger.log('Checking for appointments today...');
    
    try {
      // Get all appointments for today that are confirmed
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      
      const tomorrow = new Date(today);
      tomorrow.setDate(tomorrow.getDate() + 1);
      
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
        [today.toISOString(), tomorrow.toISOString()]
      );
      
      this.logger.log(`Found ${appointments.length} appointments for today`);
      
      // Send reminders to each client and business owner
      for (const appointment of appointments) {
        await this.sendAppointmentReminder(appointment);
      }
    } catch (error) {
      this.logger.error('Failed to send appointment reminders:', error);
    }
  }

  @Cron(CronExpression.EVERY_DAY_AT_6PM)
  async handleAppointmentPreReminders() {
    this.logger.log('Checking for appointments tomorrow...');
    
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
        [tomorrow.toISOString(), dayAfterTomorrow.toISOString()]
      );
      
      this.logger.log(`Found ${appointments.length} appointments for tomorrow`);
      
      // Send pre-reminders to each client and business owner
      for (const appointment of appointments) {
        await this.sendAppointmentPreReminder(appointment);
      }
    } catch (error) {
      this.logger.error('Failed to send appointment pre-reminders:', error);
    }
  }

  private async sendAppointmentReminder(appointment: any) {
    try {
      // Get business owner details
      const owners = await this.databaseService.query(
        'SELECT * FROM "User" WHERE id = $1',
        [appointment.businessOwnerId]
      );

      const bookingDate = new Date(appointment.date);
      const formattedDate = bookingDate.toLocaleDateString();
      const formattedTime = bookingDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      
      const bookingDetails = {
        serviceName: appointment.serviceName,
        date: formattedDate,
        time: formattedTime
      };

      // Send reminder to client
      await this.emailService.sendEmail(
        appointment.clientEmail,
        'Appointment Reminder',
        `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h1>Appointment Reminder</h1>
          <p>Hello ${appointment.clientName},</p>
          <p>This is a reminder for your appointment today:</p>
          <ul>
            <li><strong>Service:</strong> ${bookingDetails.serviceName}</li>
            <li><strong>Date:</strong> ${bookingDetails.date}</li>
            <li><strong>Time:</strong> ${bookingDetails.time}</li>
          </ul>
          <p>We look forward to seeing you!</p>
          <br>
          <p>Best regards,<br>The Beautcia Team</p>
        </div>
        `
      );

      // Send push notification to client if they have a push token
      const client = await this.databaseService.query(
        'SELECT * FROM "User" WHERE id = $1',
        [appointment.clientId]
      );
      
      if (client.length > 0 && client[0].pushToken) {
        await this.sendPushNotification(
          client[0].pushToken,
          'Appointment Reminder',
          `Your appointment for ${bookingDetails.serviceName} is today at ${bookingDetails.time}`
        );
      }

      // Send reminder to business owner
      if (owners.length > 0) {
        const owner = owners[0];
        await this.emailService.sendEmail(
          owner.email,
          'Appointment Reminder',
          `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h1>Appointment Reminder</h1>
            <p>Hello ${owner.name},</p>
            <p>This is a reminder for an appointment scheduled for today:</p>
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
          `
        );

        // Send push notification to business owner if they have a push token
        if (owner.pushToken) {
          await this.sendPushNotification(
            owner.pushToken,
            'Appointment Reminder',
            `You have an appointment for ${bookingDetails.serviceName} today at ${bookingDetails.time} with ${appointment.clientName}`
          );
        }
      }

      this.logger.log(`Sent appointment reminders for booking ${appointment.id}`);
    } catch (error) {
      this.logger.error(`Failed to send appointment reminder for booking ${appointment.id}:`, error);
    }
  }

  private async sendAppointmentPreReminder(appointment: any) {
    try {
      // Get business owner details
      const owners = await this.databaseService.query(
        'SELECT * FROM "User" WHERE id = $1',
        [appointment.businessOwnerId]
      );

      const bookingDate = new Date(appointment.date);
      const formattedDate = bookingDate.toLocaleDateString();
      const formattedTime = bookingDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      
      const bookingDetails = {
        serviceName: appointment.serviceName,
        date: formattedDate,
        time: formattedTime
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
        `
      );

      // Send push notification to client if they have a push token
      const client = await this.databaseService.query(
        'SELECT * FROM "User" WHERE id = $1',
        [appointment.clientId]
      );
      
      if (client.length > 0 && client[0].pushToken) {
        await this.sendPushNotification(
          client[0].pushToken,
          'Appointment Reminder - Tomorrow',
          `Your appointment for ${bookingDetails.serviceName} is tomorrow at ${bookingDetails.time}`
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
          `
        );

        // Send push notification to business owner if they have a push token
        if (owner.pushToken) {
          await this.sendPushNotification(
            owner.pushToken,
            'Appointment Reminder - Tomorrow',
            `You have an appointment for ${bookingDetails.serviceName} tomorrow at ${bookingDetails.time} with ${appointment.clientName}`
          );
        }
      }

      this.logger.log(`Sent appointment pre-reminders for booking ${appointment.id}`);
    } catch (error) {
      this.logger.error(`Failed to send appointment pre-reminder for booking ${appointment.id}:`, error);
    }
  }

  /**
   * Send push notification using Expo
   */
  private async sendPushNotification(pushToken: string, title: string, body: string) {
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

      const result = await response.json() as ExpoPushResponse;
      if (result.errors) {
        this.logger.error('Failed to send push notification:', result.errors);
      } else {
        this.logger.log('Push notification sent successfully');
      }
    } catch (error) {
      this.logger.error('Error sending push notification:', error);
    }
  }
}