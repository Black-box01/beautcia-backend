import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { BookingRefundService } from './booking-refund.service';
import { RecordDirectRefundDto } from './dto/record-direct-payment.dto';

const directRefund: RecordDirectRefundDto = {
  method: 'bank_transfer',
  reference: 'direct-refund-ref-1',
  idempotencyKey: '11111111-1111-4111-8111-111111111111',
};

function settledGatewayBooking(overrides: Record<string, unknown> = {}) {
  return {
    id: 'booking_1',
    clientId: 'client_1',
    businessId: 'business_1',
    ownerId: 'business_owner_1',
    status: 'completed',
    date: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
    paymentChannel: 'flutterwave',
    paymentStatus: 'paid_to_business',
    settledAt: new Date().toISOString(),
    servicePrice: '1000.00',
    platformFeeRate: '10.00',
    upfrontAmount: '250.00',
    platformFeeAmount: '100.00',
    businessPaymentAmount: '150.00',
    directRefundDueAmount: '0.00',
    directRefundRecordedAmount: '0.00',
    walletBalance: '150.00',
    feeDebtBalance: '0.00',
    paidBookingCount: 3,
    ...overrides,
  };
}

function refundPendingBooking(overrides: Record<string, unknown> = {}) {
  return settledGatewayBooking({
    paymentStatus: 'refund_pending',
    directRefundDueAmount: '650.00',
    ...overrides,
  });
}

