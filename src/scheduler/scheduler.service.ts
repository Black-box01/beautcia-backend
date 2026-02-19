import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DatabaseService } from '../database/database.service';
import { EmailService } from '../email/email.service';

@Injectable()
export class SchedulerService {
  private readonly logger = new Logger(SchedulerService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly emailService: EmailService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async handleAppointmentStart() {
    this.logger.debug('Checking for starting appointments...');

    // Find confirmed bookings that have started but notification not sent
    // Look back 1 hour to ensure we don't miss any, but don't process ancient ones
    const bookings = await this.databaseService.query(`
      SELECT b.*, 
             s.name as "serviceName", s.duration, 
             u.email as "clientEmail", u.name as "clientName",
             bus.email as "businessEmail", bus.name as "businessName",
             bus.id as "businessId"
      FROM "Booking" b
      JOIN "Service" s ON b."serviceId" = s.id
      JOIN "User" u ON b."clientId" = u.id
      JOIN "Business" bus ON b."businessId" = bus.id
      WHERE b.status = 'confirmed' 
        AND b."startNotificationSent" = false
        AND b.date <= NOW()
        AND b.date > NOW() - INTERVAL '1 hour'
    `);

    for (const booking of bookings) {
      try {
        const durationMinutes = booking.duration || 60; // Default 60 mins if not set
        const startTime = new Date(booking.date);
        const endTime = new Date(startTime.getTime() + durationMinutes * 60000);

        const endTimeString = endTime.toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
        });

        // Send Email to Client
        await this.emailService.sendEmail(
          booking.clientEmail,
          'Your Appointment has Started',
          `
            <h1>Appointment Started</h1>
            <p>Hello ${booking.clientName},</p>
            <p>Your appointment for <strong>${booking.serviceName}</strong> at <strong>${booking.businessName}</strong> has started.</p>
            <p>Estimated completion time: <strong>${endTimeString}</strong> (${durationMinutes} mins).</p>
            <p>Enjoy your service!</p>
          `,
        );

        // Send Email to Business (if email exists)
        if (booking.businessEmail) {
          await this.emailService.sendEmail(
            booking.businessEmail,
            'Appointment Started',
            `
              <h1>Appointment Started</h1>
              <p>The appointment for <strong>${booking.serviceName}</strong> with <strong>${booking.clientName}</strong> has started.</p>
              <p>Estimated completion time: <strong>${endTimeString}</strong> (${durationMinutes} mins).</p>
            `,
          );
        }

        // Mark as sent
        await this.databaseService.query(
          'UPDATE "Booking" SET "startNotificationSent" = true WHERE id = $1',
          [booking.id],
        );

        this.logger.log(`Sent start notification for booking ${booking.id}`);
      } catch (error) {
        this.logger.error(
          `Failed to process start notification for booking ${booking.id}`,
          error,
        );
      }
    }
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async handleAppointmentEnd() {
    this.logger.debug('Checking for ending appointments...');

    // Find bookings where duration has passed
    // Logic: date + duration < NOW
    // We select bookings that haven't had end notification sent yet
    const bookings = await this.databaseService.query(`
      SELECT b.*, 
             s.name as "serviceName", s.duration, 
             u.email as "clientEmail", u.name as "clientName"
      FROM "Booking" b
      JOIN "Service" s ON b."serviceId" = s.id
      JOIN "User" u ON b."clientId" = u.id
      WHERE b.status = 'confirmed' 
        AND b."startNotificationSent" = true
        AND b."endNotificationSent" = false
        AND (b.date + (COALESCE(s.duration, 60) || ' minutes')::interval) <= NOW()
    `);

    for (const booking of bookings) {
      try {
        // Send Feedback Email to Client
        await this.emailService.sendEmail(
          booking.clientEmail,
          'How was your service?',
          `
            <h1>Service Completed</h1>
            <p>Hello ${booking.clientName},</p>
            <p>Your appointment for <strong>${booking.serviceName}</strong> should be completed by now.</p>
            <p>How did it go? If you have any issues, please report them through the application.</p>
            <p>If everything went well, please leave a review!</p>
          `,
        );

        // Mark as sent
        await this.databaseService.query(
          'UPDATE "Booking" SET "endNotificationSent" = true WHERE id = $1',
          [booking.id],
        );

        this.logger.log(`Sent end notification for booking ${booking.id}`);
      } catch (error) {
        this.logger.error(
          `Failed to process end notification for booking ${booking.id}`,
          error,
        );
      }
    }
  }
}
