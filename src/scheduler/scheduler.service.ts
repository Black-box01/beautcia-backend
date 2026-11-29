import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { EmailService } from '../email/email.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';
import {
  calculateCancellation,
  getBookingServicePrice,
  getEffectivePlatformFeeRate,
} from '../platform-settings/commission.util';
import { BookingCheckoutService } from '../booking-payments/booking-checkout.service';
import { BookingSettlementService } from '../booking-payments/booking-settlement.service';
import { BookingRefundService } from '../booking-payments/booking-refund.service';

@Injectable()
export class SchedulerService {
  private readonly logger = new Logger(SchedulerService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly emailService: EmailService,
    private readonly notificationService: NotificationsService,
    private readonly platformSettingsService: PlatformSettingsService,
    private readonly bookingCheckoutService: BookingCheckoutService,
    private readonly bookingSettlementService: BookingSettlementService,
    private readonly bookingRefundService: BookingRefundService,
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
      await this.bookingCheckoutService.expireDueCheckouts();

      // Find pending bookings where the appointment date/time has passed
      // These are appointments that were never accepted by the vendor
      const expiredBookings = await this.databaseService.query(`
        SELECT b.*, 
               s.name as "serviceName",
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

      this.logger.log(
        `Found ${expiredBookings.length} expired pending appointments to cancel`,
      );

      for (const booking of expiredBookings) {
        try {
          if (booking.paymentChannel === 'flutterwave') {
            const refunded =
              await this.bookingRefundService.cancelGatewayBooking(
                booking.id,
                'expired',
              );
            await this.databaseService.query(
              `UPDATE "Booking" SET "cancellationReason" = $1 WHERE id = $2`,
              [
                'Auto-cancelled: Vendor did not accept before appointment time',
                booking.id,
              ],
            );
            await this.databaseService.query(
              `INSERT INTO "DeclinedAppointment" ("bookingId", "businessId", "clientId", reason, "refundAmount")
               VALUES ($1, $2, $3, $4, $5)`,
              [
                booking.id,
                booking.businessId,
                booking.clientId,
                'Auto-cancelled: Vendor did not accept before appointment time',
                Number(refunded.refundAmount || 0),
              ],
            );
            await this.emailService.sendEmail(
              booking.clientEmail,
              'Appointment Auto-Cancelled',
              `<p>Your appointment expired because the business did not accept it. ₦${Number(refunded.refundAmount || 0).toFixed(2)} will be returned to your original payment method.</p>`,
            );
            continue;
          }

          const servicePrice = getBookingServicePrice(booking);
          const reason =
            'Auto-cancelled: Vendor did not accept before appointment time';
          const claimed = await this.databaseService.query(
            `WITH claimed AS (
               UPDATE "Booking" b
               SET status = 'expired',
                   "refundProcessed" = TRUE,
                   "refundAmount" = CASE
                     WHEN b."paymentStatus" IN ('paid', 'held_in_escrow') THEN $3::real
                     ELSE 0
                   END,
                   "cancellationFee" = 0,
                   "platformFeeAmount" = 0,
                   "businessPaymentAmount" = 0,
                   "updatedAt" = NOW(),
                   "cancellationReason" = $2
               WHERE b.id = $1
                 AND b.status = 'pending'
                 AND b."paymentChannel" <> 'flutterwave'
                 AND b."settledAt" IS NULL
               RETURNING b.id, b."clientId", b."businessId", b."refundAmount"
             ), refunded AS (
               UPDATE "User" u
               SET "balance" = COALESCE(u."balance", 0) + c."refundAmount"
               FROM claimed c
               WHERE u.id = c."clientId" AND c."refundAmount" > 0
               RETURNING u.id
             ), declined AS (
               INSERT INTO "DeclinedAppointment"
                 ("bookingId", "businessId", "clientId", "reason", "refundAmount")
               SELECT c.id, c."businessId", c."clientId", $2, c."refundAmount"
               FROM claimed c
               RETURNING id
             ), refund_tx AS (
               INSERT INTO "Transaction"
                 (id, "userId", type, amount, status, description, "createdAt")
               SELECT 'transaction_' || gen_random_uuid(), c."clientId",
                      'cancellation_refund', c."refundAmount", 'completed',
                      'Refund for expired appointment (vendor did not accept)', NOW()
               FROM claimed c
               WHERE c."refundAmount" > 0
               RETURNING id
             )
             SELECT id, "refundAmount" FROM claimed`,
            [booking.id, reason, servicePrice],
          );
          if (claimed.length === 0) continue;

          const refundAmount = Number(claimed[0].refundAmount || 0);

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
                ${
                  refundAmount > 0
                    ? `
                  <div style="background-color: #e8f5e9; padding: 15px; border-radius: 8px; border-left: 4px solid #4caf50;">
                    <h3 style="margin-top: 0; color: #2e7d32;">💰 Refund Processed</h3>
                    <p style="margin: 5px 0;"><strong>Refund Amount:</strong> ₦${refundAmount.toFixed(2)}</p>
                    <p style="margin: 5px 0;">The full amount has been refunded to your wallet balance.</p>
                  </div>
                `
                    : ''
                }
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
    this.logger.debug(
      'Checking for completed appointments ready for auto-payment...',
    );

    try {
      const completedBookings = await this.databaseService.query(`
        SELECT b.id, b."businessId", b.date,
               s.name AS "serviceName",
               bus.name AS "businessName", bus.email AS "businessEmail",
               bus."ownerId" AS "businessOwnerId"
        FROM "Booking" b
        JOIN "Service" s ON s.id = b."serviceId"
        JOIN "Business" bus ON bus.id = b."businessId"
        LEFT JOIN "BookingCheckout" c ON c.id = b."checkoutId"
        WHERE b.status = 'completed'
          AND b."paymentStatus" = 'held_in_escrow'
          AND b."requiresDirectPayment" = FALSE
          AND b."settledAt" IS NULL
          AND (b.date + INTERVAL '30 minutes') <= NOW()
          AND (b."paymentChannel" <> 'flutterwave'
            OR c.status IN ('paid', 'partially_refunded'))
          AND NOT EXISTS (
            SELECT 1 FROM "Report" r
            WHERE r."bookingId" = b.id AND r.status = 'pending'
          )
        ORDER BY b.date ASC
        LIMIT 100
      `);

      this.logger.log(
        `Found ${completedBookings.length} completed appointments ready for auto-payment`,
      );

      for (const booking of completedBookings) {
        try {
          const settlement =
            await this.bookingSettlementService.settleFullPayment(
              booking.id,
              {},
              'paid',
            );
          const walletCredit = Number(settlement.businessPaymentAmount || 0);
          const fee = Number(settlement.platformFeeAmount || 0);
          const debt = Number(settlement.feeDebtBalance || 0);

          await this.emailService.sendEmail(
            booking.businessEmail,
            'Payment Automatically Processed',
            `<p>Your completed appointment has been settled after the dispute window.</p>
             <p>Service: ${booking.serviceName}</p>
             <p>Wallet credit: ₦${walletCredit.toFixed(2)}</p>
             <p>Platform fee: ₦${fee.toFixed(2)}</p>
             <p>Remaining fee debt: ₦${debt.toFixed(2)}</p>`,
          );
          const owner = await this.databaseService.query(
            'SELECT "pushToken" FROM "User" WHERE id = $1',
            [booking.businessOwnerId],
          );
          if (owner[0]?.pushToken) {
            await this.notificationService.sendPushNotificationByToken(
              owner[0].pushToken,
              'Payment received',
              `₦${walletCredit.toFixed(2)} wallet credit was recorded for ${booking.serviceName}.`,
            );
          }
          this.logger.log(
            `Settled booking ${booking.id}: wallet credit ₦${walletCredit.toFixed(2)}`,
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
    this.logger.debug(
      'Checking for cancelled/declined appointments needing refunds...',
    );

    try {
      // Find cancelled/declined bookings where:
      // 1. Status is 'cancelled' or 'rejected' (declined)
      // 2. Payment status is 'held_in_escrow' (paid with wallet)
      // 3. Has not been refunded yet (refundProcessed = false or null)
      const cancelledBookings = await this.databaseService.query(`
        SELECT b.*, 
               s.name as "serviceName",
               u.email as "clientEmail", u.name as "clientName", u."pushToken"
        FROM "Booking" b
        JOIN "Service" s ON b."serviceId" = s.id
        JOIN "User" u ON b."clientId" = u.id
        WHERE b.status IN ('cancelled', 'rejected')
          AND b."paymentChannel" <> 'flutterwave'
          AND b."paymentStatus" = 'held_in_escrow'
          AND (b."refundProcessed" IS NULL OR b."refundProcessed" = false)
      `);

      if (cancelledBookings.length === 0) {
        return;
      }

      this.logger.log(
        `Found ${cancelledBookings.length} cancelled/declined appointments needing refunds`,
      );

      for (const booking of cancelledBookings) {
        try {
          const servicePrice = getBookingServicePrice(booking);
          const configuredRate =
            await this.platformSettingsService.getCompanyProfitPercentage();
          const platformFeeRate = getEffectivePlatformFeeRate(
            booking.platformFeeRate,
            configuredRate,
          );
          const cancellation =
            booking.status === 'rejected'
              ? { cancellationFee: 0, refundAmount: servicePrice }
              : calculateCancellation(servicePrice, platformFeeRate);
          const { cancellationFee, refundAmount } = cancellation;

          // Claim the refund, credit the wallet and write the ledger atomically so
          // the backend scheduler and Worker cannot both refund the same booking.
          const claimed = await this.databaseService.query(
            `WITH claimed AS (
               UPDATE "Booking" b
               SET "refundProcessed" = TRUE,
                   "refundAmount" = $2::real,
                   "cancellationFee" = $3::real,
                   "platformFeeAmount" = $3::real,
                   "businessPaymentAmount" = 0,
                   "updatedAt" = NOW()
               WHERE b.id = $1
                 AND b.status IN ('cancelled', 'rejected')
                 AND b."paymentChannel" <> 'flutterwave'
                 AND b."paymentStatus" = 'held_in_escrow'
                 AND b."refundProcessed" IS NOT TRUE
                 AND b."settledAt" IS NULL
               RETURNING b.id, b."clientId", b.status
             ), refunded AS (
               UPDATE "User" u
               SET "balance" = COALESCE(u."balance", 0) + $2::real
               FROM claimed c
               WHERE u.id = c."clientId" AND $2::real > 0
               RETURNING u.id
             ), refund_tx AS (
               INSERT INTO "Transaction"
                 (id, "userId", type, amount, status, description, "createdAt")
               SELECT 'transaction_' || gen_random_uuid(), c."clientId",
                      'cancellation_refund', $2::real, 'completed',
                      CASE WHEN c.status = 'rejected'
                        THEN 'Full refund for business-declined appointment'
                        ELSE 'Refund for cancelled appointment (' || $5 || '% platform fee)'
                      END, NOW()
               FROM claimed c
               WHERE $2::real > 0
               RETURNING id
             )
             SELECT id FROM claimed`,
            [
              booking.id,
              refundAmount,
              cancellationFee,
              booking.status === 'rejected',
              platformFeeRate,
            ],
          );
          if (claimed.length === 0) continue;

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
                  <p style="margin: 5px 0;"><strong>Cancellation Fee (${booking.status === 'rejected' ? 'Waived' : `${platformFeeRate}%`}):</strong> -₦${cancellationFee.toFixed(2)}</p>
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

      this.logger.log(
        `Found ${rescheduleBookings.length} reschedule notifications to send`,
      );

      for (const booking of rescheduleBookings) {
        try {
          const originalDate = new Date(booking.date);
          const proposedDate = new Date(
            booking.rescheduleProposedDate || booking.date,
          );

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
