import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { BookingSettlementService } from './booking-settlement.service';
import { RecordDirectPaymentDto } from './dto/record-direct-payment.dto';

const directPayment: RecordDirectPaymentDto = {
  amount: 750,
  method: 'bank_transfer',
  reference: 'bank-ref-1',
  idempotencyKey: '11111111-1111-4111-8111-111111111111',
};

function installmentBooking(overrides: Record<string, unknown> = {}) {
  return {
    id: 'booking_1',
    clientId: 'client_1',
    businessId: 'business_1',
    ownerId: 'business_owner_1',
    status: 'completed',
    paymentStatus: 'installment_balance_pending',
    paymentChannel: 'flutterwave',
    checkoutStatus: 'partially_refunded',
    requiresDirectPayment: true,
    settledAt: null,
    date: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    hasPendingReport: false,
    outstandingAmount: '750.00',
    upfrontAmount: '250.00',
    directPaymentAmount: '0.00',
    servicePrice: '1000.00',
    ...overrides,
  };
}

function settledBooking(overrides: Record<string, unknown> = {}) {
  return {
    ...installmentBooking(),
    paymentStatus: 'paid_to_business',
    settledAt: new Date().toISOString(),
    totalRecordedPayment: '1000.00',
    directPaymentAmount: '750.00',
    outstandingAmount: '0.00',
    platformFeeAmount: '100.00',
    businessPaymentAmount: '150.00',
    platformFeeShortfallAmount: '0.00',
    walletBalance: '150.00',
    feeDebtBalance: '0.00',
    availableWithdrawalBalance: '150.00',
    ...overrides,
  };
}

