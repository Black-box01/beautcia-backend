import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { BookingPaymentQueryService } from './booking-payment-query.service';

function bookingProjection(overrides: Record<string, unknown> = {}) {
  return {
    id: 'booking_1',
    clientId: 'client_1',
    businessId: 'business_1',
    ownerId: 'business_owner_1',
    checkoutStatus: 'paid',
    servicePrice: '1000.00',
    upfrontAmount: '250.00',
    directPaymentAmount: '0.00',
    totalRecordedPayment: '250.00',
    outstandingAmount: '750.00',
    platformFeeRate: '10.00',
    ...overrides,
  };
}

describe('BookingPaymentQueryService', () => {
  let service: BookingPaymentQueryService;
  let databaseService: { query: jest.Mock };

  beforeEach(() => {
    databaseService = { query: jest.fn() };
    service = new BookingPaymentQueryService(databaseService as any);
  });

  it.each([
    ['client_1', 'client'],
    ['business_owner_1', 'business'],
    ['admin_1', 'admin'],
    ['admin_1', 'super_admin'],
  ])(
    'allows an authorized booking payment projection for %s',
    async (userId, role) => {
      databaseService.query.mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT b.*, bus."ownerId"'))
          return [bookingProjection()];
        if (sql.includes('FROM "BookingPayment" p')) {
          return [
            { id: 'payment_1', amount: '250.00', recordedByName: 'System' },
          ];
        }
        throw new Error(`Unexpected query: ${sql}`);
      });

      const result = await service.getBookingPayments(
        'booking_1',
        userId,
        role,
      );

      expect(result.booking.totalRecordedPayment).toBe(250);
      expect(result.booking.outstandingAmount).toBe(750);
      expect(result.records[0].amount).toBe(250);
    },
  );

  it('rejects an unrelated user before loading payment records', async () => {
    databaseService.query.mockResolvedValue([bookingProjection()]);

    await expect(
      service.getBookingPayments('booking_1', 'other_user', 'client'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(databaseService.query).toHaveBeenCalledTimes(1);
  });

  it('filters outstanding balances to active installment bookings', async () => {
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT COUNT(*)')) return [{ count: '41' }];
      return [
        {
          id: 'payment_1',
          amount: '250.00',
          outstandingAmount: '750.00',
          feeDebtBalance: '125.00',
        },
      ];
    });

    const result = await service.listRecords({
      outstandingBalances: true,
      feeDebt: true,
      pendingRefunds: false,
      page: 2,
      limit: 500,
    });

    const listCall = databaseService.query.mock.calls[0];
    expect(listCall[0]).toContain('b."requiresDirectPayment" = TRUE');
    expect(listCall[0]).toContain(
      "b.status IN ('pending', 'confirmed', 'in-progress', 'completed', 'paid', 'no-show')",
    );
    expect(listCall[0]).toContain(
      "b.\"paymentStatus\" IN ('held_in_escrow', 'installment_balance_pending')",
    );
    expect(listCall[0]).toContain('bus."feeDebtBalance" > 0');
    expect(listCall[1]).toEqual([100, 100]);
    expect(result.records[0].outstandingAmount).toBe(750);
    expect(result.records[0].feeDebtBalance).toBe(125);
    expect(result.pagination).toEqual({
      page: 2,
      limit: 100,
      total: 41,
      totalPages: 1,
    });
  });

  it('filters pending gateway and direct refunds and uses payment timestamps', async () => {
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT COUNT(*)')) return [{ count: '1' }];
      return [];
    });

    await service.listRecords({
      pendingRefunds: true,
      kind: 'gateway_refund',
      status: 'processing',
      from: '2030-01-01T00:00:00.000Z',
      to: '2030-01-31T23:59:59.999Z',
    });

    const listCall = databaseService.query.mock.calls[0];
    expect(listCall[0]).toContain(
      "p.kind IN ('gateway_refund', 'direct_refund')",
    );
    expect(listCall[0]).toContain("p.status IN ('pending', 'processing')");
    expect(listCall[0]).toContain("p.kind = 'gateway_refund'");
    expect(listCall[0]).toContain("p.status = 'failed'");
    expect(listCall[0]).toContain('reconciliationRequired');
    expect(listCall[0]).toContain('p.kind = $1');
    expect(listCall[0]).toContain('p.status = $2');
    expect(listCall[0]).toContain('p."createdAt" >= $3');
    expect(listCall[0]).toContain('p."createdAt" <= $4');
    expect(listCall[1].slice(0, 4)).toEqual([
      'gateway_refund',
      'processing',
      new Date('2030-01-01T00:00:00.000Z'),
      new Date('2030-01-31T23:59:59.999Z'),
    ]);
  });

  it('returns normalized wallet debt and active outstanding balances for the owner', async () => {
    databaseService.query.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM "Business" bus LEFT JOIN "Booking"')) {
        return [
          {
            id: 'business_1',
            name: 'Beauty Business',
            ownerId: 'business_owner_1',
            balance: '500.00',
            feeDebtBalance: '125.00',
            availableWithdrawalBalance: '375.00',
            outstandingCustomerBalance: '750.00',
          },
        ];
      }
      if (sql.includes('FROM "Transaction"')) {
        return [
          {
            id: 'transaction_1',
            amount: '150.00',
            type: 'appointment_payment',
          },
        ];
      }
      throw new Error(`Unexpected query: ${sql}`);
    });

    const result = await service.getBusinessSummary(
      'business_1',
      'business_owner_1',
      'business',
    );

    expect(result.balance).toBe(500);
    expect(result.feeDebtBalance).toBe(125);
    expect(result.availableWithdrawalBalance).toBe(375);
    expect(result.outstandingCustomerBalance).toBe(750);
    expect(result.transactions[0].amount).toBe(150);
    const summaryCall = databaseService.query.mock.calls[0];
    expect(summaryCall[0]).toContain(
      'GREATEST(bus.balance - bus."feeDebtBalance", 0)',
    );
    expect(summaryCall[0]).toContain(
      "b.\"paymentStatus\" IN ('held_in_escrow', 'installment_balance_pending')",
    );
  });

  it('rejects an unrelated business summary request before loading transactions', async () => {
    databaseService.query.mockResolvedValue([
      {
        id: 'business_1',
        ownerId: 'business_owner_1',
        balance: '500.00',
        feeDebtBalance: '125.00',
      },
    ]);

    await expect(
      service.getBusinessSummary('business_1', 'other_user', 'business'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(databaseService.query).toHaveBeenCalledTimes(1);
  });

  it('reports a missing business payment summary', async () => {
    databaseService.query.mockResolvedValue([]);

    await expect(
      service.getBusinessSummary('missing', 'admin_1', 'admin'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