describe('BookingRefundService', () => {
  let service: BookingRefundService;
  let databaseService: { query: jest.Mock };
  let notificationsService: { sendPushNotificationToUser: jest.Mock };
  let platformSettingsService: { getCompanyProfitPercentage: jest.Mock };
  let booking: ReturnType<typeof settledGatewayBooking>;
  let replay: any[];

  beforeEach(() => {
    booking = settledGatewayBooking();
    replay = [];
    databaseService = {
      query: jest.fn().mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT b.*, bus."ownerId"')) return [booking];
        if (sql.includes('WHERE "idempotencyKey" = $1')) return replay;
        throw new Error(`Unexpected query: ${sql}`);
      }),
    };
    notificationsService = {
      sendPushNotificationToUser: jest.fn().mockResolvedValue(undefined),
    };
    platformSettingsService = {
      getCompanyProfitPercentage: jest.fn().mockResolvedValue(12.5),
    };
    service = new BookingRefundService(
      databaseService as any,
      notificationsService as any,
      platformSettingsService as any,
    );
  });

  it('quotes the capped gateway cancellation fee and original-method refund', async () => {
    booking = settledGatewayBooking({
      status: 'pending',
      paymentStatus: 'held_in_escrow',
      settledAt: null,
    });

    const quote = await service.getCancellationQuote(
      'booking_1',
      'client_1',
      'client',
    );

    expect(quote).toMatchObject({
      eligible: true,
      servicePrice: 1000,
      platformFeeRate: 10,
      fullBookingFee: 100,
      cancellationFee: 100,
      refundAmount: 150,
      refundDestination: 'gateway',
      feeWaived: false,
    });
  });

  it('quotes gateway cancellations from the stored price instead of address text', async () => {
    booking = settledGatewayBooking({
      status: 'pending',
      paymentStatus: 'held_in_escrow',
      settledAt: null,
      notes: 'Customer Contact: Address: home office complex',
      serviceHomeServicePrice: '2000.00',
      serviceOnSitePrice: '3000.00',
    });

    const quote = await service.getCancellationQuote(
      'booking_1',
      'client_1',
      'client',
    );

    expect(quote.servicePrice).toBe(1000);
    expect(quote.fullBookingFee).toBe(100);
    expect(quote.refundAmount).toBe(150);
  });

  it('caps a high gateway cancellation fee at the upfront amount', async () => {
    booking = settledGatewayBooking({
      status: 'pending',
      paymentStatus: 'held_in_escrow',
      settledAt: null,
      platformFeeRate: '60.00',
    });

    const quote = await service.getCancellationQuote(
      'booking_1',
      'client_1',
      'client',
    );

    expect(quote.cancellationFee).toBe(250);
    expect(quote.refundAmount).toBe(0);
  });

  it('applies the first-three fee waiver to gateway cancellation quotes', async () => {
    booking = settledGatewayBooking({
      status: 'pending',
      paymentStatus: 'held_in_escrow',
      settledAt: null,
      paidBookingCount: 2,
    });

    const quote = await service.getCancellationQuote(
      'booking_1',
      'client_1',
      'client',
    );

    expect(quote.feeWaived).toBe(true);
    expect(quote.cancellationFee).toBe(0);
    expect(quote.refundAmount).toBe(250);
  });

  it('does not quote a fee or refund for an unpaid awaiting checkout', async () => {
    booking = settledGatewayBooking({
      status: 'awaiting_payment',
      paymentStatus: 'awaiting_payment',
      settledAt: null,
    });

    const quote = await service.getCancellationQuote(
      'booking_1',
      'client_1',
      'client',
    );

    expect(quote.cancellationFee).toBe(0);
    expect(quote.refundAmount).toBe(0);
    expect(quote.refundDestination).toBe('none');
  });

  it('quotes legacy wallet cancellations using the configured fallback rate', async () => {
    booking = settledGatewayBooking({
      status: 'pending',
      paymentChannel: 'legacy',
      paymentStatus: 'held_in_escrow',
      settledAt: null,
      platformFeeRate: null,
      upfrontAmount: null,
    });

    const quote = await service.getCancellationQuote(
      'booking_1',
      'client_1',
      'client',
    );

    expect(
      platformSettingsService.getCompanyProfitPercentage,
    ).toHaveBeenCalled();
    expect(quote.cancellationFee).toBe(125);
    expect(quote.refundAmount).toBe(875);
    expect(quote.refundDestination).toBe('wallet');
  });

  it('rejects cancellation quotes inside the 24-hour restriction', async () => {
    booking = settledGatewayBooking({
      status: 'pending',
      paymentStatus: 'held_in_escrow',
      settledAt: null,
      date: new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString(),
    });

    const quote = await service.getCancellationQuote(
      'booking_1',
      'client_1',
      'client',
    );

    expect(quote.eligible).toBe(false);
    expect(quote.reason).toContain('24 hours');
  });

  it('rejects cancellation quotes for unrelated users', async () => {
    await expect(
      service.getCancellationQuote('booking_1', 'other_user', 'client'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('requires a non-blank direct refund reference before any database access', async () => {
    await expect(
      service.recordDirectRefund(
        'booking_1',
        { ...directRefund, reference: '   ' },
        'business_owner_1',
        'business',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(databaseService.query).not.toHaveBeenCalled();
  });

  it('rejects a direct refund recorded by an unrelated user', async () => {
    booking = refundPendingBooking({ ownerId: 'another_owner' });

    await expect(
      service.recordDirectRefund(
        'booking_1',
        directRefund,
        'other_user',
        'business',
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(
      databaseService.query.mock.calls.some(([sql]) =>
        sql.includes('WITH claimed AS'),
      ),
    ).toBe(false);
  });

  it.each([
    [
      { paymentStatus: 'paid_to_business' },
      'No direct refund is currently due',
    ],
    [{ directRefundDueAmount: '0.00' }, 'No direct refund is currently due'],
    [
      { directRefundRecordedAmount: '650.00' },
      'No direct refund is currently due',
    ],
  ])(
    'rejects a booking without an open direct refund obligation: %s',
    async (override, message) => {
      booking = refundPendingBooking(override);

      await expect(
        service.recordDirectRefund(
          'booking_1',
          directRefund,
          'business_owner_1',
          'business',
        ),
      ).rejects.toThrow(message);
    },
  );

  it('records the direct refund reference and waits for pending gateway refunds', async () => {
    booking = refundPendingBooking();
    const refunded = refundPendingBooking({
      paymentStatus: 'refunded',
      directRefundRecordedAmount: '650.00',
      refundProcessed: true,
    });
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT b.*, bus."ownerId"')) return [booking];
      if (sql.includes('WHERE "idempotencyKey" = $1')) return [];
      if (sql.includes('WITH claimed AS')) return [{ booking: refunded }];
      throw new Error(`Unexpected query: ${sql}`);
    });

    const result = await service.recordDirectRefund(
      'booking_1',
      directRefund,
      'business_owner_1',
      'business',
    );

    expect(result.paymentStatus).toBe('refunded');
    expect(result.directRefundRecordedAmount).toBe(650);
    const mutation = databaseService.query.mock.calls.find(([sql]) =>
      sql.includes('WITH claimed AS'),
    );
    expect(mutation?.[0]).toContain(
      "p.kind = 'direct_refund' AND p.status = 'pending'",
    );
    expect(mutation?.[0]).toContain(
      'FROM claimed c JOIN recorded r ON r."bookingId" = c.id',
    );
    expect(mutation?.[0]).toContain("p.kind = 'gateway_refund'");
    expect(mutation?.[0]).toContain(
      "p.status IN ('pending', 'processing', 'failed')",
    );
    expect(mutation?.[0]).toContain('reconciliationRequired');
    expect(mutation?.[1]).toEqual([
      'booking_1',
      directRefund.method,
      directRefund.reference,
      directRefund.idempotencyKey,
      'business_owner_1',
    ]);
  });

  it('returns the original booking for a matching direct-refund replay', async () => {
    booking = refundPendingBooking({
      paymentStatus: 'refunded',
      directRefundRecordedAmount: '650.00',
    });
    replay = [
      { bookingId: 'booking_1', kind: 'direct_refund', status: 'completed' },
    ];
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT b.*, bus."ownerId"')) return [booking];
      if (sql.includes('WHERE "idempotencyKey" = $1')) return replay;
      if (sql.includes('SELECT * FROM "Booking"')) return [booking];
      throw new Error(`Unexpected query: ${sql}`);
    });

    const result = await service.recordDirectRefund(
      'booking_1',
      directRefund,
      'business_owner_1',
      'business',
    );

    expect(result.paymentStatus).toBe('refunded');
    expect(
      databaseService.query.mock.calls.some(([sql]) =>
        sql.includes('WITH claimed AS'),
      ),
    ).toBe(false);
  });

  it('rejects a direct-refund idempotency key used by another action', async () => {
    booking = refundPendingBooking();
    replay = [
      {
        bookingId: 'booking_other',
        kind: 'direct_refund',
        status: 'completed',
      },
    ];

    await expect(
      service.recordDirectRefund(
        'booking_1',
        directRefund,
        'business_owner_1',
        'business',
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('creates the approved gateway/direct split and wallet reversal atomically', async () => {
    booking = settledGatewayBooking({
      notes: 'Customer Contact: Address: home office complex',
      serviceHomeServicePrice: '2000.00',
      serviceOnSitePrice: '3000.00',
    });
    const split = settledGatewayBooking({
      paymentStatus: 'refund_pending',
      approvedRefundAmount: '900.00',
      gatewayRefundDueAmount: '250.00',
      directRefundDueAmount: '650.00',
      walletReversalAmount: '150.00',
      refundDebtAmount: '0.00',
      walletBalance: '0.00',
    });
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT b.*, bus."ownerId"')) return [booking];
      if (sql.includes('WITH claimed AS')) return [{ booking: split }];
      throw new Error(`Unexpected query: ${sql}`);
    });

    const result = await service.createPostServiceRefund(
      'booking_1',
      'admin_1',
    );

    expect(result.approvedRefundAmount).toBe(900);
    expect(result.gatewayRefundDueAmount).toBe(250);
    expect(result.directRefundDueAmount).toBe(650);
    expect(result.walletReversalAmount).toBe(150);
    const mutation = databaseService.query.mock.calls.find(([sql]) =>
      sql.includes('WITH claimed AS'),
    );
    expect(mutation?.[0]).toContain(
      'ROUND(b."servicePrice"::numeric, 2) AS "effectivePrice"',
    );
    expect(mutation?.[0]).not.toContain('LOWER(COALESCE(b.notes');
    expect(mutation?.[0]).toContain(
      'c."effectivePrice" - c."platformFeeAmount" AS approved_refund',
    );
    expect(mutation?.[0]).toContain(
      'LEAST(c."upfrontAmount", c."effectivePrice" - c."platformFeeAmount") AS gateway_refund',
    );
    expect(mutation?.[0]).toContain(
      'GREATEST(c."effectivePrice" - c."platformFeeAmount" - c."upfrontAmount", 0) AS direct_refund',
    );
    expect(mutation?.[0]).toContain("'wallet_payout_reversal'");
    expect(mutation?.[0]).toContain("'refund_debt_accrued'");
    expect(mutation?.[1]).toEqual(['booking_1', 'admin_1']);
    expect(
      notificationsService.sendPushNotificationToUser,
    ).toHaveBeenCalledWith(
      'client_1',
      'Booking refund update',
      expect.stringContaining('original payment method'),
    );
  });

  it('accrues uncovered wallet reversal and gateway funding debt', async () => {
    booking = settledGatewayBooking({ walletBalance: '50.00' });
    const split = settledGatewayBooking({
      paymentStatus: 'refund_pending',
      approvedRefundAmount: '900.00',
      gatewayRefundDueAmount: '250.00',
      directRefundDueAmount: '650.00',
      walletReversalAmount: '50.00',
      refundDebtAmount: '300.00',
      walletBalance: '0.00',
      feeDebtBalance: '300.00',
    });
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT b.*, bus."ownerId"')) return [booking];
      if (sql.includes('WITH claimed AS')) return [{ booking: split }];
      throw new Error(`Unexpected query: ${sql}`);
    });

    const result = await service.createPostServiceRefund(
      'booking_1',
      'admin_1',
    );

    expect(result.walletReversalAmount).toBe(50);
    expect(result.refundDebtAmount).toBe(300);
    const mutation = databaseService.query.mock.calls.find(([sql]) =>
      sql.includes('WITH claimed AS'),
    );
    expect(mutation?.[0]).toContain(
      'c.recorded_credit - c.reversal AS uncovered_reversal',
    );
    expect(mutation?.[0]).toContain(
      'GREATEST(c.gateway_refund - c.reversal, 0) AS refund_funding_debt',
    );
    expect(mutation?.[0]).toContain(
      'c.recorded_credit - c.reversal + GREATEST(c.gateway_refund - c.reversal, 0) AS debt_add',
    );
  });

  it('rejects split refunds for unsettled or non-gateway bookings', async () => {
    booking = settledGatewayBooking({ paymentChannel: 'wallet' });

    await expect(service.createPostServiceRefund('booking_1')).rejects.toThrow(
      'Only settled gateway bookings',
    );
    expect(
      databaseService.query.mock.calls.some(([sql]) =>
        sql.includes('WITH claimed AS'),
      ),
    ).toBe(false);
  });

  it('rejects a second post-service refund obligation', async () => {
    booking = settledGatewayBooking({ directRefundDueAmount: '650.00' });

    await expect(
      service.createPostServiceRefund('booking_1'),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('caps a client cancellation fee at the captured upfront amount', async () => {
    booking = settledGatewayBooking({
      status: 'pending',
      paymentStatus: 'held_in_escrow',
      settledAt: null,
      notes: 'Customer Contact: Address: home office complex',
      serviceHomeServicePrice: '2000.00',
      serviceOnSitePrice: '3000.00',
    });
    const cancelled = settledGatewayBooking({
      status: 'cancelled',
      paymentStatus: 'refund_pending',
      settledAt: null,
      refundAmount: '150.00',
      cancellationFee: '100.00',
    });
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT b.*, bus."ownerId"')) return [booking];
      if (sql.includes('WITH priced AS')) return [{ booking: cancelled }];
      throw new Error(`Unexpected query: ${sql}`);
    });

    const result = await service.cancelGatewayBooking(
      'booking_1',
      'client_cancel',
    );

    expect(result.refundAmount).toBe(150);
    const mutation = databaseService.query.mock.calls.find(([sql]) =>
      sql.includes('WITH priced AS'),
    );
    expect(mutation?.[0]).toContain(
      'ROUND(b."servicePrice"::numeric, 2) AS "effectivePrice"',
    );
    expect(mutation?.[0]).not.toContain('LOWER(COALESCE(b.notes');
    expect(mutation?.[0]).toContain(
      'ROUND(p."effectivePrice" * p."platformFeeRate" / 100, 2)',
    );
    expect(mutation?.[0]).toContain("'gateway_refund'");
    expect(mutation?.[0]).toContain(
      'WHERE b."paymentStatus" = \'refund_pending\' AND b."refundAmount" > 0',
    );
  });

  it('does not create a provider refund for an unpaid awaiting booking', async () => {
    booking = settledGatewayBooking({
      status: 'awaiting_payment',
      paymentStatus: 'awaiting_payment',
      settledAt: null,
    });
    const cancelled = settledGatewayBooking({
      status: 'expired',
      paymentStatus: 'awaiting_payment',
      settledAt: null,
      refundAmount: '0.00',
      refundProcessed: true,
    });
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT b.*, bus."ownerId"')) return [booking];
      if (sql.includes('WITH priced AS')) return [{ booking: cancelled }];
      throw new Error(`Unexpected query: ${sql}`);
    });

    const result = await service.cancelGatewayBooking('booking_1', 'expired');

    expect(result.refundAmount).toBe(0);
    const mutation = databaseService.query.mock.calls.find(([sql]) =>
      sql.includes('WITH priced AS'),
    );
    expect(mutation?.[0]).toContain(
      "WHEN b.\"paymentStatus\" = 'awaiting_payment' THEN 'awaiting_payment'",
    );
    expect(mutation?.[0]).toContain(
      'WHERE b."paymentStatus" = \'refund_pending\' AND b."refundAmount" > 0',
    );
  });

  it('finalizes gateway refunds only within booking and checkout caps', async () => {
    const payment = { id: 'payment_1', status: 'completed', amount: '250.00' };
    const refunded = settledGatewayBooking({
      paymentStatus: 'refunded',
      gatewayRefundAmount: '250.00',
      refundProcessed: true,
    });
    databaseService.query.mockResolvedValue([{ payment, booking: refunded }]);

    const result = await service.finalizeGatewayRefund(
      'payment_1',
      'flw-refund-1',
    );

    expect(result.payment).toBe(payment);
    const mutation = databaseService.query.mock.calls[0];
    expect(mutation[0]).toContain('AND p.amount > 0');
    expect(mutation[0]).toContain(
      'SELECT b."upfrontAmount" FROM "Booking" b WHERE b.id = p."bookingId"',
    );
    expect(mutation[0]).toContain(
      'SELECT SUM(other.amount) FROM "BookingPayment" other',
    );
    expect(mutation[0]).toContain(
      'SELECT c."upfrontAmount" FROM "BookingCheckout" c WHERE c.id = p."checkoutId"',
    );
    expect(mutation[0]).toContain(
      "c.status IN ('paid', 'partially_refunded', 'refunded', 'failed')",
    );
    expect(mutation[0]).toContain('c."gatewayTransactionId" IS NOT NULL');
    expect(mutation[0]).toContain(
      "'reconciliationRequired', FALSE, 'confirmedAt', NOW()",
    );
    expect(mutation[1]).toEqual(['payment_1', 'flw-refund-1']);
  });

  it('treats an already completed gateway refund as an idempotent replay', async () => {
    const payment = { id: 'payment_1', status: 'completed', amount: '250.00' };
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes('WITH claimed AS')) return [];
      if (sql.includes('SELECT * FROM "BookingPayment"')) return [payment];
      throw new Error(`Unexpected query: ${sql}`);
    });

    await expect(
      service.finalizeGatewayRefund('payment_1', 'flw-refund-1'),
    ).resolves.toBe(payment);
  });

  it('rejects gateway refunds still requiring reconciliation', async () => {
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes('WITH claimed AS')) return [];
      if (sql.includes('SELECT * FROM "BookingPayment"')) {
        return [
          {
            id: 'payment_1',
            status: 'failed',
            metadata: { reconciliationRequired: true },
          },
        ];
      }
      throw new Error(`Unexpected query: ${sql}`);
    });

    await expect(
      service.finalizeGatewayRefund('payment_1', 'flw-refund-1'),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
