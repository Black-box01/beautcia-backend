import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

export interface SlotInfo {
  startTime: Date;
  endTime: Date;
  isBooked: boolean;
  duration: number; // in minutes
  label: string;
}

function formatTime(date: Date): string {
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export interface PaymentRecordFilters {
  kind?: string;
  status?: string;
  bookingId?: string;
  businessId?: string;
  clientId?: string;
  pendingRefunds?: boolean;
  outstandingBalances?: boolean;
  feeDebt?: boolean;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

@Injectable()
export class BookingPaymentQueryService {
  constructor(private readonly databaseService: DatabaseService) {}

  async getBookingPayments(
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
      throw new ForbiddenException('You cannot view payments for this booking');
    }
    const records = await this.databaseService.query(
      `SELECT p.*, u.name AS "recordedByName"
       FROM "BookingPayment" p
       LEFT JOIN "User" u ON u.id = p."recordedByUserId"
       WHERE p."bookingId" = $1
       ORDER BY p."createdAt" ASC, p.id ASC`,
      [bookingId],
    );
    return {
      booking: this.normalizeBooking(booking),
      records: records.map((record) => this.normalizeRecord(record)),
    };
  }

  async listRecords(filters: PaymentRecordFilters): Promise<any> {
    const conditions: string[] = [];
    const params: any[] = [];
    const add = (condition: string, value: any) => {
      params.push(value);
      conditions.push(condition.replace('?', `$${params.length}`));
    };

    if (filters.kind) add('p.kind = ?', filters.kind);
    if (filters.status) add('p.status = ?', filters.status);
    if (filters.bookingId) add('p."bookingId" = ?', filters.bookingId);
    if (filters.businessId) add('p."businessId" = ?', filters.businessId);
    if (filters.clientId) add('b."clientId" = ?', filters.clientId);
    if (filters.pendingRefunds) {
      conditions.push(`p.kind IN ('gateway_refund', 'direct_refund')
        AND (p.status IN ('pending', 'processing')
          OR (p.kind = 'gateway_refund'
            AND (p.status = 'failed'
              OR COALESCE((p.metadata->>'reconciliationRequired')::boolean, FALSE))))`);
    }
    if (filters.outstandingBalances) {
      conditions.push(`b."requiresDirectPayment" = TRUE
        AND b."outstandingAmount" > 0
        AND b.status IN ('pending', 'confirmed', 'in-progress', 'completed', 'paid', 'no-show')
        AND b."paymentStatus" IN ('held_in_escrow', 'installment_balance_pending')`);
    }
    if (filters.feeDebt) {
      conditions.push(`bus."feeDebtBalance" > 0`);
    }
    if (filters.from) add('p."createdAt" >= ?', new Date(filters.from));
    if (filters.to) add('p."createdAt" <= ?', new Date(filters.to));

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const page = Math.max(1, Number(filters.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(filters.limit) || 25));
    const rows = await this.databaseService.query(
      `SELECT p.*, b."clientId", b."serviceId", b."outstandingAmount",
              u.name AS "clientName", u.email AS "clientEmail",
              bus.name AS "businessName", bus."feeDebtBalance",
              s.name AS "serviceName", actor.name AS "recordedByName"
       FROM "BookingPayment" p
       JOIN "Booking" b ON b.id = p."bookingId"
       JOIN "User" u ON u.id = b."clientId"
       JOIN "Business" bus ON bus.id = b."businessId"
       LEFT JOIN "Service" s ON s.id = b."serviceId"
       LEFT JOIN "User" actor ON actor.id = p."recordedByUserId"
       ${where}
       ORDER BY p."createdAt" DESC, p.id DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    const countRows = await this.databaseService.query(
      `SELECT COUNT(*) AS count
       FROM "BookingPayment" p
       JOIN "Booking" b ON b.id = p."bookingId"
       JOIN "Business" bus ON bus.id = b."businessId"
       ${where}`,
      params,
    );
    return {
      records: rows.map((record) => this.normalizeRecord(record)),
      pagination: {
        page,
        limit,
        total: Number(countRows[0]?.count || 0),
        totalPages: Math.ceil(Number(countRows[0]?.count || 0) / limit),
      },
    };
  }

  async getBusinessSummary(
    businessId: string,
    userId: string,
    role?: string,
  ): Promise<any> {
    const rows = await this.databaseService.query(
      `SELECT bus.id, bus.name, bus.balance, bus."feeDebtBalance", bus."ownerId",
              GREATEST(bus.balance - bus."feeDebtBalance", 0) AS "availableWithdrawalBalance",
              COALESCE(SUM(b."outstandingAmount") FILTER (
                WHERE b."requiresDirectPayment" = TRUE
                  AND b.status IN ('pending', 'confirmed', 'in-progress', 'completed', 'paid', 'no-show')
                  AND b."paymentStatus" IN ('held_in_escrow', 'installment_balance_pending')
                  AND b."outstandingAmount" > 0
              ), 0) AS "outstandingCustomerBalance"
       FROM "Business" bus LEFT JOIN "Booking" b ON b."businessId" = bus.id
       WHERE bus.id = $1 GROUP BY bus.id`,
      [businessId],
    );
    if (rows.length === 0) throw new NotFoundException('Business not found');
    const normalizedRole = role?.toLowerCase();
    if (
      rows[0].ownerId !== userId &&
      normalizedRole !== 'admin' &&
      normalizedRole !== 'super_admin'
    ) {
      throw new ForbiddenException(
        'You cannot view this business payment summary',
      );
    }
    const transactions = await this.databaseService.query(
      `SELECT id, amount, type, status, description, "createdAt"
       FROM "Transaction" WHERE "userId" = $1
         AND type IN ('appointment_payment', 'appointment_payment_reversal', 'withdrawal', 'cancellation_refund')
       ORDER BY "createdAt" DESC LIMIT 100`,
      [rows[0].ownerId],
    );
    return {
      ...this.normalizeBusiness(rows[0]),
      transactions: transactions.map((transaction) => ({
        ...transaction,
        amount: Number(transaction.amount),
      })),
    };
  }

  async getAvailableSlots(
    date: string,
    businessId: string,
  ): Promise<SlotInfo[]> {
    const result = await this.databaseService.query(
      `SELECT 
        b.id,
        b.date,
        b.status,
        b."paymentStatus",
        b."startTime",
        b."endTime",
        EXTRACT('epoch' FROM (b."endTime" - b."startTime")) / 60 as "durationMinutes"
       FROM "Booking" b
       WHERE b."businessId" = $2
       AND b.date = $1
       AND b.status IN ('pending', 'confirmed', 'in-progress')
       ORDER BY b."startTime"`,
      [date, businessId],
    );

    const slots: SlotInfo[] = result.map((row: any) => ({
      startTime: new Date(row.startTime),
      endTime: new Date(row.endTime),
      isBooked: true,
      duration: parseInt(row.durationMinutes) || 58,
      label: `${formatTime(new Date(row.startTime))} - ${formatTime(new Date(row.endTime))} (Booked - ${parseInt(row.durationMinutes) || 58} min)`
    }));

    return slots;
  }

  private async requireBooking(bookingId: string): Promise<any> {
    const rows = await this.databaseService.query(
      `SELECT b.*, bus."ownerId", c.status AS "checkoutStatus",
              c."gatewayReference" AS "gatewayReference",
              c."gatewayTransactionId" AS "gatewayTransactionId"
       FROM "Booking" b
       JOIN "Business" bus ON bus.id = b."businessId"
       LEFT JOIN "BookingCheckout" c ON c.id = b."checkoutId"
       WHERE b.id = $1`,
      [bookingId],
    );
    if (rows.length === 0) throw new NotFoundException('Booking not found');
    return rows[0];
  }

  private normalizeRecord(record: any): any {
    return {
      ...record,
      amount: Number(record.amount),
      outstandingAmount:
        record.outstandingAmount == null
          ? undefined
          : Number(record.outstandingAmount),
      feeDebtBalance:
        record.feeDebtBalance == null
          ? undefined
          : Number(record.feeDebtBalance),
    };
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
      'businessPaymentAmount',
      'grossWalletCredit',
      'debtOffsetAmount',
      'platformFeeShortfallAmount',
      'gatewayRefundAmount',
      'directRefundDueAmount',
      'directRefundRecordedAmount',
      'approvedRefundAmount',
      'cancellationFee',
      'refundAmount',
    ];
    for (const field of fields) {
      if (booking[field] != null) booking[field] = Number(booking[field]);
    }
    return booking;
  }

  private normalizeBusiness(business: any): any {
    return {
      ...business,
      balance: Number(business.balance || 0),
      feeDebtBalance: Number(business.feeDebtBalance || 0),
      availableWithdrawalBalance: Number(
        business.availableWithdrawalBalance || 0,
      ),
      outstandingCustomerBalance: Number(
        business.outstandingCustomerBalance || 0,
      ),
    };
  }
}
