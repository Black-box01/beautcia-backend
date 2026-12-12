import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  calculateCancellation,
  getBookingSettlementPrice,
  getEffectivePlatformFeeRate,
  roundMoney,
} from '../platform-settings/commission.util';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';
import { RecordDirectRefundDto } from './dto/record-direct-payment.dto';

export type GatewayCancellationReason =
  | 'client_cancel'
  | 'business_decline'
  | 'expired'
  | 'appointment_not_held';

@Injectable()
export class BookingRefundService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly notificationsService: NotificationsService,
    private readonly platformSettingsService: PlatformSettingsService,
  ) {}

  async getCancellationQuote(
    bookingId: string,
    userId: string,
    role?: string,
  ): Promise<any> {
    const booking = await this.requireBooking(bookingId);
    const normalizedRole = role?.toLowerCase();
    if (
      booking.clientId !== userId &&
      booking.ownerId !== userId &&
      normalizedRole !== 'admin' &&
      normalizedRole !== 'super_admin'
    ) {
      throw new ForbiddenException(
        'You cannot view a cancellation quote for this booking',
      );
    }

    const servicePrice = roundMoney(getBookingSettlementPrice(booking));
    const configuredRate =
      booking.platformFeeRate == null
        ? await this.platformSettingsService.getCompanyProfitPercentage()
        : 0;
    const platformFeeRate = getEffectivePlatformFeeRate(
      booking.platformFeeRate,
      configuredRate,
    );
    const fullBookingFee = calculateCancellation(
      servicePrice,
      platformFeeRate,
    ).cancellationFee;
    const isGateway = booking.paymentChannel === 'flutterwave';
    const isCaptured = isGateway || booking.paymentChannel === 'wallet';
    const upfrontAmount = isCaptured
      ? roundMoney(Number(booking.upfrontAmount || 0))
      : 0;
    const feeWaived =
      isCaptured &&
      booking.paymentStatus !== 'awaiting_payment' &&
      Number(booking.paidBookingCount || 0) < 3;
    const appointmentTime = new Date(booking.date).getTime();
    const hoursUntilAppointment =
      (appointmentTime - Date.now()) / (60 * 60 * 1000);

    let eligible = true;
    let reason: string | null = null;
    if (
      ['cancelled', 'rejected', 'expired', 'refunded'].includes(booking.status)
    ) {
      eligible = false;
      reason = 'This booking is already closed.';
    } else if (booking.status === 'completed') {
      eligible = false;
      reason = 'Completed bookings must use the post-service refund policy.';
    } else if (
      !Number.isFinite(hoursUntilAppointment) ||
      hoursUntilAppointment < 24
    ) {
      eligible = false;
      reason =
        'Bookings cannot be cancelled within 24 hours of the appointment.';
    } else if (
      isCaptured &&
      (booking.settledAt != null ||
        booking.paymentStatus === 'paid_to_business' ||
        booking.paymentStatus === 'refund_pending' ||
        booking.paymentStatus === 'refunded')
    ) {
      eligible = false;
      reason = 'This booking must use the approved post-service refund policy.';
    } else if (
      isCaptured &&
      ![
        'awaiting_payment',
        'held_in_escrow',
        'installment_balance_pending',
      ].includes(booking.paymentStatus)
    ) {
      eligible = false;
      reason =
        'This booking payment state cannot be cancelled with a standard refund.';
    }

    let cancellationFee = 0;
    let refundAmount = 0;
    let refundDestination: 'gateway' | 'wallet' | 'none' = 'none';
    if (
      eligible &&
      isCaptured &&
      booking.paymentStatus !== 'awaiting_payment'
    ) {
      cancellationFee = feeWaived
        ? 0
        : roundMoney(Math.min(fullBookingFee, upfrontAmount));
      refundAmount = roundMoney(upfrontAmount - cancellationFee);
      if (refundAmount > 0) {
        refundDestination = isGateway ? 'gateway' : 'wallet';
      }
    } else if (
      eligible &&
      ['held_in_escrow', 'paid_to_business'].includes(booking.paymentStatus)
    ) {
      const cancellation = calculateCancellation(servicePrice, platformFeeRate);
      cancellationFee = cancellation.cancellationFee;
      refundAmount = cancellation.refundAmount;
      if (refundAmount > 0) refundDestination = 'wallet';
    }

    return {
      bookingId,
      eligible,
      reason,
      servicePrice,
      platformFeeRate,
      fullBookingFee,
      feeWaived,
      cancellationFee,
      refundAmount,
      refundDestination,
      upfrontAmount,
      paymentChannel: booking.paymentChannel || 'legacy',
      quoteGeneratedAt: new Date().toISOString(),
    };
  }

  async cancelGatewayBooking(
    bookingId: string,
    reason: GatewayCancellationReason,
  ): Promise<any> {
    const booking = await this.requireBooking(bookingId);
    if (booking.paymentChannel !== 'flutterwave') {
      throw new BadRequestException(
        'This service only handles gateway bookings',
      );
    }
    if (
      ['cancelled', 'rejected', 'expired', 'refunded'].includes(booking.status)
    ) {
      return booking;
    }
    if (booking.paymentStatus === 'paid_to_business') {
      throw new BadRequestException(
        'Settled bookings require the approved refund policy',
      );
    }

    const rows = await this.databaseService.query(
      `WITH priced AS (
         SELECT b.*, bus."paidBookingCount",
                ROUND(b."servicePrice"::numeric, 2) AS "effectivePrice"
         FROM "Booking" b
         JOIN "Business" bus ON bus.id = b."businessId"
         WHERE b.id = $1
           AND b."paymentChannel" = 'flutterwave'
           AND b.status NOT IN ('cancelled', 'rejected', 'expired', 'refunded')
           AND b."settledAt" IS NULL
           AND b."paymentStatus" IN ('awaiting_payment', 'held_in_escrow', 'installment_balance_pending')
           AND (
             b.status <> 'completed'
             OR (COALESCE(b."directPaymentAmount", 0) = 0
               AND b."paymentStatus" IN ('held_in_escrow', 'installment_balance_pending'))
           )
         FOR UPDATE OF b, bus
       ), calculated AS (
         SELECT p.*,
           CASE
             WHEN p."paymentStatus" = 'awaiting_payment'
               OR $2 NOT IN ('client_cancel', 'appointment_not_held')
               OR p."paidBookingCount" < 3
             THEN 0::numeric
             ELSE LEAST(
               ROUND(p."effectivePrice" * p."platformFeeRate" / 100, 2),
               COALESCE(p."upfrontAmount", 0)
             )
           END AS cancellation_fee
         FROM priced p
       ), claimed AS (
         UPDATE "Booking" b
         SET status = CASE
           WHEN $2 = 'business_decline' THEN 'rejected'
           WHEN $2 = 'expired' THEN 'expired'
           WHEN $2 = 'appointment_not_held' THEN 'refunded'
           ELSE 'cancelled'
         END,
             "paymentStatus" = CASE
               WHEN b."paymentStatus" = 'awaiting_payment' THEN 'awaiting_payment'
               WHEN COALESCE(b."upfrontAmount", 0) - c.cancellation_fee > 0
                 THEN 'refund_pending' ELSE 'refunded' END,
             "platformFeeAmount" = CASE
               WHEN b."paymentStatus" = 'awaiting_payment' THEN 0 ELSE c.cancellation_fee END,
             "cancellationFee" = c.cancellation_fee,
             "refundAmount" = CASE
               WHEN b."paymentStatus" = 'awaiting_payment' THEN 0
               ELSE COALESCE(b."upfrontAmount", 0) - c.cancellation_fee END,
             "businessPaymentAmount" = 0, "outstandingAmount" = 0,
             "refundProcessed" = CASE
               WHEN b."paymentStatus" = 'awaiting_payment' THEN TRUE
               WHEN COALESCE(b."upfrontAmount", 0) - c.cancellation_fee <= 0 THEN TRUE
               ELSE FALSE END,
             "recurringRequestId" = CASE
               WHEN b."paymentStatus" = 'awaiting_payment' THEN NULL
               ELSE b."recurringRequestId" END,
             "updatedAt" = NOW()
         FROM calculated c
         WHERE b.id = c.id
         RETURNING b.*
       ), audit AS (
         INSERT INTO "BookingPayment"
           (id, "bookingId", "checkoutId", "businessId", kind, amount, currency,
            method, status, "providerReference", "idempotencyKey", metadata, "createdAt", "updatedAt")
         SELECT 'booking_payment_' || gen_random_uuid(), b.id, b."checkoutId", b."businessId",
                'gateway_refund', b."refundAmount", 'NGN', 'flutterwave', 'pending', NULL,
                'gateway-refund:' || b.id || ':pre-settlement',
                jsonb_build_object('reason', $2, 'source', 'cancellation'), NOW(), NOW()
         FROM claimed b
         WHERE b."paymentStatus" = 'refund_pending' AND b."refundAmount" > 0
       ), checkout_update AS (
         UPDATE "BookingCheckout" c
         SET status = 'expired', "updatedAt" = NOW()
         WHERE c.id IN (SELECT "checkoutId" FROM claimed)
           AND c.status = 'awaiting_payment'
           AND NOT EXISTS (
             SELECT 1 FROM "Booking" other
             WHERE other."checkoutId" = c.id AND other.status = 'awaiting_payment'
               AND NOT EXISTS (SELECT 1 FROM claimed changed WHERE changed.id = other.id)
           )
       )
       SELECT to_jsonb(b) AS booking FROM claimed b`,
      [bookingId, reason],
    );

    if (rows.length === 0) {
      throw new ConflictException(
        'Booking is no longer eligible for a gateway cancellation refund',
      );
    }
    const result = this.normalizeBooking(rows[0].booking);
    await this.notifyRefund(result);
    return result;
  }

  async createPostServiceRefund(
    bookingId: string,
    adminUserId?: string,
  ): Promise<any> {
    const booking = await this.requireBooking(bookingId);
    if (
      booking.paymentChannel !== 'flutterwave' ||
      booking.paymentStatus !== 'paid_to_business'
    ) {
      throw new BadRequestException(
        'Only settled gateway bookings can use a split refund',
      );
    }
    if (
      booking.directRefundDueAmount > 0 ||
      booking.paymentStatus === 'refund_pending'
    ) {
      throw new ConflictException('A refund obligation already exists');
    }

    const rows = await this.databaseService.query(
      `WITH claimed AS (
         SELECT b.*, bus.balance AS "walletBalance", bus."feeDebtBalance",
                bus."paidBookingCount", bus."ownerId",
                ROUND(b."servicePrice"::numeric, 2) AS "effectivePrice"
         FROM "Booking" b JOIN "Business" bus ON bus.id = b."businessId"
         WHERE b.id = $1 AND b."paymentChannel" = 'flutterwave'
           AND b."paymentStatus" = 'paid_to_business' AND b."settledAt" IS NOT NULL
           AND b."directRefundDueAmount" = 0
         FOR UPDATE OF b, bus
       ), calc AS (
         SELECT c.*, c."effectivePrice" - c."platformFeeAmount" AS approved_refund,
                LEAST(c."upfrontAmount", c."effectivePrice" - c."platformFeeAmount") AS gateway_refund,
                GREATEST(c."effectivePrice" - c."platformFeeAmount" - c."upfrontAmount", 0) AS direct_refund,
                LEAST(c."businessPaymentAmount", GREATEST(c."walletBalance", 0)) AS reversal,
                c."businessPaymentAmount" AS recorded_credit
         FROM claimed c
       ), amounts AS (
         SELECT c.*,
                c.recorded_credit - c.reversal AS uncovered_reversal,
                GREATEST(c.gateway_refund - c.reversal, 0) AS refund_funding_debt,
                c.recorded_credit - c.reversal + GREATEST(c.gateway_refund - c.reversal, 0) AS debt_add
         FROM calc c
       ), booking_update AS (
         UPDATE "Booking" b
         SET "paymentStatus" = 'refund_pending', "refundAmount" = a.approved_refund,
             "directRefundDueAmount" = a.direct_refund,
             "directRefundRecordedAmount" = 0, "refundProcessed" = FALSE,
             "updatedAt" = NOW()
         FROM amounts a WHERE b.id = a.id
         RETURNING b.*
       ), business_update AS (
         UPDATE "Business" bus
         SET balance = bus.balance - a.reversal,
             "feeDebtBalance" = bus."feeDebtBalance" + a.debt_add,
             "paidBookingCount" = GREATEST(bus."paidBookingCount" - 1, 0),
             "updatedAt" = NOW()
         FROM amounts a WHERE bus.id = a."businessId"
         RETURNING bus.*
       ), audit AS (
         INSERT INTO "BookingPayment"
           (id, "bookingId", "checkoutId", "businessId", kind, amount, currency,
            method, status, "providerReference", "idempotencyKey", "recordedByUserId",
            metadata, "createdAt", "updatedAt")
         SELECT 'booking_payment_' || gen_random_uuid(), a.id, a."checkoutId", a."businessId",
                'gateway_refund', a.gateway_refund, 'NGN', 'flutterwave', 'pending', NULL,
                'post-service-gateway:' || a.id, $2,
                jsonb_build_object('source', 'post_service_refund', 'approvedRefund', a.approved_refund), NOW(), NOW()
         FROM amounts a WHERE a.gateway_refund > 0
         UNION ALL
         SELECT 'booking_payment_' || gen_random_uuid(), a.id, a."checkoutId", a."businessId",
                'direct_refund', a.direct_refund, 'NGN', NULL, 'pending', NULL,
                'post-service-direct:' || a.id, $2,
                jsonb_build_object('source', 'post_service_refund'), NOW(), NOW()
         FROM amounts a WHERE a.direct_refund > 0
         UNION ALL
         SELECT 'booking_payment_' || gen_random_uuid(), a.id, a."checkoutId", a."businessId",
                'wallet_payout_reversal', a.reversal, 'NGN', 'wallet', 'completed', NULL,
                'wallet-reversal:' || a.id, $2,
                jsonb_build_object('recordedCredit', a.recorded_credit, 'uncoveredReversal', a.uncovered_reversal), NOW(), NOW()
         FROM amounts a WHERE a.reversal > 0
         UNION ALL
         SELECT 'booking_payment_' || gen_random_uuid(), a.id, a."checkoutId", a."businessId",
                'refund_debt_accrued', a.debt_add, 'NGN', 'wallet', 'completed', NULL,
                'refund-debt:' || a.id, $2,
                jsonb_build_object('uncoveredReversal', a.uncovered_reversal,
                                   'refundFundingDebt', a.refund_funding_debt), NOW(), NOW()
         FROM amounts a WHERE a.debt_add > 0
       ), ledger AS (
         INSERT INTO "Transaction"
           (id, "userId", type, amount, status, description, "createdAt", "updatedAt")
         SELECT 'transaction_' || gen_random_uuid(), a."ownerId", 'appointment_payment_reversal',
                a.reversal, 'completed', 'Booking wallet payout reversal', NOW(), NOW()
         FROM amounts a WHERE a.reversal > 0
       )
       SELECT to_jsonb(b) || jsonb_build_object(
         'approvedRefundAmount', a.approved_refund,
         'gatewayRefundDueAmount', a.gateway_refund,
         'directRefundDueAmount', a.direct_refund,
         'walletReversalAmount', a.reversal,
         'refundDebtAmount', a.debt_add,
         'feeDebtBalance', bus."feeDebtBalance",
         'walletBalance', bus.balance
       ) AS booking
       FROM booking_update b JOIN amounts a ON a.id = b.id
       JOIN business_update bus ON bus.id = a."businessId"`,
      [bookingId, adminUserId || null],
    );

    if (rows.length === 0) {
      throw new ConflictException(
        'Booking is no longer eligible for a split refund',
      );
    }
    const result = this.normalizeBooking(rows[0].booking);
    await this.notifyRefund(result);
    return result;
  }

  async recordDirectRefund(
    bookingId: string,
    dto: RecordDirectRefundDto,
    userId: string,
    role?: string,
  ): Promise<any> {
    if (!dto.reference?.trim()) {
      throw new BadRequestException('A direct refund reference is required');
    }
    const booking = await this.requireBooking(bookingId);
    this.assertBusinessAccess(booking, userId, role);
    const replay = await this.databaseService.query(
      'SELECT * FROM "BookingPayment" WHERE "idempotencyKey" = $1',
      [dto.idempotencyKey],
    );
    if (replay.length > 0) {
      if (
        replay[0].bookingId !== bookingId ||
        replay[0].kind !== 'direct_refund'
      ) {
        throw new ConflictException('Idempotency key was already used');
      }
      return this.getBooking(bookingId);
    }
    if (
      booking.paymentStatus !== 'refund_pending' ||
      Number(booking.directRefundRecordedAmount) >=
        Number(booking.directRefundDueAmount)
    ) {
      throw new BadRequestException('No direct refund is currently due');
    }

    const rows = await this.databaseService.query(
      `WITH claimed AS (
         SELECT b.* FROM "Booking" b
         WHERE b.id = $1 AND b."paymentStatus" = 'refund_pending'
           AND b."directRefundRecordedAmount" < b."directRefundDueAmount"
         FOR UPDATE
       ), obligation AS (
         SELECT p.id FROM "BookingPayment" p
         WHERE p."bookingId" = $1 AND p.kind = 'direct_refund' AND p.status = 'pending'
         ORDER BY p."createdAt" DESC LIMIT 1
         FOR UPDATE
       ), recorded AS (
         UPDATE "BookingPayment" p
         SET status = 'completed', method = $2, "providerReference" = $3,
             "idempotencyKey" = $4, "recordedByUserId" = $5,
             metadata = COALESCE(p.metadata, '{}'::jsonb) || jsonb_build_object('recordedAt', NOW()),
             "updatedAt" = NOW()
         WHERE p.id IN (SELECT id FROM obligation)
         RETURNING p.*
       ), booking_update AS (
         UPDATE "Booking" b
         SET "directRefundRecordedAmount" = b."directRefundDueAmount", "updatedAt" = NOW()
         FROM claimed c JOIN recorded r ON r."bookingId" = c.id
         WHERE b.id = c.id
         RETURNING b.*
       ), finalized AS (
         UPDATE "Booking" b
         SET "paymentStatus" = 'refunded', "refundProcessed" = TRUE, "updatedAt" = NOW()
         FROM booking_update u
         WHERE b.id = u.id
           AND u."directRefundRecordedAmount" >= u."directRefundDueAmount"
           AND NOT EXISTS (
             SELECT 1 FROM "BookingPayment" p
             WHERE p."bookingId" = b.id AND p.kind = 'gateway_refund'
               AND (p.status IN ('pending', 'processing', 'failed')
                 OR COALESCE((p.metadata->>'reconciliationRequired')::boolean, FALSE))
           )
         RETURNING b.*
       ), effective_bookings AS (
         SELECT b.id, b."checkoutId", b."paymentStatus"
         FROM "Booking" b
         JOIN booking_update changed ON changed."checkoutId" = b."checkoutId"
         WHERE NOT EXISTS (SELECT 1 FROM finalized f WHERE f.id = b.id)
           AND NOT EXISTS (SELECT 1 FROM booking_update u WHERE u.id = b.id)
         UNION ALL
         SELECT id, "checkoutId", "paymentStatus" FROM finalized
         UNION ALL
         SELECT u.id, u."checkoutId", u."paymentStatus"
         FROM booking_update u
         WHERE NOT EXISTS (SELECT 1 FROM finalized f WHERE f.id = u.id)
       ), checkout_update AS (
         UPDATE "BookingCheckout" c
         SET status = CASE WHEN BOOL_AND(b."paymentStatus" = 'refunded') THEN 'refunded'
                           ELSE 'partially_refunded' END,
             "updatedAt" = NOW()
         FROM effective_bookings b
         WHERE b."checkoutId" = c.id AND c.status IN ('paid', 'partially_refunded', 'refunded', 'failed')
         GROUP BY c.id
       )
       SELECT to_jsonb(COALESCE(f, b)) AS booking
       FROM booking_update b LEFT JOIN finalized f ON f.id = b.id`,
      [bookingId, dto.method, dto.reference, dto.idempotencyKey, userId],
    );

    if (rows.length === 0) {
      throw new ConflictException(
        'Direct refund state changed; refresh and try again',
      );
    }
    return this.normalizeBooking(rows[0].booking);
  }

  async finalizeGatewayRefund(
    paymentId: string,
    providerReference: string,
  ): Promise<any> {
    const rows = await this.databaseService.query(
      `WITH claimed AS (
         UPDATE "BookingPayment" p
         SET status = 'completed', "providerReference" = $2, "updatedAt" = NOW(),
             metadata = COALESCE(p.metadata, '{}'::jsonb) || jsonb_build_object(
               'reconciliationRequired', FALSE, 'confirmedAt', NOW(), 'lastError', NULL
             )
         WHERE p.id = $1 AND p.kind = 'gateway_refund'
           AND p.status IN ('pending', 'processing', 'failed')
           AND COALESCE((p.metadata->>'reconciliationRequired')::boolean, FALSE) = FALSE
           AND p.amount > 0
           AND p.amount <= COALESCE((
             SELECT b."upfrontAmount" FROM "Booking" b WHERE b.id = p."bookingId"
           ), 0)
           AND p.amount + COALESCE((
             SELECT SUM(other.amount) FROM "BookingPayment" other
             WHERE other."checkoutId" = p."checkoutId"
               AND other.kind = 'gateway_refund' AND other.status = 'completed'
           ), 0) <= COALESCE((
             SELECT c."upfrontAmount" FROM "BookingCheckout" c WHERE c.id = p."checkoutId"
           ), 0)
           AND EXISTS (
             SELECT 1 FROM "BookingCheckout" c
             WHERE c.id = p."checkoutId"
               AND c.status IN ('paid', 'partially_refunded', 'refunded', 'failed')
               AND c."gatewayTransactionId" IS NOT NULL
           )
         RETURNING p.*
       ), booking_update AS (
         UPDATE "Booking" b
         SET "gatewayRefundAmount" = COALESCE(b."gatewayRefundAmount", 0) + p.amount,
             "paymentStatus" = CASE
               WHEN b."directRefundRecordedAmount" >= b."directRefundDueAmount"
                 AND NOT EXISTS (
                   SELECT 1 FROM "BookingPayment" other
                   WHERE other."bookingId" = b.id AND other.kind = 'gateway_refund'
                     AND (other.status IN ('pending', 'processing', 'failed')
                       OR COALESCE((other.metadata->>'reconciliationRequired')::boolean, FALSE))
                     AND other.id <> p.id
                 ) THEN 'refunded' ELSE 'refund_pending' END,
             "refundProcessed" = b."directRefundRecordedAmount" >= b."directRefundDueAmount"
               AND NOT EXISTS (
                 SELECT 1 FROM "BookingPayment" other
                 WHERE other."bookingId" = b.id AND other.kind = 'gateway_refund'
                   AND (other.status IN ('pending', 'processing', 'failed')
                     OR COALESCE((other.metadata->>'reconciliationRequired')::boolean, FALSE))
                   AND other.id <> p.id
               ),
             "updatedAt" = NOW()
         FROM claimed p WHERE b.id = p."bookingId"
         RETURNING b.*
       ), effective_bookings AS (
         SELECT b.id, b."checkoutId", b."paymentStatus"
         FROM "Booking" b
         JOIN booking_update changed ON changed."checkoutId" = b."checkoutId"
         WHERE NOT EXISTS (SELECT 1 FROM booking_update u WHERE u.id = b.id)
         UNION ALL
         SELECT id, "checkoutId", "paymentStatus" FROM booking_update
       ), checkout_update AS (
         UPDATE "BookingCheckout" c
         SET status = CASE WHEN BOOL_AND(b."paymentStatus" = 'refunded') THEN 'refunded'
                           ELSE 'partially_refunded' END,
             "updatedAt" = NOW()
         FROM effective_bookings b
         WHERE b."checkoutId" = c.id AND c.status IN ('paid', 'partially_refunded', 'refunded', 'failed')
         GROUP BY c.id
       )
       SELECT to_jsonb(p) AS payment, to_jsonb(b) AS booking
       FROM claimed p LEFT JOIN booking_update b ON b.id = p."bookingId"`,
      [paymentId, providerReference],
    );
    if (rows.length === 0) {
      const existing = await this.databaseService.query(
        'SELECT * FROM "BookingPayment" WHERE id = $1',
        [paymentId],
      );
      if (existing[0]?.status === 'completed') return existing[0];
      throw new ConflictException(
        'Gateway refund is not awaiting finalization',
      );
    }
    await this.notifyRefund(this.normalizeBooking(rows[0].booking));
    return {
      payment: rows[0].payment,
      booking: this.normalizeBooking(rows[0].booking),
    };
  }

  private async requireBooking(bookingId: string): Promise<any> {
    const rows = await this.databaseService.query(
      `SELECT b.*, bus."ownerId", bus.balance AS "walletBalance", bus."feeDebtBalance",
              bus."paidBookingCount"
       FROM "Booking" b JOIN "Business" bus ON bus.id = b."businessId"
       WHERE b.id = $1`,
      [bookingId],
    );
    if (rows.length === 0) throw new NotFoundException('Booking not found');
    return rows[0];
  }

  private async getBooking(bookingId: string): Promise<any> {
    const rows = await this.databaseService.query(
      'SELECT * FROM "Booking" WHERE id = $1',
      [bookingId],
    );
    if (rows.length === 0) throw new NotFoundException('Booking not found');
    return this.normalizeBooking(rows[0]);
  }

  private assertBusinessAccess(
    booking: any,
    userId: string,
    role?: string,
  ): void {
    const normalizedRole = role?.toLowerCase();
    if (
      booking.ownerId !== userId &&
      normalizedRole !== 'admin' &&
      normalizedRole !== 'super_admin'
    ) {
      throw new ForbiddenException(
        'Only the business owner or an admin can record a direct refund',
      );
    }
  }

  private normalizeBooking(booking: any): any {
    const fields = [
      'servicePrice',
      'platformFeeRate',
      'upfrontAmount',
      'directPaymentAmount',
      'totalRecordedPayment',
      'outstandingAmount',
      'platformFeeAmount',
      'cancellationFee',
      'refundAmount',
      'businessPaymentAmount',
      'platformFeeShortfallAmount',
      'gatewayRefundAmount',
      'directRefundDueAmount',
      'directRefundRecordedAmount',
      'approvedRefundAmount',
      'gatewayRefundDueAmount',
      'walletReversalAmount',
      'refundDebtAmount',
      'feeDebtBalance',
      'walletBalance',
    ];
    for (const field of fields) {
      if (booking?.[field] !== null && booking?.[field] !== undefined)
        booking[field] = Number(booking[field]);
    }
    return booking;
  }

  private async notifyRefund(booking: any): Promise<void> {
    const amount = Number(
      booking.refundAmount || booking.approvedRefundAmount || 0,
    );
    const body =
      amount > 0
        ? `₦${amount.toFixed(2)} will be returned to your original payment method. Any direct portion will be returned by the business.`
        : 'Your booking was closed. No gateway refund is due.';
    await Promise.allSettled([
      this.notificationsService.sendPushNotificationToUser(
        booking.clientId,
        'Booking refund update',
        body,
      ),
    ]);
  }
}
