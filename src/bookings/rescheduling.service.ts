import { Injectable, BadRequestException, NotFoundException, ForbiddenException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { EmailService } from '../email/email.service';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class ReschedulingService {
  private readonly RESCHEDULE_WINDOW_HOURS = 72; // 72 hours for rescheduling
  private readonly CONFIRMATION_WINDOW_HOURS = 2; // 2 hours for confirmation
  private readonly SERVICE_FEE_PERCENTAGE = 0.10; // 10% service fee (adjust as needed)

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly emailService: EmailService,
    private readonly notificationService: NotificationsService,
  ) {}

  /**
   * Vendor accepts a booking
   */
  async acceptBooking(bookingId: string, vendorId: string) {
    // Verify booking exists
    const bookings: any[] = await this.databaseService.query(
      'SELECT * FROM "Booking" WHERE id = $1',
      [bookingId]
    );

    if (bookings.length === 0) {
      throw new NotFoundException('Booking not found');
    }

    const booking = bookings[0];

    // Verify vendor owns the business
    if (booking.businessId !== vendorId && !(await this.isVendorForBusiness(vendorId, booking.businessId))) {
      throw new ForbiddenException('You do not have permission to accept this booking');
    }

    // Update booking
    await this.databaseService.query(
      `UPDATE "Booking" 
       SET "vendorAccepted" = true, 
           "vendorAcceptedAt" = NOW(),
           "status" = 'confirmed',
           "updatedAt" = NOW()
       WHERE id = $1`,
      [bookingId]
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

    await this.notificationService.sendPushNotificationToUser(booking.clientId, 
      'Booking Accepted! ✅',
      `${business.name} has accepted your booking. Your appointment is now confirmed.`,
    ).catch(error => {
      console.warn('Failed to send booking accepted notification:', error.message);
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
      [bookingId]
    );

    if (bookings.length === 0) {
      throw new NotFoundException('Booking not found');
    }

    const booking = bookings[0];

    // Allow rescheduling for pending or confirmed bookings (proposal system)
    // Both client and business can propose reschedule before or after acceptance
    if (!['pending', 'confirmed'].includes(booking.status)) {
      throw new BadRequestException('Can only reschedule pending or confirmed bookings');
    }

    // Check 72-hour window from original date
    const originalDate = new Date(booking.date);
    const now = new Date();
    const hoursDiff = (originalDate.getTime() - now.getTime()) / (1000 * 60 * 60);

    if (hoursDiff < 0) {
      throw new BadRequestException('Cannot reschedule past appointments');
    }

    const proposedDateObj = new Date(proposedDate);
    
    // Proposed date cannot be in the past
    if (proposedDateObj.getTime() < now.getTime()) {
      throw new BadRequestException('Proposed date cannot be in the past');
    }

    const hoursFromOriginal = (proposedDateObj.getTime() - originalDate.getTime()) / (1000 * 60 * 60);

    // Proposed date must be within 72 hours of original
    if (Math.abs(hoursFromOriginal) > this.RESCHEDULE_WINDOW_HOURS) {
      throw new BadRequestException(`Rescheduled date must be within ${this.RESCHEDULE_WINDOW_HOURS} hours of original appointment`);
    }

    // Calculate response deadline (72 hours from now)
    const responseDeadline = new Date(now.getTime() + this.RESCHEDULE_WINDOW_HOURS * 60 * 60 * 1000);

    // Update booking with reschedule proposal
    const rescheduleHistory = booking.rescheduleHistory || [];
    rescheduleHistory.push({
      proposedBy: userRole,
      proposedDate: proposedDate,
      reason: reason || 'Not specified',
      status: 'pending',
      timestamp: now.toISOString(),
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
      [proposedDate, userRole, responseDeadline, JSON.stringify(rescheduleHistory), bookingId]
    );

    // Notify the other party (non-critical - don't fail if notification fails)
    const otherUserId = userRole === 'client' ? booking.businessId : booking.clientId;
    const otherUser = userRole === 'client' 
      ? await this.getBusinessOwnerByBusinessId(booking.businessId)
      : await this.getUserById(booking.clientId);

    const proposerName = userRole === 'client' ? 'Client' : 'Vendor';

    // TODO: Implement email
    // await this.emailService.sendRescheduleProposalEmail(
    //   otherUser.email,
    //   otherUser.name,
    //   proposerName,
    //   originalDate,
    //   proposedDateObj,
    //   responseDeadline,
    //   bookingId,
    // );

    try {
      await this.notificationService.sendPushNotificationToUser(
        otherUserId,
        '🔄 Reschedule Request',
        `${proposerName} has requested to reschedule your appointment. Please respond within 72 hours.`,
      );
    } catch (notificationError) {
      // Log but don't fail - notification is non-critical
      console.warn('Failed to send push notification (user may not have push token):', notificationError.message);
    }

    return { 
      success: true, 
      message: 'Reschedule proposal sent successfully',
      responseDeadline 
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
  ) {
    const bookings: any[] = await this.databaseService.query(
      'SELECT * FROM "Booking" WHERE id = $1',
      [bookingId]
    );

    if (bookings.length === 0) {
      throw new NotFoundException('Booking not found');
    }

    const booking = bookings[0];

    // Check if proposal is still valid (within 72 hours)
    if (booking.rescheduleResponseDeadline) {
      const deadline = new Date(booking.rescheduleResponseDeadline);
      if (new Date() > deadline) {
        throw new BadRequestException('Reschedule proposal has expired');
      }
    }

    // Check if proposal status is pending
    if (booking.rescheduleProposalStatus !== 'pending') {
      throw new BadRequestException(`No pending reschedule proposal to respond to (current status: ${booking.rescheduleProposalStatus || 'none'})`);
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
        [booking.rescheduleProposedDate, JSON.stringify(rescheduleHistory), bookingId]
      );

      // Notify both parties
      await this.notifyRescheduleAccepted(booking);

      return { success: true, message: 'Reschedule accepted', newDate: booking.rescheduleProposedDate };
    } else {
      // Reject or counter-propose
      const rescheduleHistory = booking.rescheduleHistory || [];
      const lastEntry = rescheduleHistory[rescheduleHistory.length - 1];
      
      if (counterProposalDate) {
        // Counter-propose
        if (lastEntry) lastEntry.status = 'counter-proposed';
        
        const newDeadline = new Date(new Date().getTime() + this.RESCHEDULE_WINDOW_HOURS * 60 * 60 * 1000);
        
        rescheduleHistory.push({
          proposedBy: userRole,
          proposedDate: counterProposalDate,
          reason: 'Counter-proposal',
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
          [counterProposalDate, userRole, newDeadline, JSON.stringify(rescheduleHistory), bookingId]
        );

        // Notify the other party about counter-proposal
        await this.notifyCounterProposal(booking, userRole, counterProposalDate, newDeadline);

        return { success: true, message: 'Counter-proposal sent', responseDeadline: newDeadline };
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
          [JSON.stringify(rescheduleHistory), bookingId]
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
      [bookingId]
    );

    if (bookings.length === 0) {
      throw new NotFoundException('Booking not found');
    }

    const booking = bookings[0];

    // Check if appointment time has passed (at least 2 hours after)
    const appointmentDate = new Date(booking.date);
    const twoHoursAfter = new Date(appointmentDate.getTime() + 2 * 60 * 60 * 1000);
    
    if (new Date() < twoHoursAfter) {
      throw new BadRequestException('Can only confirm appointment status 2 hours after scheduled time');
    }

    // If one party already confirmed
    if (booking.appointmentHeldConfirmedBy) {
      // If both agree, finalize
      if (booking.appointmentHeld === wasHeld) {
        // Both agree - no action needed
        return { 
          success: true, 
          message: `Both parties agree appointment was ${wasHeld ? 'held' : 'not held'}` 
        };
      } else {
        // Disagreement - flag for review
        await this.databaseService.query(
          `UPDATE "Booking" 
           SET "status" = 'disputed',
               "updatedAt" = NOW()
           WHERE id = $1`,
          [bookingId]
        );

        // Notify admin about dispute
        await this.notifyAppointmentDispute(booking);

        return { 
          success: true, 
          message: 'Parties disagree - case flagged for admin review',
          disputed: true 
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
      [wasHeld, userRole, bookingId]
    );

    // Notify the other party to respond
    const otherUserId = userRole === 'client' ? booking.businessId : booking.clientId;
    const confirmerRole = userRole === 'client' ? 'client' : 'vendor';
    const deadline = new Date(new Date().getTime() + this.CONFIRMATION_WINDOW_HOURS * 60 * 60 * 1000);

    await this.databaseService.query(
      `UPDATE "Booking" 
       SET "confirmationResponseDeadline" = $1
       WHERE id = $2`,
      [deadline, bookingId]
    );

    // TODO: Email notification
    // await this.emailService.sendAppointmentConfirmationRequestEmail(...);

    await this.notificationService.sendPushNotificationToUser(
      otherUserId,
      '⏰ Appointment Confirmation Needed',
      `${confirmerRole} confirmed the appointment was ${wasHeld ? 'held' : 'not held'}. Please confirm within 2 hours or their response will be accepted.`,
    ).catch(error => {
      console.warn('Failed to send appointment confirmation notification:', error.message);
    });

    return { 
      success: true, 
      message: 'Confirmation recorded. Waiting for other party to respond.',
      responseDeadline: deadline 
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
         AND "rescheduleResponseDeadline" < NOW()`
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
         AND "confirmationResponseDeadline" IS NOT NULL`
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
      [bookingId]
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
      [booking.rescheduleProposedDate, JSON.stringify(rescheduleHistory), bookingId]
    );

    // Notify both parties
    await this.notifyRescheduleAutoAccepted(booking);
  }

  /**
   * Process automatic appointment confirmation
   */
  private async processAutoConfirmation(bookingId: string, wasHeld: boolean) {
    const booking = (await this.databaseService.query(
      'SELECT * FROM "Booking" WHERE id = $1',
      [bookingId]
    ))[0];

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
      [bookingId]
    );

    // Notify parties
    await this.notifyAutoConfirmation(booking, wasHeld);
  }

  /**
   * Process refund when appointment doesn't hold
   */
  private async processRefund(booking: any) {
    // Get service price
    const services: any[] = await this.databaseService.query(
      'SELECT price FROM "Service" WHERE id = $1',
      [booking.serviceId]
    );

    if (services.length === 0) return;

    const servicePrice = services[0].price;
    const serviceFee = servicePrice * this.SERVICE_FEE_PERCENTAGE;
    const refundAmount = servicePrice - serviceFee;

    // Refund client
    await this.databaseService.query(
      `UPDATE "User" 
       SET "balance" = "balance" + $1 
       WHERE id = $2`,
      [refundAmount, booking.clientId]
    );

    // Record refund
    await this.databaseService.query(
      `UPDATE "Booking" 
       SET "autoRefundProcessed" = true,
           "autoRefundAmount" = $1,
           "serviceFeeDeducted" = $2,
           "status" = 'refunded',
           "updatedAt" = NOW()
       WHERE id = $3`,
      [refundAmount, serviceFee, booking.id]
    );

    // TODO: Email notification
    // await this.emailService.sendRefundProcessedEmail(...);

    await this.notificationService.sendPushNotificationToUser(
      booking.clientId,
      '💰 Refund Processed',
      `Your appointment was cancelled. ₦${refundAmount} has been refunded to your wallet (₦${serviceFee} service fee deducted).`,
    ).catch(error => {
      console.warn('Failed to send refund notification:', error.message);
    });
  }

  // Helper methods
  private async isVendorForBusiness(vendorId: string, businessId: string): Promise<boolean> {
    const businesses: any[] = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE id = $1 AND "ownerId" = $2',
      [businessId, vendorId]
    );
    return businesses.length > 0;
  }

  private async getUserById(userId: string) {
    const users: any[] = await this.databaseService.query(
      'SELECT * FROM "User" WHERE id = $1',
      [userId]
    );
    return users[0];
  }

  private async getBusinessById(businessId: string) {
    const businesses: any[] = await this.databaseService.query(
      'SELECT * FROM "Business" WHERE id = $1',
      [businessId]
    );
    return businesses[0];
  }

  private async getBusinessOwnerByBusinessId(businessId: string) {
    const businesses: any[] = await this.databaseService.query(
      `SELECT u.* FROM "User" u 
       JOIN "Business" b ON u.id = b."ownerId" 
       WHERE b.id = $1`,
      [businessId]
    );
    return businesses[0];
  }

  // Notification helper methods
  private async notifyRescheduleAccepted(booking: any) {
    // TODO: Email
    // await this.emailService.sendRescheduleAcceptedEmail(...);

    try {
      await this.notificationService.sendPushNotificationToUser(
        booking.clientId,
        '✅ Reschedule Confirmed',
        `Your appointment has been rescheduled to ${new Date(booking.date).toLocaleString()}`,
      );
    } catch (notificationError) {
      // Log but don't fail - notification is non-critical
      console.warn('Failed to send reschedule accepted notification:', notificationError.message);
    }
  }

  private async notifyCounterProposal(booking: any, userRole: string, newDate: string, deadline: Date) {
    const otherUserId = userRole === 'client' ? booking.businessId : booking.clientId;
    
    try {
      await this.notificationService.sendPushNotificationToUser(
        otherUserId,
        '🔄 Counter-Proposal Received',
        `A counter-proposal has been made. New proposed time: ${new Date(newDate).toLocaleString()}. Respond within 72 hours.`,
      );
    } catch (notificationError) {
      // Log but don't fail - notification is non-critical
      console.warn('Failed to send counter-proposal notification:', notificationError.message);
    }
  }

  private async notifyAppointmentDispute(booking: any) {
    // Notify admin about dispute
    console.log('Appointment dispute for booking:', booking.id);
  }

  private async notifyRescheduleAutoAccepted(booking: any) {
    try {
      await this.notificationService.sendPushNotificationToUser(
        booking.clientId,
        '✅ Reschedule Auto-Accepted',
        'The reschedule proposal was auto-accepted due to no response.',
      );
    } catch (notificationError) {
      console.warn('Failed to send auto-accepted notification:', notificationError.message);
    }
  }

  private async notifyAutoConfirmation(booking: any, wasHeld: boolean) {
    try {
      await this.notificationService.sendPushNotificationToUser(
        booking.clientId,
        wasHeld ? '✅ Appointment Confirmed' : '💰 Refund Processed',
        wasHeld 
          ? 'Appointment was confirmed as held.' 
          : 'Appointment was not held. Refund has been processed.',
      );
    } catch (notificationError) {
      console.warn('Failed to send auto-confirmation notification:', notificationError.message);
    }
  }

  /**
   * Get current reschedule status and history
   */
  async getRescheduleStatus(bookingId: string) {
    const bookings: any[] = await this.databaseService.query(
      'SELECT * FROM "Booking" WHERE id = $1',
      [bookingId]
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
