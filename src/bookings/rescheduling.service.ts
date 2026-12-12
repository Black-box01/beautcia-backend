import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { EmailService } from '../email/email.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';
import { BookingRefundService } from '../booking-payments/booking-refund.service';
import {
  calculateCancellation,
  getBookingServicePrice,
  getEffectivePlatformFeeRate,
  roundMoney,
} from '../platform-settings/commission.util';

@Injectable()
export class ReschedulingService {
  private readonly RESCHEDULE_WINDOW_HOURS = 72; // 72 hours for rescheduling
  private readonly CONFIRMATION_WINDOW_HOURS = 2; // 2 hours for confirmation

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly emailService: EmailService,
    private readonly notificationService: NotificationsService,
    private readonly platformSettingsService: PlatformSettingsService,
    private readonly bookingRefundService: BookingRefundService,
  ) {}

  /**
   * Vendor accepts a booking
   */
  async acceptBooking(bookingId: string, vendorId: string) {
    // Verify booking exists
    const bookings: any[] = await this.databaseService.query(
      'SELECT * FROM "Booking" WHERE id = $1',
      [bookingId],
    );

    if (bookings.length === 0) {
      throw new NotFoundException('Booking not found');
    }

    const booking = bookings[0];

    // Verify vendor owns the business
    if (
      booking.businessId !== vendorId &&
      !(await this.isVendorForBusiness(vendorId, booking.businessId))
    ) {
      throw new ForbiddenException(
        'You do not have permission to accept this booking',
      );
    }

    // Update booking
    await this.databaseService.query(
      `UPDATE "Booking" 
       SET "vendorAccepted" = true, 
           "vendorAcceptedAt" = NOW(),
           "status" = 'confirmed',
           "updatedAt" = NOW()
       WHERE id = $1`,
      [bookingId],
    );

    // Notify client
    const client = await this.getUserById(booking.clientId);
    const business = await this.getBusinessById(booking.businessId);

    // TODO: Implement email notification
    // await this.emailService.sendBookingAcceptedEmail(
    //   client.email,
    //   client.name,
    //   business.name,
    //   booking.date,
    // );

    await this.notificationService
      .sendPushNotificationToUser(
        booking.clientId,
        'Booking Accepted! ✅',
        `${business.name} has accepted your booking. Your appointment is now confirmed.`,
      )
      .catch((error) => {
        console.warn(
          'Failed to send booking accepted notification:',
          error.message,
        );
      });

    return { success: true, message: 'Booking accepted successfully' };
  }

  /**
   * Propose a reschedule (by client or vendor)
   */
  async proposeReschedule(
    bookingId: string,
    userId: string,
    userRole: string,
    proposedDate: string,
    reason?: string,
  ) {
    const bookings: any[] = await this.databaseService.query(
      'SELECT * FROM "Booking" WHERE id = $1',
      [bookingId],
    );

    if (bookings.length === 0) {
      throw new NotFoundException('Booking not found');
    }

    const booking = bookings[0];

    // Determine if user is acting as client or business based on booking
    const isClient = booking.clientId === userId;
    const proposerRole = isClient ? 'client' : 'business';

    console.log(
      '[Rescheduling] proposeReschedule - Determining proposer role:',
      {
        userId,
        userRole,
        bookingClientId: booking.clientId,
        bookingBusinessId: booking.businessId,
        isClient,
        proposerRole,
      },
    );

    // Allow rescheduling for pending or confirmed bookings (proposal system)
    // Both client and business can propose reschedule before or after acceptance
    if (!['pending', 'confirmed', 'no-show'].includes(booking.status)) {
      throw new BadRequestException(
        'Can only reschedule pending, confirmed, or missed bookings',
      );
    }

    // Check if appointment has already started
    // Appointment can be rescheduled as long as it hasn't started, even if the scheduled time has passed
    if (booking.appointmentStartedAt) {
      throw new BadRequestException(
        'Cannot reschedule an appointment that has already started',
      );
    }

    // Check 72-hour window from original date
    // Note: We allow rescheduling even if the original time has passed (for missed appointments)
    // The key constraint is that the appointment must not have started yet
    const originalDate = new Date(booking.date);
    const now = new Date();
    const hoursDiff =
      (originalDate.getTime() - now.getTime()) / (1000 * 60 * 60);

    // If appointment time has passed but hasn't started, allow rescheduling (missed appointment scenario)
    // We only log this for tracking purposes
    if (hoursDiff < 0) {
      console.log('[Rescheduling] Rescheduling missed appointment:', {
        bookingId,
        originalDate: booking.date,
        hoursPastSchedule: Math.abs(hoursDiff).toFixed(2),
        appointmentStartedAt: booking.appointmentStartedAt,
      });
    }

    const proposedDateObj = new Date(proposedDate);

    // Proposed date cannot be in the past
    if (proposedDateObj.getTime() < now.getTime()) {
      throw new BadRequestException('Proposed date cannot be in the past');
    }

    const hoursFromOriginal =
      (proposedDateObj.getTime() - originalDate.getTime()) / (1000 * 60 * 60);

    // Proposed date must be within 72 hours of original
    if (Math.abs(hoursFromOriginal) > this.RESCHEDULE_WINDOW_HOURS) {
      throw new BadRequestException(
        `Rescheduled date must be within ${this.RESCHEDULE_WINDOW_HOURS} hours of original appointment`,
      );
    }

    // Calculate response deadline (72 hours from now)
    const responseDeadline = new Date(
      now.getTime() + this.RESCHEDULE_WINDOW_HOURS * 60 * 60 * 1000,
    );

    // Update booking with reschedule proposal
    const rescheduleHistory = booking.rescheduleHistory || [];
    rescheduleHistory.push({
      proposedBy: proposerRole,
      proposedDate: proposedDate,
      reason: reason || 'Not specified',
      status: 'pending',
      timestamp: now.toISOString(),
    });

    console.log('[Rescheduling] proposeReschedule - Updating booking:', {
      bookingId,
      proposerRole,
      proposedDate,
      rescheduleProposedBy: proposerRole,
    });

    await this.databaseService.query(
      `UPDATE "Booking" 
       SET "rescheduleProposedDate" = $1,
           "rescheduleProposedBy" = $2,
           "rescheduleProposalStatus" = 'pending',
           "rescheduleProposalSentAt" = NOW(),
           "rescheduleResponseDeadline" = $3,
           "rescheduleHistory" = $4,
           "updatedAt" = NOW()
       WHERE id = $5`,
      [
        proposedDate,
        proposerRole,
        responseDeadline,
        JSON.stringify(rescheduleHistory),
        bookingId,
      ],
    );

    // Notify BOTH parties about the reschedule proposal
    const client = await this.getUserById(booking.clientId);
    const businessOwner = await this.getBusinessOwnerByBusinessId(
      booking.businessId,
    );
    const business = await this.getBusinessById(booking.businessId);
    const proposerName = isClient ? client.name : business.name;

    // Notify CLIENT (if client is not the proposer)
    if (!isClient) {
      try {
        await this.notificationService.sendPushNotificationToUser(
          booking.clientId,
          '🔄 Reschedule Request',
          `${business.name} has requested to reschedule your appointment to ${new Date(proposedDate).toLocaleString()}. Please respond within 72 hours.`,
        );
        console.log(
          '[Rescheduling] Notification sent to client:',
          booking.clientId,
        );
      } catch (notificationError) {
        console.warn(
          'Failed to send reschedule notification to client:',
          notificationError.message,
        );
      }
    }

    // Notify BUSINESS OWNER (if business is not the proposer)
    if (isClient) {
      try {
        await this.notificationService.sendPushNotificationToUser(
          businessOwner.id,
          '🔄 Reschedule Request',
          `${client.name} has requested to reschedule their appointment to ${new Date(proposedDate).toLocaleString()}. Please respond within 72 hours.`,
        );
        console.log(
          '[Rescheduling] Notification sent to business owner:',
          businessOwner.id,
        );
      } catch (notificationError) {
        console.warn(
          'Failed to send reschedule notification to business owner:',
          notificationError.message,
        );
      }
    }

    return {
      success: true,
      message: 'Reschedule proposal sent successfully',
      responseDeadline,
    };
  }

  /**
   * Accept or reject a reschedule proposal
   */
  async respondToRescheduleProposal(
    bookingId: string,
    userId: string,
    userRole: string,
    response: 'accept' | 'reject',
    counterProposalDate?: string,
    reason?: string,
  ) {
    const bookings: any[] = await this.databaseService.query(
      'SELECT * FROM "Booking" WHERE id = $1',
      [bookingId],
    );

    if (bookings.length === 0) {
      throw new NotFoundException('Booking not found');
    }

    const booking = bookings[0];

    // Determine if user is acting as client or business based on booking
    const isClient = booking.clientId === userId;
    const responderRole = isClient ? 'client' : 'business';

    console.log(
      '[Rescheduling] respondToReschedule - Determining responder role:',
      {
        userId,
        userRole,
        bookingClientId: booking.clientId,
        isClient,
        responderRole,
        response,
      },
    );

    // Check if proposal is still valid (within 72 hours)
    if (booking.rescheduleResponseDeadline) {
      const deadline = new Date(booking.rescheduleResponseDeadline);
      if (new Date() > deadline) {
        throw new BadRequestException('Reschedule proposal has expired');
      }
    }

    // Check if proposal status is pending
    if (booking.rescheduleProposalStatus !== 'pending') {
      throw new BadRequestException(
        `No pending reschedule proposal to respond to (current status: ${booking.rescheduleProposalStatus || 'none'})`,
      );
    }

    if (response === 'accept') {
      // Accept the reschedule
      const rescheduleHistory = booking.rescheduleHistory || [];
      const lastEntry = rescheduleHistory[rescheduleHistory.length - 1];
      if (lastEntry) {
        lastEntry.status = 'accepted';
      }

      await this.databaseService.query(
        `UPDATE "Booking" 
         SET "date" = $1,
             "rescheduleProposedDate" = NULL,
             "rescheduleProposedBy" = NULL,
             "rescheduleProposalStatus" = 'accepted',
             "isRescheduled" = true,
             "rescheduleCount" = COALESCE("rescheduleCount", 0) + 1,
             "lastRescheduledAt" = NOW(),
             "rescheduleHistory" = $2,
             "updatedAt" = NOW()
         WHERE id = $3`,
        [
          booking.rescheduleProposedDate,
          JSON.stringify(rescheduleHistory),
          bookingId,
        ],
      );

      // Notify both parties
      await this.notifyRescheduleAccepted(booking);

      return {
        success: true,
        message: 'Reschedule accepted',
        newDate: booking.rescheduleProposedDate,
      };
    } else {
      // Reject or counter-propose
      const rescheduleHistory = booking.rescheduleHistory || [];
      const lastEntry = rescheduleHistory[rescheduleHistory.length - 1];

      if (counterProposalDate) {
        // Counter-propose
        if (lastEntry) lastEntry.status = 'counter-proposed';

        const newDeadline = new Date(
          new Date().getTime() + this.RESCHEDULE_WINDOW_HOURS * 60 * 60 * 1000,
        );

        console.log('[Rescheduling] Counter-proposal:', {
          bookingId,
          counterProposedBy: responderRole,
          counterProposalDate,
          previousProposedBy: booking.rescheduleProposedBy,
        });

        rescheduleHistory.push({
          proposedBy: responderRole,
          proposedDate: counterProposalDate,
          reason: reason || 'Counter-proposal',
          status: 'pending',
          timestamp: new Date().toISOString(),
        });

        await this.databaseService.query(
          `UPDATE "Booking" 
           SET "rescheduleProposedDate" = $1,
               "rescheduleProposedBy" = $2,
               "rescheduleProposalStatus" = 'pending',
               "rescheduleProposalSentAt" = NOW(),
               "rescheduleResponseDeadline" = $3,
               "rescheduleHistory" = $4,
               "updatedAt" = NOW()
           WHERE id = $5`,
          [
            counterProposalDate,
            responderRole,
            newDeadline,
            JSON.stringify(rescheduleHistory),
            bookingId,
          ],
        );

        // Notify the other party about counter-proposal
        await this.notifyCounterProposal(
          booking,
          responderRole,
          counterProposalDate,
          newDeadline,
        );

        return {
          success: true,
          message: 'Counter-proposal sent',
          responseDeadline: newDeadline,
        };
      } else {
        // Reject outright
        if (lastEntry) lastEntry.status = 'rejected';

        await this.databaseService.query(
          `UPDATE "Booking" 
           SET "rescheduleProposedDate" = NULL,
               "rescheduleProposedBy" = NULL,
               "rescheduleProposalStatus" = 'rejected',
               "rescheduleHistory" = $1,
               "updatedAt" = NOW()
           WHERE id = $2`,
          [JSON.stringify(rescheduleHistory), bookingId],
        );

        return { success: true, message: 'Reschedule proposal rejected' };
      }
    }
  }

  /**
   * Confirm whether appointment was held (post-appointment)
   */
  async confirmAppointmentHeld(
    bookingId: string,
    userId: string,
    userRole: string,
    wasHeld: boolean,
  ) {
    const bookings: any[] = await this.databaseService.query(
      'SELECT * FROM "Booking" WHERE id = $1',
      [bookingId],
    );

    if (bookings.length === 0) {
      throw new NotFoundException('Booking not found');
    }

    const booking = bookings[0];

    // Check if appointment time has passed (at least 2 hours after)
    const appointmentDate = new Date(booking.date);
    const twoHoursAfter = new Date(
      appointmentDate.getTime() + 2 * 60 * 60 * 1000,
    );

    if (new Date() < twoHoursAfter) {
      throw new BadRequestException(
        'Can only confirm appointment status 2 hours after scheduled time',
      );
    }

    // If one party already confirmed
    if (booking.appointmentHeldConfirmedBy) {
      // If both agree, finalize
      if (booking.appointmentHeld === wasHeld) {
        // Both agree - no action needed
        return {
          success: true,
          message: `Both parties agree appointment was ${wasHeld ? 'held' : 'not held'}`,
        };
      } else {
        // Disagreement - flag for review
        await this.databaseService.query(
          `UPDATE "Booking" 
           SET "status" = 'disputed',
               "updatedAt" = NOW()
           WHERE id = $1`,
          [bookingId],
        );

        // Notify admin about dispute
        await this.notifyAppointmentDispute(booking);

        return {
          success: true,
          message: 'Parties disagree - case flagged for admin review',
          disputed: true,
        };
      }
    }

    // First party to respond
    await this.databaseService.query(
      `UPDATE "Booking" 
       SET "appointmentHeld" = $1,
           "appointmentHeldConfirmedBy" = $2,
           "appointmentHeldConfirmedAt" = NOW(),
           "updatedAt" = NOW()
       WHERE id = $3`,
      [wasHeld, userRole, bookingId],
    );

    // Notify the other party to respond
    const otherUserId =
      userRole === 'client' ? booking.businessId : booking.clientId;
    const confirmerRole = userRole === 'client' ? 'client' : 'vendor';
    const deadline = new Date(
      new Date().getTime() + this.CONFIRMATION_WINDOW_HOURS * 60 * 60 * 1000,
    );

    await this.databaseService.query(
      `UPDATE "Booking" 
       SET "confirmationResponseDeadline" = $1
       WHERE id = $2`,
      [deadline, bookingId],
    );

    // TODO: Email notification
    // await this.emailService.sendAppointmentConfirmationRequestEmail(...);

    await this.notificationService
      .sendPushNotificationToUser(
        otherUserId,
        '⏰ Appointment Confirmation Needed',
        `${confirmerRole} confirmed the appointment was ${wasHeld ? 'held' : 'not held'}. Please confirm within 2 hours or their response will be accepted.`,
      )
      .catch((error) => {
        console.warn(
          'Failed to send appointment confirmation notification:',
          error.message,
        );
      });

    return {
      success: true,
      message: 'Confirmation recorded. Waiting for other party to respond.',
      responseDeadline: deadline,
    };
  }

  /**
   * Process automatic responses when deadline expires
   */
  async processExpiredDeadlines() {
    // Process expired reschedule proposals
    const expiredProposals: any[] = await this.databaseService.query(
      `SELECT * FROM "Booking" 
       WHERE "rescheduleProposalStatus" = 'pending' 
         AND "rescheduleResponseDeadline" < NOW()`,
    );

    for (const booking of expiredProposals) {
      // Auto-accept the proposal if one party didn't respond
      await this.autoAcceptRescheduleProposal(booking.id);
    }

    // Process expired appointment confirmations
    const expiredConfirmations: any[] = await this.databaseService.query(
      `SELECT * FROM "Booking" 
       WHERE "appointmentHeld" IS NOT NULL
         AND "appointmentHeldConfirmedBy" IS NOT NULL
         AND "confirmationResponseDeadline" < NOW()
         AND "confirmationResponseDeadline" IS NOT NULL`,
    );

    for (const booking of expiredConfirmations) {
      // Accept the first party's response as valid
      await this.processAutoConfirmation(booking.id, booking.appointmentHeld);
    }
  }

  /**
   * Auto-accept reschedule proposal when deadline expires
   */
  private async autoAcceptRescheduleProposal(bookingId: string) {
    const bookings: any[] = await this.databaseService.query(
      'SELECT * FROM "Booking" WHERE id = $1',
      [bookingId],
    );

    if (bookings.length === 0) return;

    const booking = bookings[0];

    // Accept the proposal
    const rescheduleHistory = booking.rescheduleHistory || [];
    const lastEntry = rescheduleHistory[rescheduleHistory.length - 1];
    if (lastEntry) lastEntry.status = 'auto-accepted (deadline expired)';

    await this.databaseService.query(
      `UPDATE "Booking" 
       SET "date" = $1,
           "rescheduleProposedDate" = NULL,
           "rescheduleProposedBy" = NULL,
           "rescheduleProposalStatus" = 'accepted',
           "isRescheduled" = true,
           "rescheduleCount" = COALESCE("rescheduleCount", 0) + 1,
           "lastRescheduledAt" = NOW(),
           "rescheduleHistory" = $2,
           "updatedAt" = NOW()
       WHERE id = $3`,
      [
        booking.rescheduleProposedDate,
        JSON.stringify(rescheduleHistory),
        bookingId,
      ],
    );

    // Notify both parties
    await this.notifyRescheduleAutoAccepted(booking);
  }

  /**
   * Process automatic appointment confirmation
   */
  private async processAutoConfirmation(bookingId: string, wasHeld: boolean) {
    const booking = (
      await this.databaseService.query(
        'SELECT * FROM "Booking" WHERE id = $1',
        [bookingId],
      )
    )[0];

    if (!booking) return;

    // If appointment was not held, process refund
    if (!wasHeld) {
      await this.processRefund(booking);
    }

    await this.databaseService.query(
      `UPDATE "Booking" 
       SET "appointmentHeldConfirmedBy" = 'auto-confirmed (deadline expired)',
           "updatedAt" = NOW()
       WHERE id = $1`,
      [bookingId],
    );

    // Notify parties
    await this.notifyAutoConfirmation(booking, wasHeld);
  }

  /**
   * Process refund when appointment doesn't hold
   */
  private async processRefund(booking: any) {
    if (booking.autoRefundProcessed || booking.refundProcessed) return;

    if (booking.paymentChannel === 'flutterwave') {
      if (['refund_pending', 'refunded'].includes(booking.paymentStatus))
        return;

      const refund =
        booking.paymentStatus === 'paid_to_business'
          ? await this.bookingRefundService.createPostServiceRefund(booking.id)
          : await this.bookingRefundService.cancelGatewayBooking(
              booking.id,
              'appointment_not_held',
            );
      const refundAmount = Number(
        refund.refundAmount ?? refund.approvedRefundAmount ?? 0,
      );
      await this.databaseService.query(
        `UPDATE "Booking"
         SET "autoRefundProcessed" = TRUE,
             "autoRefundAmount" = $1,
             "serviceFeeDeducted" = COALESCE(
               refund."platformFeeAmount", refund."cancellationFee", 0
             ),
             "updatedAt" = NOW()
         WHERE id = $2`,
        [refundAmount, booking.id],
      );
      return;
    }

    const servicePrice = getBookingServicePrice(booking);
    const configuredRate =
      await this.platformSettingsService.getCompanyProfitPercentage();
    const platformFeeRate = getEffectivePlatformFeeRate(
      booking.platformFeeRate,
      configuredRate,
    );
    let serviceFee: number;
    let refundAmount: number;
    if (booking.paymentChannel === 'wallet') {
      // Wallet installments only captured the upfront amount. Refund that
      // captured portion (less any applicable fee) instead of the full price.
      const upfrontAmount = roundMoney(
        Number(booking.upfrontAmount ?? servicePrice),
      );
      const cancellation = calculateCancellation(servicePrice, platformFeeRate);
      const paidBookings = await this.databaseService.query(
        'SELECT "paidBookingCount" FROM "Business" WHERE id = $1',
        [booking.businessId],
      );
      const feeWaived = Number(paidBookings[0]?.paidBookingCount || 0) < 3;
      serviceFee = feeWaived
        ? 0
        : roundMoney(Math.min(cancellation.cancellationFee, upfrontAmount));
      refundAmount = roundMoney(upfrontAmount - serviceFee);
    } else {
      const cancellation = calculateCancellation(servicePrice, platformFeeRate);
      serviceFee = cancellation.cancellationFee;
      refundAmount = cancellation.refundAmount;
    }

    // If the business was already paid, reverse only its recorded payout.
    if (booking.paymentStatus === 'paid_to_business') {
      const businessPaymentToReverse =
        booking.businessPaymentAmount == null
          ? refundAmount
          : Number(booking.businessPaymentAmount);
      await this.databaseService.query(
        'UPDATE "Business" SET "balance" = "balance" - $1 WHERE id = $2',
        [businessPaymentToReverse, booking.businessId],
      );
    }

    // Refund client
    await this.databaseService.query(
      `UPDATE "User" 
       SET "balance" = "balance" + $1 
       WHERE id = $2`,
      [refundAmount, booking.clientId],
    );

    // Record refund and the effective booked rate's fee.
    await this.databaseService.query(
      `UPDATE "Booking" 
       SET "autoRefundProcessed" = true,
           "autoRefundAmount" = $1,
           "serviceFeeDeducted" = $2,
           "refundProcessed" = true,
           "refundAmount" = $1,
           "cancellationFee" = $2,
           "platformFeeAmount" = $2,
           "businessPaymentAmount" = CASE
             WHEN "paymentStatus" = 'paid_to_business' THEN "businessPaymentAmount"
             ELSE 0
           END,
           "status" = 'refunded',
           "updatedAt" = NOW()
       WHERE id = $3`,
      [refundAmount, serviceFee, booking.id],
    );

    // TODO: Email notification
    // await this.emailService.sendRefundProcessedEmail(...);

    await this.notificationService
      .sendPushNotificationToUser(
        booking.clientId,
        '💰 Refund Processed',
        `Your appointment was cancelled. ₦${refundAmount.toFixed(2)} has been refunded to your wallet (₦${serviceFee.toFixed(2)} service fee deducted at the booked ${platformFeeRate}% rate).`,
      )
      .catch((error) => {
        console.warn('Failed to send refund notification:', error.message);
      });
  }

  // Helper methods
  private async isVendorForBusiness(
    vendorId: string,
    businessId: string,
  ): Promise<boolean> {
    const businesses: any[] = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE id = $1 AND "ownerId" = $2',
      [businessId, vendorId],
    );
    return businesses.length > 0;
  }

  private async getUserById(userId: string) {
    const users: any[] = await this.databaseService.query(
      'SELECT * FROM "User" WHERE id = $1',
      [userId],
    );
    return users[0];
  }

  private async getBusinessById(businessId: string) {
    const businesses: any[] = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE id = $1',
      [businessId],
    );
    return businesses[0];
  }

  private async getBusinessOwnerByBusinessId(businessId: string) {
    const businesses: any[] = await this.databaseService.query(
      `SELECT u.* FROM "User" u 
       JOIN "Business" b ON u.id = b."ownerId" 
       WHERE b.id = $1`,
      [businessId],
    );
    return businesses[0];
  }

  // Notification helper methods
  private async notifyRescheduleAccepted(booking: any) {
    const client = await this.getUserById(booking.clientId);
    const businessOwner = await this.getBusinessOwnerByBusinessId(
      booking.businessId,
    );
    const business = await this.getBusinessById(booking.businessId);
    const newDateFormatted = new Date(booking.date).toLocaleString();

    // Notify CLIENT - Push Notification
    try {
      await this.notificationService.sendPushNotificationToUser(
        booking.clientId,
        '✅ Reschedule Confirmed',
        `Your appointment with ${business.name} has been rescheduled to ${newDateFormatted}.`,
      );
      console.log(
        '[Rescheduling] Reschedule accepted notification sent to client:',
        booking.clientId,
      );
    } catch (notificationError) {
      console.warn(
        'Failed to send reschedule accepted notification to client:',
        notificationError.message,
      );
    }

    // Notify CLIENT - Email
    try {
      await this.emailService.sendEmail(
        client.email,
        '✅ Appointment Reschedule Confirmed',
        `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h1 style="color: #B28B53;">Appointment Reschedule Confirmed</h1>
          <p>Hello ${client.name},</p>
          <p>Your appointment reschedule has been confirmed with the following details:</p>
          
          <div style="background-color: #f5f5f5; padding: 20px; border-radius: 8px; margin: 20px 0;">
            <h2 style="color: #333; margin-top: 0;">Appointment Details</h2>
            <ul style="list-style: none; padding: 0;">
              <li style="padding: 8px 0;"><strong>Service:</strong> ${booking.service?.name || 'Service'}</li>
              <li style="padding: 8px 0;"><strong>Business:</strong> ${business.name}</li>
              <li style="padding: 8px 0;"><strong>New Date & Time:</strong> ${newDateFormatted}</li>
            </ul>
          </div>
          
          <p>Your appointment has been successfully rescheduled. Please make sure to arrive on time.</p>
          
          <p>If you have any questions or need to make further changes, please contact the business directly.</p>
          
          <br>
          <p>Best regards,<br>The Beautcia Team</p>
        </div>
        `,
      );
      console.log(
        '[Rescheduling] Reschedule accepted email sent to client:',
        client.email,
      );
    } catch (emailError) {
      console.warn(
        'Failed to send reschedule accepted email to client:',
        emailError.message,
      );
    }

    // Notify BUSINESS OWNER - Push Notification
    try {
      await this.notificationService.sendPushNotificationToUser(
        businessOwner.id,
        '✅ Reschedule Confirmed',
        `Appointment with ${client.name} has been rescheduled to ${newDateFormatted}.`,
      );
      console.log(
        '[Rescheduling] Reschedule accepted notification sent to business owner:',
        businessOwner.id,
      );
    } catch (notificationError) {
      console.warn(
        'Failed to send reschedule accepted notification to business owner:',
        notificationError.message,
      );
    }

    // Notify BUSINESS OWNER - Email
    try {
      await this.emailService.sendEmail(
        businessOwner.email,
        '✅ Appointment Reschedule Confirmed',
        `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h1 style="color: #B28B53;">Appointment Reschedule Confirmed</h1>
          <p>Hello ${businessOwner.name},</p>
          <p>The appointment reschedule has been confirmed with the following details:</p>
          
          <div style="background-color: #f5f5f5; padding: 20px; border-radius: 8px; margin: 20px 0;">
            <h2 style="color: #333; margin-top: 0;">Appointment Details</h2>
            <ul style="list-style: none; padding: 0;">
              <li style="padding: 8px 0;"><strong>Service:</strong> ${booking.service?.name || 'Service'}</li>
              <li style="padding: 8px 0;"><strong>Client:</strong> ${client.name}</li>
              <li style="padding: 8px 0;"><strong>New Date & Time:</strong> ${newDateFormatted}</li>
            </ul>
          </div>
          
          <p>The appointment has been successfully rescheduled. Please ensure you're available at the new time.</p>
          
          <p>If you has any questions or need to make further changes, please contact the client directly.</p>
          
          <br>
          <p>Best regards,<br>The Beautcia Team</p>
        </div>
        `,
      );
      console.log(
        '[Rescheduling] Reschedule accepted email sent to business owner:',
        businessOwner.email,
      );
    } catch (emailError) {
      console.warn(
        'Failed to send reschedule accepted email to business owner:',
        emailError.message,
      );
    }
  }

  private async notifyCounterProposal(
    booking: any,
    counterProposerRole: string,
    newDate: string,
    deadline: Date,
  ) {
    const client = await this.getUserById(booking.clientId);
    const businessOwner = await this.getBusinessOwnerByBusinessId(
      booking.businessId,
    );
    const business = await this.getBusinessById(booking.businessId);
    const counterProposerName =
      counterProposerRole === 'client' ? client.name : business.name;
    const newDateFormatted = new Date(newDate).toLocaleString();

    // Notify CLIENT (if client is not the counter-proposer)
    if (counterProposerRole !== 'client') {
      try {
        await this.notificationService.sendPushNotificationToUser(
          booking.clientId,
          '🔄 Counter-Proposal Received',
          `${business.name} has made a counter-proposal for your appointment: ${newDateFormatted}. Please respond within 72 hours.`,
        );
        console.log(
          '[Rescheduling] Counter-proposal notification sent to client:',
          booking.clientId,
        );
      } catch (notificationError) {
        console.warn(
          'Failed to send counter-proposal notification to client:',
          notificationError.message,
        );
      }
    }

    // Notify BUSINESS OWNER (if business is not the counter-proposer)
    if (counterProposerRole === 'client') {
      try {
        await this.notificationService.sendPushNotificationToUser(
          businessOwner.id,
          '🔄 Counter-Proposal Received',
          `${client.name} has made a counter-proposal for their appointment: ${newDateFormatted}. Please respond within 72 hours.`,
        );
        console.log(
          '[Rescheduling] Counter-proposal notification sent to business owner:',
          businessOwner.id,
        );
      } catch (notificationError) {
        console.warn(
          'Failed to send counter-proposal notification to business owner:',
          notificationError.message,
        );
      }
    }
  }

  private async notifyAppointmentDispute(booking: any) {
    // Notify admin about dispute
    console.log('Appointment dispute for booking:', booking.id);
  }

  private async notifyRescheduleAutoAccepted(booking: any) {
    const client = await this.getUserById(booking.clientId);
    const businessOwner = await this.getBusinessOwnerByBusinessId(
      booking.businessId,
    );
    const business = await this.getBusinessById(booking.businessId);
    const newDateFormatted = new Date(booking.date).toLocaleString();

    // Notify CLIENT
    try {
      await this.notificationService.sendPushNotificationToUser(
        booking.clientId,
        '✅ Reschedule Auto-Accepted',
        `Your appointment with ${business.name} was auto-accepted due to no response. New date: ${newDateFormatted}.`,
      );
      console.log(
        '[Rescheduling] Auto-accepted notification sent to client:',
        booking.clientId,
      );
    } catch (notificationError) {
      console.warn(
        'Failed to send auto-accepted notification to client:',
        notificationError.message,
      );
    }

    // Notify BUSINESS OWNER
    try {
      await this.notificationService.sendPushNotificationToUser(
        businessOwner.id,
        '✅ Reschedule Auto-Accepted',
        `Appointment with ${client.name} was auto-accepted due to no response. New date: ${newDateFormatted}.`,
      );
      console.log(
        '[Rescheduling] Auto-accepted notification sent to business owner:',
        businessOwner.id,
      );
    } catch (notificationError) {
      console.warn(
        'Failed to send auto-accepted notification to business owner:',
        notificationError.message,
      );
    }
  }

  private async notifyAutoConfirmation(booking: any, wasHeld: boolean) {
    try {
      await this.notificationService.sendPushNotificationToUser(
        booking.clientId,
        wasHeld ? '✅ Appointment Confirmed' : '💰 Refund Processed',
        wasHeld
          ? 'Appointment was confirmed as held.'
          : booking.paymentChannel === 'flutterwave'
            ? 'Appointment was not held. Your gateway refund is being processed to the original payment method; any direct portion will be returned by the business.'
            : 'Appointment was not held. Refund has been processed to your wallet.',
      );
    } catch (notificationError) {
      console.warn(
        'Failed to send auto-confirmation notification:',
        notificationError.message,
      );
    }
  }

  /**
   * Get current reschedule status and history
   */
  async getRescheduleStatus(bookingId: string) {
    const bookings: any[] = await this.databaseService.query(
      'SELECT * FROM "Booking" WHERE id = $1',
      [bookingId],
    );

    if (bookings.length === 0) {
      throw new NotFoundException('Booking not found');
    }

    const booking = bookings[0];

    return {
      bookingId: booking.id,
      currentStatus: booking.status,
      rescheduleProposalStatus: booking.rescheduleProposalStatus || 'none',
      rescheduleProposedDate: booking.rescheduleProposedDate,
      rescheduleProposedBy: booking.rescheduleProposedBy,
      rescheduleResponseDeadline: booking.rescheduleResponseDeadline,
      rescheduleHistory: booking.rescheduleHistory || [],
      isRescheduled: booking.isRescheduled || false,
      rescheduleCount: booking.rescheduleCount || 0,
    };
  }
}
