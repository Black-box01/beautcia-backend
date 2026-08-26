import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { EmailService } from '../email/email.service';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class SchedulerService {
  private readonly logger = new Logger(SchedulerService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly emailService: EmailService,
    private readonly notificationService: NotificationsService,
  ) {}

  async handleAppointmentStart() {
    this.logger.debug('Checking for starting appointments...');

    // Find confirmed bookings that have started but notification not sent
    // Look back 1 hour to ensure we don't miss any, but don't process ancient ones
    const bookings = await this.databaseService.query(`
      SELECT b.*, 
             s.name as "serviceName", s.duration, 
             u.email as "clientEmail", u.name as "clientName",
             u."pushToken" as "clientPushToken",
             bus.email as "businessEmail", bus.name as "businessName",
             bus.id as "businessId", bus."ownerId" as "businessOwnerId"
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

        // Send push notification to client
        if (booking.clientPushToken) {
          await this.notificationService.sendPushNotificationByToken(
            booking.clientPushToken,
            'Appointment Started',
            `Your appointment for ${booking.serviceName} at ${booking.businessName} has started. Estimated completion: ${endTimeString}.`,
          );
        }

        // Send push notification to business owner
        const ownerPushResult = await this.databaseService.query(
          'SELECT "pushToken" FROM "User" WHERE id = $1',
          [booking.businessOwnerId],
        );
        if (ownerPushResult[0]?.pushToken) {
          await this.notificationService.sendPushNotificationByToken(
            ownerPushResult[0].pushToken,
            'Appointment Started',
            `Your appointment for ${booking.serviceName} with ${booking.clientName} has started. Estimated completion: ${endTimeString}.`,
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

  async handleAppointmentEnd() {
    this.logger.debug('Checking for ending appointments...');

    // Find bookings where duration has passed
    // Logic: date + duration < NOW
    // We select bookings that haven't had end notification sent yet
    const bookings = await this.databaseService.query(`
      SELECT b.*, 
             s.name as "serviceName", s.duration, 
             u.email as "clientEmail", u.name as "clientName",
             u."pushToken" as "clientPushToken"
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

        // Send push notification to client
        if (booking.clientPushToken) {
          await this.notificationService.sendPushNotificationByToken(
            booking.clientPushToken,
            'Service Completed',
            `Your appointment for ${booking.serviceName} should be completed. How was it? Leave a review!`,
          );
        }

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

  /**
   * Auto-cancel pending appointments that have expired (appointment time has passed without vendor acceptance)
   * Runs every 5 minutes to check for expired pending appointments
   */
  async handleExpiredPendingAppointments() {
    this.logger.debug('Checking for expired pending appointments...');

    try {
      // Find pending bookings where the appointment date/time has passed
      // These are appointments that were never accepted by the vendor
      const expiredBookings = await this.databaseService.query(`
        SELECT b.*, 
               s.name as "serviceName", s.price as "servicePrice",
               s."homeServicePrice", s."onSitePrice",
               u.email as "clientEmail", u.name as "clientName", u."pushToken",
               bus.name as "businessName", bus.email as "businessEmail",
               bus."ownerId" as "businessOwnerId"
        FROM "Booking" b
        JOIN "Service" s ON b."serviceId" = s.id
        JOIN "User" u ON b."clientId" = u.id
        JOIN "Business" bus ON b."businessId" = bus.id
        WHERE b.status = 'pending'
          AND b.date <= NOW()
          AND b.date < NOW() - INTERVAL '30 minutes'
      `);

      if (expiredBookings.length === 0) {
        return;
      }

      this.logger.log(`Found ${expiredBookings.length} expired pending appointments to cancel`);

      for (const booking of expiredBookings) {
        try {
          // Calculate service price based on location preference
          let servicePrice = booking.servicePrice;
          if (booking.notes && booking.notes.includes('home service') && booking.homeServicePrice) {
            servicePrice = booking.homeServicePrice;
          } else if (booking.notes && booking.notes.includes('on-site service') && booking.onSitePrice) {
            servicePrice = booking.onSitePrice;
          } else if (booking.notes && booking.notes.includes('home') && booking.homeServicePrice) {
            servicePrice = booking.homeServicePrice;
          }

          let refundAmount = 0;

          // Process refund if payment was made
          if (booking.paymentStatus === 'paid' || booking.paymentStatus === 'paid_to_business') {
            refundAmount = servicePrice;

            // Refund client's wallet with full amount
            try {
              await this.databaseService.query(
                'UPDATE "User" SET "balance" = "balance" + $1 WHERE id = $2',
                [refundAmount, booking.clientId],
              );

              this.logger.log(
                `Refunded ${refundAmount} to client ${booking.clientId} for expired booking ${booking.id}`,
              );
            } catch (balanceError) {
              console.error('Error refunding user balance for expired booking:', {
                bookingId: booking.id,
                message: balanceError.message,
                code: balanceError.code,
              });
            }
          }

          // Update booking status to 'expired' (different from cancelled/declined)
          await this.databaseService.query(
            `UPDATE "Booking" 
             SET status = 'expired', 
                 "updatedAt" = NOW(),
                 "cancellationReason" = 'Auto-cancelled: Vendor did not accept before appointment time'
             WHERE id = $1`,
            [booking.id],
          );

          // Insert into DeclinedAppointment table for tracking
          await this.databaseService.query(
            `INSERT INTO "DeclinedAppointment" 
             ("bookingId", "businessId", "clientId", "reason", "refundAmount")
             VALUES ($1, $2, $3, $4, $5)`,
            [
              booking.id,
              booking.businessId,
              booking.clientId,
              'Auto-cancelled: Vendor did not accept before appointment time',
              refundAmount,
            ],
          );

          // Send email notification to client
          const bookingDate = new Date(booking.date);
          const formattedDate = bookingDate.toLocaleDateString();
          const formattedTime = bookingDate.toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          });

          await this.emailService.sendEmail(
            booking.clientEmail,
            refundAmount > 0 
              ? 'Appointment Auto-Cancelled - Full Refund Processed' 
              : 'Appointment Auto-Cancelled',
            `
              <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                <h1 style="color: #B8956A;">Appointment Auto-Cancelled</h1>
                <p>Hello ${booking.clientName},</p>
                <p>Your appointment has been automatically cancelled because the vendor did not accept it before the scheduled time.</p>
                <div style="background-color: #f9f9f9; padding: 15px; border-radius: 8px; margin: 20px 0;">
                  <h3 style="margin-top: 0;">Appointment Details:</h3>
                  <ul style="list-style: none; padding: 0;">
                    <li><strong>Service:</strong> ${booking.serviceName}</li>
                    <li><strong>Business:</strong> ${booking.businessName}</li>
                    <li><strong>Scheduled Date:</strong> ${formattedDate}</li>
                    <li><strong>Scheduled Time:</strong> ${formattedTime}</li>
                    <li><strong>Reason:</strong> Vendor did not accept before appointment time</li>
                  </ul>
                </div>
                ${refundAmount > 0 ? `
                  <div style="background-color: #e8f5e9; padding: 15px; border-radius: 8px; border-left: 4px solid #4caf50;">
                    <h3 style="margin-top: 0; color: #2e7d32;">💰 Refund Processed</h3>
                    <p style="margin: 5px 0;"><strong>Refund Amount:</strong> ₦${refundAmount.toFixed(2)}</p>
                    <p style="margin: 5px 0;">The full amount has been refunded to your wallet balance.</p>
                  </div>
                ` : ''}
                <p style="margin-top: 20px;">We apologize for the inconvenience. You can book another appointment with this or a different vendor.</p>
                <br>
                <p>Best regards,<br>The Beautcia Team</p>
              </div>
            `,
          );

          // Send push notification to client
          if (booking.pushToken) {
            await this.notificationService.sendPushNotificationByToken(
              booking.pushToken,
              'Appointment Auto-Cancelled',
              `Your ${booking.serviceName} appointment was auto-cancelled. ${refundAmount > 0 ? `₦${refundAmount.toFixed(2)} has been refunded to your wallet.` : ''}`,
            );
          }

          // Send notification to business owner
          if (booking.businessEmail) {
            await this.emailService.sendEmail(
              booking.businessEmail,
              'Appointment Expired - Not Accepted',
              `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                  <h1 style="color: #ff6b6b;">Appointment Expired</h1>
                  <p>An appointment was automatically cancelled because it was not accepted before the scheduled time.</p>
                  <ul>
                    <li><strong>Service:</strong> ${booking.serviceName}</li>
                    <li><strong>Client:</strong> ${booking.clientName}</li>
                    <li><strong>Scheduled Time:</strong> ${formattedDate} at ${formattedTime}</li>
                    <li><strong>Status:</strong> Auto-cancelled with full refund to client</li>
                  </ul>
                  <p>Please respond to booking requests promptly to avoid cancellations.</p>
                </div>
              `,
            );
          }

          this.logger.log(
            `Auto-cancelled expired booking ${booking.id} with refund of ${refundAmount}`,
          );
        } catch (error) {
          this.logger.error(
            `Failed to process expired booking ${booking.id}`,
            error,
          );
        }
      }
    } catch (error) {
      this.logger.error('Error in handleExpiredPendingAppointments', error);
    }
  }

  /**
   * Auto-process payments for completed appointments after 30-minute dispute window
   * Runs every 10 minutes to check for completed appointments ready for payment
   */
  async handleAutoPaymentProcessing() {
    this.logger.debug('Checking for completed appointments ready for auto-payment...');

    try {
      // Find completed bookings where:
      // 1. Status is 'completed'
      // 2. Payment status is NOT 'paid_to_business' (not yet paid to business)
      // 3. Appointment time + 30 minutes has passed (dispute window expired)
      // 4. No pending reports
      const completedBookings = await this.databaseService.query(`
        SELECT b.*, 
               s.name as "serviceName", s.price as "servicePrice",
               s."homeServicePrice", s."onSitePrice",
               u.email as "clientEmail", u.name as "clientName",
               bus.name as "businessName", bus.email as "businessEmail",
               bus."ownerId" as "businessOwnerId", bus."balance" as "businessBalance"
        FROM "Booking" b
        JOIN "Service" s ON b."serviceId" = s.id
        JOIN "User" u ON b."clientId" = u.id
        JOIN "Business" bus ON b."businessId" = bus.id
        WHERE b.status = 'completed'
          AND b."paymentStatus" IN ('held_in_escrow', 'pending')
          AND (b.date + INTERVAL '30 minutes') <= NOW()
          AND NOT EXISTS (
            SELECT 1 FROM "Report" r 
            WHERE r."bookingId" = b.id 
            AND r.status = 'pending'
          )
      `);

      if (completedBookings.length === 0) {
        return;
      }

      this.logger.log(`Found ${completedBookings.length} completed appointments ready for auto-payment`);

      for (const booking of completedBookings) {
        try {
          // Calculate service price based on location preference
          let servicePrice = booking.servicePrice;
          const notes = booking.notes?.toLowerCase() || '';
          
          if (
            (notes.includes('home service') || notes.includes('location preference: home')) &&
            booking.homeServicePrice
          ) {
            servicePrice = booking.homeServicePrice;
          } else if (
            (notes.includes('on-site service') || notes.includes('office service') || 
             notes.includes('location preference: office') || notes.includes('location preference: onsite')) &&
            booking.onSitePrice
          ) {
            servicePrice = booking.onSitePrice;
          }

          const completedCountResult = await this.databaseService.query(
            `SELECT COUNT(*) as count FROM "Booking" 
             WHERE "businessId" = $1 AND status IN ('completed', 'paid') 
             AND "paymentStatus" = 'paid_to_business'`,
            [booking.businessId],
          );
          const completedCount = parseInt(completedCountResult[0]?.count || '0', 10);
          const isFreeBooking = completedCount < 3;
          const businessPayment = isFreeBooking ? servicePrice : servicePrice * 0.9;
          const commission = isFreeBooking ? 0 : servicePrice * 0.1;

          // Credit business wallet
          await this.databaseService.query(
            'UPDATE "Business" SET "balance" = "balance" + $1 WHERE id = $2',
            [businessPayment, booking.businessId],
          );

          // Update booking payment status
          await this.databaseService.query(
            `UPDATE "Booking" 
             SET status = 'paid', 
                 "paymentStatus" = 'paid_to_business',
                 "updatedAt" = NOW()
             WHERE id = $1`,
            [booking.id],
          );

          // Record transaction
          const { v4: uuidv4 } = require('uuid');
          const transactionId = uuidv4();
          
          await this.databaseService.query(
            `INSERT INTO "Transaction" 
             (id, "userId", type, amount, status, description, "createdAt")
             VALUES ($1, $2, 'appointment_payment', $3, 'completed', 
                     'Auto-payment for completed appointment (30-min dispute window expired)', NOW())`,
            [transactionId, booking.businessId, businessPayment],
          );

          // Send email notification to business
          const bookingDate = new Date(booking.date);
          const formattedDate = bookingDate.toLocaleDateString();
          const formattedTime = bookingDate.toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          });

          await this.emailService.sendEmail(
            booking.businessEmail,
            'Payment Automatically Processed',
            `
              <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                <h1 style="color: #4caf50;">Payment Received</h1>
                <p>Hello ${booking.businessName},</p>
                <p>A payment has been automatically processed for a completed appointment. The 30-minute dispute window has expired with no reports filed.</p>
                <div style="background-color: #f9f9f9; padding: 15px; border-radius: 8px; margin: 20px 0;">
                  <h3 style="margin-top: 0;">Appointment Details:</h3>
                  <ul style="list-style: none; padding: 0;">
                    <li><strong>Service:</strong> ${booking.serviceName}</li>
                    <li><strong>Client:</strong> ${booking.clientName}</li>
                    <li><strong>Date:</strong> ${formattedDate}</li>
                    <li><strong>Time:</strong> ${formattedTime}</li>
                  </ul>
                </div>
                <div style="background-color: #e8f5e9; padding: 15px; border-radius: 8px; border-left: 4px solid #4caf50;">
                  <h3 style="margin-top: 0; color: #2e7d32;">💰 Payment Summary:</h3>
                  <p style="margin: 5px 0;"><strong>Service Price:</strong> ₦${servicePrice.toFixed(2)}</p>
                  <p style="margin: 5px 0;"><strong>Your Payment (90%):</strong> ₦${businessPayment.toFixed(2)}</p>
                  <p style="margin: 5px 0;"><strong>Platform Fee (10%):</strong> ₦${commission.toFixed(2)}</p>
                  <p style="margin: 10px 0 5px 0;"><strong>Amount Added to Wallet:</strong> ₦${businessPayment.toFixed(2)}</p>
                </div>
                <p style="margin-top: 20px;">The payment has been added to your wallet balance and is available for withdrawal.</p>
                <br>
                <p>Best regards,<br>The Beautcia Team</p>
              </div>
            `,
          );

          // Send email notification to client
          await this.emailService.sendEmail(
            booking.clientEmail,
            'Payment Processed for Your Appointment',
            `
              <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                <h1 style="color: #B8956A;">Payment Completed</h1>
                <p>Hello ${booking.clientName},</p>
                <p>The payment for your completed appointment has been processed automatically.</p>
                <div style="background-color: #f9f9f9; padding: 15px; border-radius: 8px; margin: 20px 0;">
                  <h3 style="margin-top: 0;">Appointment Details:</h3>
                  <ul style="list-style: none; padding: 0;">
                    <li><strong>Service:</strong> ${booking.serviceName}</li>
                    <li><strong>Business:</strong> ${booking.businessName}</li>
                    <li><strong>Date:</strong> ${formattedDate}</li>
                    <li><strong>Time:</strong> ${formattedTime}</li>
                    <li><strong>Amount Paid:</strong> ₦${servicePrice.toFixed(2)}</li>
                  </ul>
                </div>
                <p>Thank you for using Beautcia! We hope you enjoyed the service.</p>
                <br>
                <p>Best regards,<br>The Beautcia Team</p>
              </div>
            `,
          );

          // Send push notification to business owner
          const businessOwners = await this.databaseService.query(
            'SELECT "pushToken" FROM "User" WHERE id = $1',
            [booking.businessOwnerId],
          );

          if (businessOwners.length > 0 && businessOwners[0].pushToken) {
            await this.notificationService.sendPushNotificationByToken(
              businessOwners[0].pushToken,
              '💰 Payment Received',
              `₦${businessPayment.toFixed(2)} has been added to your wallet for ${booking.serviceName}`,
            );
          }

          this.logger.log(
            `Auto-processed payment for booking ${booking.id}: ₦${businessPayment} to business`,
          );
        } catch (error) {
          this.logger.error(
            `Failed to auto-process payment for booking ${booking.id}`,
            error,
          );
        }
      }
    } catch (error) {
      this.logger.error('Error in handleAutoPaymentProcessing', error);
    }
  }

  /**
   * Process refunds for cancelled/declined appointments
   * Runs every 5 minutes to check for appointments that need refunds
   */
  async handleCancellationRefunds() {
    this.logger.debug('Checking for cancelled/declined appointments needing refunds...');

    try {
      // Find cancelled/declined bookings where:
      // 1. Status is 'cancelled' or 'rejected' (declined)
      // 2. Payment status is 'held_in_escrow' (paid with wallet)
      // 3. Has not been refunded yet (refundProcessed = false or null)
      const cancelledBookings = await this.databaseService.query(`
        SELECT b.*, 
               s.name as "serviceName", s.price as "servicePrice",
               s."homeServicePrice", s."onSitePrice",
               u.email as "clientEmail", u.name as "clientName", u."pushToken"
        FROM "Booking" b
        JOIN "Service" s ON b."serviceId" = s.id
        JOIN "User" u ON b."clientId" = u.id
        WHERE b.status IN ('cancelled', 'rejected')
          AND b."paymentStatus" = 'held_in_escrow'
          AND (b."refundProcessed" IS NULL OR b."refundProcessed" = false)
      `);

      if (cancelledBookings.length === 0) {
        return;
      }

      this.logger.log(`Found ${cancelledBookings.length} cancelled/declined appointments needing refunds`);

      for (const booking of cancelledBookings) {
        try {
          // Calculate service price based on location preference
          let servicePrice = booking.servicePrice;
          const notes = booking.notes?.toLowerCase() || '';
          
          if (
            (notes.includes('home service') || notes.includes('location preference: home')) &&
            booking.homeServicePrice
          ) {
            servicePrice = booking.homeServicePrice;
          } else if (
            (notes.includes('on-site service') || notes.includes('office service') || 
             notes.includes('location preference: office') || notes.includes('location preference: onsite')) &&
            booking.onSitePrice
          ) {
            servicePrice = booking.onSitePrice;
          }

          // Calculate refund amount (90% - 10% cancellation fee)
          const cancellationFee = servicePrice * 0.1;
          const refundAmount = servicePrice - cancellationFee;

          // Refund client wallet (90%)
          await this.databaseService.query(
            'UPDATE "User" SET "balance" = "balance" + $1 WHERE id = $2',
            [refundAmount, booking.clientId],
          );

          // Mark refund as processed
          await this.databaseService.query(
            `UPDATE "Booking" 
             SET "refundProcessed" = true, 
                 "refundAmount" = $1,
                 "cancellationFee" = $2,
                 "updatedAt" = NOW()
             WHERE id = $3`,
            [refundAmount, cancellationFee, booking.id],
          );

          // Record transaction
          const { v4: uuidv4 } = require('uuid');
          const transactionId = uuidv4();
          
          await this.databaseService.query(
            `INSERT INTO "Transaction" 
             (id, "userId", type, amount, status, description, "createdAt")
             VALUES ($1, $2, 'cancellation_refund', $3, 'completed', 
                     'Refund for cancelled appointment (90% after 10% fee)', NOW())`,
            [transactionId, booking.clientId, refundAmount],
          );

          // Send email notification to client
          const bookingDate = new Date(booking.date);
          const formattedDate = bookingDate.toLocaleDateString();
          const formattedTime = bookingDate.toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          });

          await this.emailService.sendEmail(
            booking.clientEmail,
            'Refund Processed for Cancelled Appointment',
            `
              <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                <h1 style="color: #8B5E3C;">Refund Processed</h1>
                <p>Hello ${booking.clientName},</p>
                <p>Your refund for the cancelled appointment has been processed.</p>
                <div style="background-color: #f9f9f9; padding: 15px; border-radius: 8px; margin: 20px 0;">
                  <h3 style="margin-top: 0;">Appointment Details:</h3>
                  <ul style="list-style: none; padding: 0;">
                    <li><strong>Service:</strong> ${booking.serviceName}</li>
                    <li><strong>Date:</strong> ${formattedDate}</li>
                    <li><strong>Time:</strong> ${formattedTime}</li>
                    <li><strong>Status:</strong> ${booking.status === 'rejected' ? 'Declined by Business' : 'Cancelled'}</li>
                  </ul>
                </div>
                <div style="background-color: #FFF7FA; padding: 15px; border-radius: 8px; border-left: 4px solid #8B5E3C;">
                  <h3 style="margin-top: 0; color: #8B5E3C;">💰 Refund Summary:</h3>
                  <p style="margin: 5px 0;"><strong>Original Amount:</strong> ₦${servicePrice.toFixed(2)}</p>
                  <p style="margin: 5px 0;"><strong>Cancellation Fee (10%):</strong> -₦${cancellationFee.toFixed(2)}</p>
                  <p style="margin: 10px 0 5px 0; font-size: 18px; font-weight: bold; color: #8B5E3C;"><strong>Refund Amount:</strong> ₦${refundAmount.toFixed(2)}</p>
                </div>
                <p style="margin-top: 20px;">The refund has been added back to your wallet balance.</p>
                <br>
                <p>Best regards,<br>The Beautcia Team</p>
              </div>
            `,
          );

          // Send push notification
          if (booking.pushToken) {
            await this.notificationService.sendPushNotificationByToken(
              booking.pushToken,
              '💰 Refund Processed',
              `₦${refundAmount.toFixed(2)} has been refunded to your wallet for cancelled ${booking.serviceName}`,
            );
          }

          this.logger.log(
            `Processed refund for cancelled booking ${booking.id}: ₦${refundAmount} to client`,
          );
        } catch (error) {
          this.logger.error(
            `Failed to process refund for cancelled booking ${booking.id}`,
            error,
          );
        }
      }
    } catch (error) {
      this.logger.error('Error in handleCancellationRefunds', error);
    }
  }

  /**
   * Send email notifications for rescheduled appointments
   * Runs every 5 minutes to check for pending reschedule proposals
   */
  async handleRescheduleNotifications() {
    this.logger.debug('Checking for reschedule notifications to send...');

    try {
      // Find bookings with pending reschedule proposals that haven't been notified
      const rescheduleBookings = await this.databaseService.query(`
        SELECT b.*, 
               s.name as "serviceName",
               u.email as "clientEmail", u.name as "clientName", u."pushToken",
               bus.name as "businessName", bus.email as "businessEmail",
               bus."ownerId" as "businessOwnerId"
        FROM "Booking" b
        JOIN "Service" s ON b."serviceId" = s.id
        JOIN "User" u ON b."clientId" = u.id
        JOIN "Business" bus ON b."businessId" = bus.id
        WHERE b."rescheduleProposalStatus" = 'pending'
          AND b."rescheduleNotificationSent" IS NOT TRUE
      `);

      if (rescheduleBookings.length === 0) {
        return;
      }

      this.logger.log(`Found ${rescheduleBookings.length} reschedule notifications to send`);

      for (const booking of rescheduleBookings) {
        try {
          const originalDate = new Date(booking.date);
          const proposedDate = new Date(booking.rescheduleProposedDate || booking.date);
          
          const formattedOriginalDate = originalDate.toLocaleDateString();
          const formattedOriginalTime = originalDate.toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          });
          
          const formattedNewDate = proposedDate.toLocaleDateString();
          const formattedNewTime = proposedDate.toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          });

          // Send email to client (if business proposed)
          if (booking.rescheduleProposedBy === 'business') {
            await this.emailService.sendEmail(
              booking.clientEmail,
              '🔄 Appointment Reschedule Request',
              `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                  <h1 style="color: #8B5E3C;">Appointment Reschedule Request</h1>
                  <p>Hello ${booking.clientName},</p>
                  <p>The business has requested to reschedule your appointment.</p>
                  <div style="background-color: #f9f9f9; padding: 15px; border-radius: 8px; margin: 20px 0;">
                    <h3 style="margin-top: 0;">Appointment Details:</h3>
                    <ul style="list-style: none; padding: 0;">
                      <li><strong>Service:</strong> ${booking.serviceName}</li>
                      <li><strong>Business:</strong> ${booking.businessName}</li>
                    </ul>
                  </div>
                  <div style="background-color: #FFF7FA; padding: 15px; border-radius: 8px; margin: 20px 0;">
                    <p style="margin: 5px 0; color: #999;"><strong>Original Date:</strong></p>
                    <p style="margin: 5px 0; text-decoration: line-through; color: #999;">${formattedOriginalDate} at ${formattedOriginalTime}</p>
                    <p style="margin: 15px 0 5px 0; color: #999;"><strong>Proposed New Date:</strong></p>
                    <p style="margin: 5px 0; font-size: 18px; font-weight: bold; color: #8B5E3C;">${formattedNewDate} at ${formattedNewTime}</p>
                  </div>
                  ${booking.rescheduleReason ? `<p><strong>Reason:</strong> ${booking.rescheduleReason}</p>` : ''}
                  <p style="margin-top: 20px;">Please log in to the app to accept or decline this reschedule request.</p>
                  <br>
                  <p>Best regards,<br>The Beautcia Team</p>
                </div>
              `,
            );
          }

          // Send email to business (if client proposed)
          if (booking.rescheduleProposedBy === 'client') {
            await this.emailService.sendEmail(
              booking.businessEmail,
              '🔄 Appointment Reschedule Request',
              `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                  <h1 style="color: #8B5E3C;">Appointment Reschedule Request</h1>
                  <p>Hello ${booking.businessName},</p>
                  <p>The client has requested to reschedule their appointment.</p>
                  <div style="background-color: #f9f9f9; padding: 15px; border-radius: 8px; margin: 20px 0;">
                    <h3 style="margin-top: 0;">Appointment Details:</h3>
                    <ul style="list-style: none; padding: 0;">
                      <li><strong>Service:</strong> ${booking.serviceName}</li>
                      <li><strong>Client:</strong> ${booking.clientName}</li>
                    </ul>
                  </div>
                  <div style="background-color: #FFF7FA; padding: 15px; border-radius: 8px; margin: 20px 0;">
                    <p style="margin: 5px 0; color: #999;"><strong>Original Date:</strong></p>
                    <p style="margin: 5px 0; text-decoration: line-through; color: #999;">${formattedOriginalDate} at ${formattedOriginalTime}</p>
                    <p style="margin: 15px 0 5px 0; color: #999;"><strong>Proposed New Date:</strong></p>
                    <p style="margin: 5px 0; font-size: 18px; font-weight: bold; color: #8B5E3C;">${formattedNewDate} at ${formattedNewTime}</p>
                  </div>
                  ${booking.rescheduleReason ? `<p><strong>Reason:</strong> ${booking.rescheduleReason}</p>` : ''}
                  <p style="margin-top: 20px;">Please log in to the app to accept or decline this reschedule request.</p>
                  <br>
                  <p>Best regards,<br>The Beautcia Team</p>
                </div>
              `,
            );
          }

          // Mark notification as sent
          await this.databaseService.query(
            `UPDATE "Booking" 
             SET "rescheduleNotificationSent" = true, 
                 "updatedAt" = NOW()
             WHERE id = $1`,
            [booking.id],
          );

          this.logger.log(
            `Sent reschedule notification for booking ${booking.id}`,
          );
        } catch (error) {
          this.logger.error(
            `Failed to send reschedule notification for booking ${booking.id}`,
            error,
          );
        }
      }
    } catch (error) {
      this.logger.error('Error in handleRescheduleNotifications', error);
    }
  }
}