describe('BookingSettlementService', () => {
  let service: BookingSettlementService;
  let databaseService: { query: jest.Mock };
  let notificationsService: {
    sendPushNotificationToUser: jest.Mock;
    sendEmailToUser: jest.Mock;
  };
  let booking: ReturnType<typeof installmentBooking>;
  let replay: any[];

  beforeEach(() => {
    booking = installmentBooking();
    replay = [];
    databaseService = {
      query: jest.fn().mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT b.*, bus."ownerId", c.status')) {
          return [booking];
        }
        if (sql.includes('WHERE "idempotencyKey" = $1')) {
          return replay;
        }
        if (sql.includes('WITH claimed AS')) {
          return [{ booking: settledBooking() }];
        }
        if (sql.includes('SELECT to_jsonb(b)')) {
          return [{ booking: settledBooking() }];
        }
        throw new Error(`Unexpected query: ${sql}`);
      }),
    };
    notificationsService = {
      sendPushNotificationToUser: jest.fn().mockResolvedValue(undefined),
      sendEmailToUser: jest.fn().mockResolvedValue(undefined),
    };
    service = new BookingSettlementService(
      databaseService as any,
      notificationsService as any,
    );
  });

  it('records the exact direct balance and settles through one atomic statement', async () => {
    const result = await service.recordDirectPayment(
      'booking_1',
      directPayment,
      {
        userId: 'business_owner_1',
        role: 'business',
      },
    );

    expect(result.totalRecordedPayment).toBe(1000);
    expect(result.businessPaymentAmount).toBe(150);
    const settlementCall = databaseService.query.mock.calls.find(([sql]) =>
      sql.includes('WITH claimed AS'),
    );
    expect(settlementCall?.[0]).toContain(
      'ROUND(b."outstandingAmount"::numeric, 2) = ROUND($2::numeric, 2)',
    );
    expect(settlementCall?.[0]).toContain(
      'LEAST(c.gross_credit, c.debt_before)',
    );
    expect(settlementCall?.[0]).toContain('GREATEST(c.fee - c.upfront, 0)');
    expect(settlementCall?.[0]).toContain("'direct_payment'");
    expect(settlementCall?.[0]).toContain("'fee_debt_accrued'");
    expect(settlementCall?.[0]).toContain('RETURNING id');
    expect(settlementCall?.[0]).not.toContain('SELECT c.*, c.fee');
    expect(settlementCall?.[0]).toContain('"upfrontSettledAt"');
    expect(settlementCall?.[1]).toEqual([
      'booking_1',
      750,
      'bank_transfer',
      'bank-ref-1',
      directPayment.idempotencyKey,
      'business_owner_1',
      true,
      'completed',
    ]);
    expect(
      notificationsService.sendPushNotificationToUser,
    ).toHaveBeenCalledWith(
      'client_1',
      'Full payment recorded',
      expect.stringContaining('₦1000.00'),
    );
  });

  it('rejects direct-payment recording by an unrelated user', async () => {
    await expect(
      service.recordDirectPayment('booking_1', directPayment, {
        userId: 'other_user',
        role: 'client',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(
      databaseService.query.mock.calls.some(([sql]) =>
        sql.includes('WITH claimed AS'),
      ),
    ).toBe(false);
  });

  it.each([
    [{ status: 'pending' }, 'must be completed'],
    [{ requiresDirectPayment: false }, 'no direct balance'],
    [{ paymentStatus: 'held_in_escrow' }, 'no direct balance'],
    [{ settledAt: new Date().toISOString() }, 'already been settled'],
    [{ date: new Date().toISOString() }, 'dispute window'],
    [{ hasPendingReport: true }, 'pending reports'],
  ])('rejects an ineligible direct payment: %s', async (override, message) => {
    booking = installmentBooking(override);

    await expect(
      service.recordDirectPayment('booking_1', directPayment, {
        userId: 'business_owner_1',
        role: 'business',
      }),
    ).rejects.toThrow(message);
  });

  it('rejects an amount that differs from the exact outstanding balance', async () => {
    await expect(
      service.recordDirectPayment(
        'booking_1',
        { ...directPayment, amount: 749.99 },
        { userId: 'business_owner_1', role: 'business' },
      ),
    ).rejects.toThrow('exact outstanding balance');
  });

  it('returns the original settlement for a matching idempotency replay', async () => {
    replay = [
      {
        bookingId: 'booking_1',
        kind: 'direct_payment',
        status: 'completed',
      },
    ];

    const result = await service.recordDirectPayment(
      'booking_1',
      directPayment,
      {
        userId: 'business_owner_1',
        role: 'business',
      },
    );

    expect(result.totalRecordedPayment).toBe(1000);
    expect(
      databaseService.query.mock.calls.some(([sql]) =>
        sql.includes('WITH claimed AS'),
      ),
    ).toBe(false);
  });

  it('rejects an idempotency key used by another booking or payment kind', async () => {
    replay = [
      {
        bookingId: 'booking_other',
        kind: 'direct_payment',
        status: 'completed',
      },
    ];

    await expect(
      service.recordDirectPayment('booking_1', directPayment, {
        userId: 'business_owner_1',
        role: 'business',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('allows a valid full-payment sibling booking in a partially refunded checkout', async () => {
    booking = installmentBooking({
      requiresDirectPayment: false,
      paymentStatus: 'held_in_escrow',
      checkoutStatus: 'partially_refunded',
      outstandingAmount: '0.00',
    });

    const result = await service.settleFullPayment('booking_1', {
      userId: 'business_owner_1',
      role: 'business',
    });

    expect(result.totalRecordedPayment).toBe(1000);
    const settlementCall = databaseService.query.mock.calls.find(([sql]) =>
      sql.includes('WITH claimed AS'),
    );
    expect(settlementCall?.[0]).toContain(
      "c.status IN ('paid', 'partially_refunded')",
    );
  });

  it('rejects full settlement when the checkout is not verified', async () => {
    booking = installmentBooking({
      requiresDirectPayment: false,
      paymentStatus: 'held_in_escrow',
      checkoutStatus: 'refunded',
      outstandingAmount: '0.00',
    });

    await expect(
      service.settleFullPayment('booking_1', {
        userId: 'business_owner_1',
        role: 'business',
      }),
    ).rejects.toThrow('has not been verified');
  });

  it('reports a conflict when the atomic settlement cannot claim the booking', async () => {
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT b.*, bus."ownerId", c.status')) return [booking];
      if (sql.includes('WHERE "idempotencyKey" = $1')) return [];
      if (sql.includes('WITH claimed AS')) return [];
      throw new Error(`Unexpected query: ${sql}`);
    });

    await expect(
      service.recordDirectPayment('booking_1', directPayment, {
        userId: 'business_owner_1',
        role: 'business',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('uses the stored effective price for gateway settlement instead of address text', async () => {
    booking = installmentBooking({
      requiresDirectPayment: false,
      paymentStatus: 'held_in_escrow',
      checkoutStatus: 'paid',
      outstandingAmount: '0.00',
      notes: 'Customer Contact: Address: home office complex',
      serviceHomeServicePrice: '2000.00',
      serviceOnSitePrice: '3000.00',
    });

    await service.settleFullPayment('booking_1', {
      userId: 'business_owner_1',
      role: 'business',
    });

    const settlementCall = databaseService.query.mock.calls.find(([sql]) =>
      sql.includes('WITH claimed AS'),
    );
    expect(settlementCall?.[0]).toContain(
      'CASE WHEN b."paymentChannel" = \'flutterwave\'\n                    THEN ROUND(b."servicePrice"::numeric, 2)',
    );
  });

  it.each([
    [
      {
        bookingId: 'booking_other',
        kind: 'direct_payment',
        status: 'completed',
      },
      'another booking',
    ],
    [
      { bookingId: 'booking_1', kind: 'wallet_payout', status: 'completed' },
      'another payment kind',
    ],
  ])('rejects a post-claim replay owned by %s', async (replayRow) => {
    let replayLookups = 0;
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT b.*, bus."ownerId", c.status')) return [booking];
      if (sql.includes('WHERE "idempotencyKey" = $1')) {
        return replayLookups++ === 0 ? [] : [replayRow];
      }
      if (sql.includes('WITH claimed AS')) return [];
      throw new Error(`Unexpected query: ${sql}`);
    });

    await expect(
      service.recordDirectPayment('booking_1', directPayment, {
        userId: 'business_owner_1',
        role: 'business',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects a unique-violation replay owned by another booking', async () => {
    let replayLookups = 0;
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT b.*, bus."ownerId", c.status')) return [booking];
      if (sql.includes('WHERE "idempotencyKey" = $1')) {
        return replayLookups++ === 0
          ? []
          : [
              {
                bookingId: 'booking_other',
                kind: 'direct_payment',
                status: 'completed',
              },
            ];
      }
      if (sql.includes('WITH claimed AS')) {
        throw Object.assign(new Error('duplicate key'), { code: '23505' });
      }
      throw new Error(`Unexpected query: ${sql}`);
    });

    await expect(
      service.recordDirectPayment('booking_1', directPayment, {
        userId: 'business_owner_1',
        role: 'business',
      }),
    ).rejects.toThrow('Settlement idempotency key was already used');
  });
});
