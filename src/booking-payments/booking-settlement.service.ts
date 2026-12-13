import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RecordDirectPaymentDto } from './dto/record-direct-payment.dto';

export interface SettlementAccess {
  userId?: string;
  role?: string;
}

@Injectable()
export class BookingSettlementService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async recordDirectPayment(
    bookingId: string,
    dto: RecordDirectPaymentDto,
    access: SettlementAccess,
  ): Promise<any> {
    const booking = await this.requireBooking(bookingId);
    this.assertBusinessAccess(booking, access);

    const replay = await this.findByIdempotencyKey(dto.idempotencyKey);
    if (replay) {
      if (
        !this.isMatchingSettlementReplay(replay, {
          bookingId,
          isDirect: true,
        })
      ) {
        throw new ConflictException('Idempotency key was already used');
      }
      return this.getSettlementResult(bookingId);
    }

    if (booking.status !== 'completed') {
      throw new BadRequestException(
        'Booking must be completed before recording payment',
      );
    }
    if (
      !booking.requiresDirectPayment ||
      booking.paymentStatus !== 'installment_balance_pending'
    ) {
      throw new BadRequestException(
        'This booking has no direct balance to record',
      );
    }
    if (booking.settledAt) {
      throw new BadRequestException('Booking has already been settled');
    }
    if (new Date(booking.date).getTime() + 30 * 60 * 1000 > Date.now()) {
      throw new BadRequestException(
        'Direct payment cannot be recorded during the dispute window',
      );
    }
    if (booking.hasPendingReport) {
      throw new BadRequestException(
        'Resolve pending reports before recording payment',
      );
    }
    if (this.toCents(dto.amount) !== this.toCents(booking.outstandingAmount)) {
      throw new BadRequestException('Record the exact outstanding balance');
    }

    const result = await this.executeSettlement({
      bookingId,
      directAmount: dto.amount,
      method: dto.method,
      reference: dto.reference || null,
      recordedByUserId: access.userId || null,
      idempotencyKey: dto.idempotencyKey,
      isDirect: true,
      finalStatus: 'completed',
    });
    await this.notifySettlement(result, true);
    return result;
  }

  async settleFullPayment(
    bookingId: string,
    access: SettlementAccess = {},
    finalStatus = 'paid',
  ): Promise<any> {
    const booking = await this.requireBooking(bookingId);
    if (access.userId) {
      this.assertBusinessAccess(booking, access);
    }
    if (booking.status !== 'completed') {
      throw new BadRequestException('Only completed bookings can be settled');
    }
    if (
      booking.paymentStatus !== 'held_in_escrow' ||
      booking.requiresDirectPayment
    ) {
      throw new BadRequestException(
        'Booking is not eligible for full-payment settlement',
      );
    }
    if (
      booking.paymentChannel === 'flutterwave' &&
      !['paid', 'partially_refunded'].includes(booking.checkoutStatus)
    ) {
      throw new BadRequestException('Gateway checkout has not been verified');
    }
    if (new Date(booking.date).getTime() + 30 * 60 * 1000 > Date.now()) {
      throw new BadRequestException(
        'Settlement is blocked during the dispute window',
      );
    }
    if (booking.hasPendingReport) {
      throw new BadRequestException(
        'Settlement is blocked by a pending report',
      );
    }

    const result = await this.executeSettlement({
      bookingId,
      directAmount: 0,
      method: null,
      reference: null,
      recordedByUserId: access.userId || null,
      idempotencyKey: `full-settlement:${bookingId}`,
      isDirect: false,
      finalStatus,
    });
    await this.notifySettlement(result, false);
    return result;
  }

  private async executeSettlement(input: {
    bookingId: string;
    directAmount: number;
    method: string | null;
    reference: string | null;
    recordedByUserId: string | null;
    idempotencyKey: string;
    isDirect: boolean;
    finalStatus: string;
    firstFreeBookingsCount?: number;
  }): Promise<any> {
    try {
      const rows = await this.databaseService.query(
        `WITH claimed AS (
           SELECT b.*, bus."ownerId", bus.balance AS "walletBalance",
                  bus."feeDebtBalance", bus."paidBookingCount",
                  CASE WHEN b."paymentChannel" = 'flutterwave'
                    THEN ROUND(b."servicePrice"::numeric, 2)
                    WHEN LOWER(COALESCE(b.notes, '')) LIKE '%home%'
                      AND b."serviceHomeServicePrice" IS NOT NULL
                    THEN ROUND(b."serviceHomeServicePrice"::numeric, 2)
                    WHEN (LOWER(COALESCE(b.notes, '')) LIKE '%on-site%'
                      OR LOWER(COALESCE(b.notes, '')) LIKE '%onsite%'
                      OR LOWER(COALESCE(b.notes, '')) LIKE '%office%')
                      AND b."serviceOnSitePrice" IS NOT NULL
                    THEN ROUND(b."serviceOnSitePrice"::numeric, 2)
                    ELSE ROUND(b."servicePrice"::numeric, 2)
                  END AS "effectivePrice"
           FROM "Booking" b
           JOIN "Business" bus ON bus.id = b."businessId"
           LEFT JOIN "BookingCheckout" c ON c.id = b."checkoutId"
           WHERE b.id = $1
             AND b.status = 'completed'
             AND (b.date + INTERVAL '30 minutes') <= NOW()
             AND b."settledAt" IS NULL
             AND NOT EXISTS (
               SELECT 1 FROM "Report" r WHERE r."bookingId" = b.id AND r.status = 'pending'
             )
             AND CASE WHEN $7::boolean THEN
               b."requiresDirectPayment"
               AND b."paymentStatus" = 'installment_balance_pending'
               AND ROUND(b."outstandingAmount"::numeric, 2) = ROUND($2::numeric, 2)
             ELSE
               NOT b."requiresDirectPayment"
               AND b."paymentStatus" = 'held_in_escrow'
               AND (b."paymentChannel" <> 'flutterwave'
                 OR c.status IN ('paid', 'partially_refunded'))
             END
           FOR UPDATE OF b, bus
         ), calc AS (
           SELECT c.*,
             CASE WHEN c."paidBookingCount" < $9 THEN 0::numeric
                  ELSE ROUND(c."effectivePrice" * c."platformFeeRate" / 100, 2)
             END AS fee,
             COALESCE(c."upfrontAmount", c."effectivePrice") AS upfront,
             CASE WHEN c."upfrontSettledAt" IS NOT NULL THEN 0::numeric
                  ELSE GREATEST(COALESCE(c."upfrontAmount", c."effectivePrice") -
                    CASE WHEN c."paidBookingCount" < $9 THEN 0::numeric
                         ELSE ROUND(c."effectivePrice" * c."platformFeeRate" / 100, 2)
                    END, 0)
             END AS gross_credit,
             c."feeDebtBalance" AS debt_before
           FROM claimed c
         ), amounts AS (
           SELECT c.*,
             LEAST(c.gross_credit, c.debt_before) AS debt_offset,
             c.gross_credit - LEAST(c.gross_credit, c.debt_before) AS wallet_credit,
             CASE WHEN c."upfrontSettledAt" IS NOT NULL THEN 0::numeric
                  ELSE GREATEST(c.fee - c.upfront, 0)
             END AS fee_shortfall,
             c.debt_before - LEAST(c.gross_credit, c.debt_before)
               + CASE WHEN c."upfrontSettledAt" IS NOT NULL THEN 0::numeric
                      ELSE GREATEST(c.fee - c.upfront, 0)
                 END AS debt_after
           FROM calc c
         ), booking_update AS (
           UPDATE "Booking" b
           SET status = $8, "paymentStatus" = 'paid_to_business',
               "platformFeeAmount" = CASE
                 WHEN a."upfrontSettledAt" IS NOT NULL
                   THEN COALESCE(b."platformFeeAmount", a.fee)
                 ELSE a.fee
               END,
               "businessPaymentAmount" = COALESCE(b."businessPaymentAmount", 0)
                 + a.wallet_credit,
               "platformFeeShortfallAmount" = CASE
                 WHEN a."upfrontSettledAt" IS NOT NULL
                   THEN b."platformFeeShortfallAmount"
                 ELSE a.fee_shortfall
               END,
               "directPaymentAmount" = COALESCE(b."directPaymentAmount", 0) + $2::numeric,
               "totalRecordedPayment" = a.upfront + $2::numeric
                 + COALESCE(b."directPaymentAmount", 0),
               "outstandingAmount" = 0, "settledAt" = NOW(),
               "upfrontSettledAt" = COALESCE(b."upfrontSettledAt", NOW()),
               "updatedAt" = NOW()
           FROM amounts a WHERE b.id = a.id
           RETURNING b.*
         ), business_update AS (
           UPDATE "Business" bus
           SET balance = bus.balance + a.wallet_credit,
               "feeDebtBalance" = a.debt_after,
               "paidBookingCount" = bus."paidBookingCount"
                 + CASE WHEN a."upfrontSettledAt" IS NULL THEN 1 ELSE 0 END,
               "updatedAt" = NOW()
           FROM amounts a WHERE bus.id = a."businessId"
           RETURNING bus.*
         ), audit AS (
           INSERT INTO "BookingPayment"
             (id, "bookingId", "checkoutId", "businessId", kind, amount, currency,
              method, status, "providerReference", "idempotencyKey", "recordedByUserId",
              metadata, "createdAt", "updatedAt")
           SELECT 'booking_payment_' || gen_random_uuid(), a.id, a."checkoutId", a."businessId",
                  'direct_payment', $2::numeric, 'NGN', $3, 'completed', $4, $5, $6,
                  jsonb_build_object('source', 'business_recorded'), NOW(), NOW()
           FROM amounts a WHERE $7::boolean AND $2::numeric > 0
           UNION ALL
           SELECT 'booking_payment_' || gen_random_uuid(), a.id, a."checkoutId", a."businessId",
                  'wallet_payout', a.wallet_credit, 'NGN', 'wallet', 'completed', NULL,
                  'wallet:' || $5, $6,
                  jsonb_build_object('grossCredit', a.gross_credit, 'debtOffset', a.debt_offset,
                                     'platformFee', a.fee, 'feeShortfall', a.fee_shortfall), NOW(), NOW()
           FROM amounts a WHERE a.wallet_credit > 0
           UNION ALL
           SELECT 'booking_payment_' || gen_random_uuid(), a.id, a."checkoutId", a."businessId",
                  'fee_debt_offset', a.debt_offset, 'NGN', 'wallet', 'completed', NULL,
                  'debt-offset:' || $5, $6,
                  jsonb_build_object('debtBefore', a.debt_before, 'debtAfter', a.debt_after), NOW(), NOW()
           FROM amounts a WHERE a.debt_offset > 0
           UNION ALL
           SELECT 'booking_payment_' || gen_random_uuid(), a.id, a."checkoutId", a."businessId",
                  'fee_debt_accrued', a.fee_shortfall, 'NGN', 'wallet', 'completed', NULL,
                  'fee-shortfall:' || $5, $6,
                  jsonb_build_object('platformFee', a.fee, 'upfront', a.upfront), NOW(), NOW()
           FROM amounts a WHERE a.fee_shortfall > 0
           RETURNING id
         ), ledger AS (
           INSERT INTO "Transaction"
             (id, "userId", type, amount, status, description, "createdAt", "updatedAt")
           SELECT 'transaction_' || gen_random_uuid(), a."ownerId", 'appointment_payment',
                  a.wallet_credit, 'completed',
                  'Booking wallet credit' || CASE WHEN $7::boolean THEN ' after direct payment' ELSE '' END,
                  NOW(), NOW()
           FROM amounts a WHERE a.wallet_credit > 0
         )
         SELECT to_jsonb(b) || jsonb_build_object(
           'walletBalance', bus.balance,
           'feeDebtBalance', bus."feeDebtBalance",
           'availableWithdrawalBalance', GREATEST(bus.balance - bus."feeDebtBalance", 0),
           'platformFeeAmount', a.fee,
           'businessPaymentAmount', a.wallet_credit,
           'grossWalletCredit', a.gross_credit,
           'debtOffsetAmount', a.debt_offset,
           'platformFeeShortfallAmount', a.fee_shortfall,
           'paymentAuditCount', (SELECT COUNT(*) FROM audit)
         ) AS booking
         FROM booking_update b
         JOIN amounts a ON a.id = b.id
         JOIN business_update bus ON bus.id = a."businessId"`,
        [
          input.bookingId,
          input.directAmount,
          input.method,
          input.reference,
          input.idempotencyKey,
          input.recordedByUserId,
          input.isDirect,
          input.finalStatus,
          input.firstFreeBookingsCount,
        ],
      );

      if (rows.length === 0) {
        const replay = await this.findByIdempotencyKey(input.idempotencyKey);
        if (this.isMatchingSettlementReplay(replay, input)) {
          return this.getSettlementResult(input.bookingId);
        }
        throw new ConflictException(
          'Booking is no longer eligible for settlement',
        );
      }
      return this.normalizeSettlement(rows[0].booking);
    } catch (error) {
      if (error?.code === '23505') {
        const replay = await this.findByIdempotencyKey(input.idempotencyKey);
        if (this.isMatchingSettlementReplay(replay, input)) {
          return this.getSettlementResult(input.bookingId);
        }
        throw new ConflictException(
          'Settlement idempotency key was already used',
        );
      }
      throw error;
    }
  }

  async getSettlementResult(bookingId: string): Promise<any> {
    const rows = await this.databaseService.query(
      `SELECT to_jsonb(b) || jsonb_build_object(
         'walletBalance', bus.balance,
         'feeDebtBalance', bus."feeDebtBalance",
         'availableWithdrawalBalance', GREATEST(bus.balance - bus."feeDebtBalance", 0)
       ) AS booking
       FROM "Booking" b JOIN "Business" bus ON bus.id = b."businessId"
       WHERE b.id = $1`,
      [bookingId],
    );
    if (rows.length === 0) throw new NotFoundException('Booking not found');
    return this.normalizeSettlement(rows[0].booking);
  }

  private async requireBooking(bookingId: string): Promise<any> {
    const rows = await this.databaseService.query(
      `SELECT b.*, bus."ownerId", c.status AS "checkoutStatus",
              EXISTS (SELECT 1 FROM "Report" r WHERE r."bookingId" = b.id AND r.status = 'pending')
                AS "hasPendingReport"
       FROM "Booking" b
       JOIN "Business" bus ON bus.id = b."businessId"
       LEFT JOIN "BookingCheckout" c ON c.id = b."checkoutId"
       WHERE b.id = $1`,
      [bookingId],
    );
    if (rows.length === 0) throw new NotFoundException('Booking not found');
    return rows[0];
  }

  private assertBusinessAccess(booking: any, access: SettlementAccess): void {
    const role = access.role?.toLowerCase();
    if (
      booking.ownerId !== access.userId &&
      role !== 'admin' &&
      role !== 'super_admin'
    ) {
      throw new ForbiddenException(
        'Only the business owner or an admin can record payment',
      );
    }
  }

  private isMatchingSettlementReplay(
    replay: any | null,
    input: { bookingId: string; isDirect: boolean },
  ): boolean {
    if (
      !replay ||
      replay.status !== 'completed' ||
      replay.bookingId !== input.bookingId
    ) {
      return false;
    }
    return input.isDirect
      ? replay.kind === 'direct_payment'
      : ['wallet_payout', 'fee_debt_offset', 'fee_debt_accrued'].includes(
          replay.kind,
        );
  }

  private async findByIdempotencyKey(key: string): Promise<any | null> {
    const rows = await this.databaseService.query(
      'SELECT * FROM "BookingPayment" WHERE "idempotencyKey" = $1',
      [key],
    );
    return rows[0] || null;
  }

  private normalizeSettlement(booking: any): any {
    const numericFields = [
      'servicePrice',
      'upfrontAmount',
      'directPaymentAmount',
      'totalRecordedPayment',
      'outstandingAmount',
      'platformFeeAmount',
      'businessPaymentAmount',
      'platformFeeShortfallAmount',
      'grossWalletCredit',
      'debtOffsetAmount',
      'walletBalance',
      'feeDebtBalance',
      'availableWithdrawalBalance',
    ];
    for (const field of numericFields) {
      if (booking[field] !== null && booking[field] !== undefined) {
        booking[field] = Number(booking[field]);
      }
    }
    return booking;
  }

  private async notifySettlement(booking: any, direct: boolean): Promise<void> {
    const title = direct ? 'Full payment recorded' : 'Booking payout completed';
    const body = direct
      ? `Total recorded payment is ₦${Number(booking.totalRecordedPayment).toFixed(2)}. Wallet credit: ₦${Number(booking.businessPaymentAmount).toFixed(2)}.`
      : `Your wallet has been credited ₦${Number(booking.businessPaymentAmount).toFixed(2)}.`;
    await Promise.allSettled([
      this.notificationsService.sendPushNotificationToUser(
        booking.clientId,
        title,
        body,
      ),
      this.notificationsService.sendEmailToUser(booking.clientId, title, body),
    ]);
  }

  private toCents(value: unknown): number {
    return Math.round(Number(value) * 100);
  }
}
